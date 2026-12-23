import { Injectable } from '@angular/core';
import { SessionService, supabase } from '../../core/services';
import { ProjectReadInvalidationService } from '../../data/project-read-invalidation.service';
import { dataFailureKind } from '../../core/data-access-failure';

export type ManuscriptRole = 'OWNER' | 'EDITOR' | 'READER';
export interface ProjectCollaborator { user_id: string; role: 'EDITOR' | 'READER'; }
export interface ProjectInvitation { id: string; role: string; status: string; expires_at: string; }
export function isManuscriptRole(value: unknown): value is ManuscriptRole {
  return value === 'OWNER' || value === 'EDITOR' || value === 'READER';
}
export function newInvitationCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** No inventory/ownership shadow store. Every permission comes from native Auth + RLS. */
@Injectable({ providedIn: 'root' })
export class ManuscriptCollaborationRepository {
  // Only coalesce concurrent reads, never cache a resolved permission. Every
  // subsequent access still reaches the server; RLS remains authoritative.
  private readonly roleRequests = new Map<string, Promise<{ data: unknown; error: unknown }>>();
  private roleEpoch = 0;
  private readonly stopSessionWatch: () => void;
  constructor(private readonly sessions: SessionService, private readonly invalidation: ProjectReadInvalidationService) {
    this.stopSessionWatch = sessions.onUserChange(() => this.invalidateRoles());
  }

  private invalidateRoles(): void { this.roleEpoch++; this.roleRequests.clear(); }
  ngOnDestroy(): void { this.stopSessionWatch(); this.invalidateRoles(); }

  async role(projectId: string, ownerId?: string): Promise<ManuscriptRole | null> {
    const userId = this.sessions.user()?.id;
    if (!userId) return null;
    const epoch = this.roleEpoch;
    const key = `${userId}:${projectId}`;
    let request = this.roleRequests.get(key);
    if (!request) {
      request = (async () => await supabase.rpc('project_access_role', { target_project_id: projectId }))();
      this.roleRequests.set(key, request);
    }
    let result: { data: unknown; error: unknown };
    try { result = await request; }
    finally { if (this.roleRequests.get(key) === request) this.roleRequests.delete(key); }
    const { data, error } = result;
    if (this.sessions.user()?.id !== userId || epoch !== this.roleEpoch) return null;
    // A missing backend contract is an error, not authorization. Only an
    // explicitly offline owner may continue in the existing local recovery path.
    if (error) {
      if (ownerId === userId && typeof navigator !== 'undefined' && navigator.onLine === false
        && dataFailureKind(error) === 'NETWORK') return 'OWNER';
      throw error;
    }
    return isManuscriptRole(data) ? data : null;
  }
  async invite(projectId: string, email: string, role: 'EDITOR' | 'READER', code: string): Promise<void> {
    const { error } = await supabase.rpc('create_project_invitation', { target_project_id: projectId, target_email: email.trim(), target_role: role, invitation_code: code });
    if (error) throw error;
  }
  async accept(code: string): Promise<string> {
    const normalized = code.trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(normalized)) throw new Error('Revisa el código de invitación.');
    const { data, error } = await supabase.rpc('accept_project_invitation', { invitation_code: normalized });
    if (error) throw error;
    if (typeof data !== 'string') throw new Error('No se pudo confirmar la invitación.');
    this.invalidateRoles();
    this.invalidation.projectLibraryChanged(data);
    return data;
  }
  async reject(code: string): Promise<void> {
    const normalized=code.trim().toLowerCase();
    if(!/^[a-f0-9]{64}$/.test(normalized))throw new Error('Revisa el código de invitación.');
    const {error}=await supabase.rpc('reject_project_invitation',{invitation_code:normalized});
    if(error)throw error;
  }
  async team(projectId: string): Promise<{ members: ProjectCollaborator[]; invitations: ProjectInvitation[] }> {
    const [members, invitations] = await Promise.all([
      supabase.from('project_memberships').select('user_id,role').eq('project_id', projectId),
      supabase.from('project_invitations').select('id,role,status,expires_at').eq('project_id', projectId).order('created_at', { ascending: false }).limit(30),
    ]);
    if (members.error) throw members.error;
    if (invitations.error) throw invitations.error;
    return { members: members.data as ProjectCollaborator[], invitations: invitations.data as ProjectInvitation[] };
  }
  async changeRole(projectId: string, userId: string, role: 'EDITOR' | 'READER' | null): Promise<void> {
    const { error } = await supabase.rpc('manage_project_collaborator', { target_project_id: projectId, target_user_id: userId, new_role: role });
    if (error) throw error;
    this.invalidateRoles();
    this.invalidation.projectChanged(projectId);
  }
  async revokeInvitation(projectId: string, id: string): Promise<void> {
    const { error } = await supabase.rpc('revoke_project_invitation', { target_project_id: projectId, target_invitation_id: id });
    if (error) throw error;
  }

  /** One scoped channel, no manuscript storage or per-keystroke broadcasts. */
  watch(projectId: string, documentId: string, onRevision: (version?: number) => void,
    onRole: (role: ManuscriptRole | null) => void, onUnavailable: () => void): () => void {
    const userId = this.sessions.user()?.id;
    if (!userId) return () => undefined;
    let disposed = false;
    let checking = false;
    let refreshPending = false;
    let highestRevision = 0;
    let accessRevoked = false;
    const current = () => !disposed && this.sessions.user()?.id === userId;
    // A notification is an invalidation, never permission to merge/replace text.
    // HTTP reconciliation can finish after a newer WebSocket notification.
    const revision = (value: unknown) => {
      if (!current() || accessRevoked || typeof value !== 'number' || !Number.isSafeInteger(value) || value <= highestRevision) return;
      highestRevision = value;
      onRevision(value);
    };
    const check = async () => {
      if (!current() || document.hidden) return;
      if (checking) { refreshPending = true; return; }
      checking = true;
      try {
        const role = await this.role(projectId);
        if (current()) {
          accessRevoked = !role;
          onRole(role);
          if (role) {
            const result = await supabase.from('documents').select('version').eq('project_id', projectId).eq('id', documentId).maybeSingle();
            if (!current()) return;
            if (result.error) onUnavailable();
            else if (result.data) revision(result.data.version);
            else { accessRevoked = true; onRole(null); }
          }
        }
      } catch { if (current()) onUnavailable(); }
      finally {
        checking = false;
        // Coalesce focus/online/rejoin signals rather than losing them while a
        // request is in flight. Only one reconciliation runs at any instant.
        if (refreshPending) { refreshPending = false; void check(); }
      }
    };
    const channel = supabase.channel(`manuscript:${projectId}:${documentId}:${crypto.randomUUID()}`, {
      // A default SUBSCRIBED only acknowledges the join, not Postgres readiness.
      // Reconcile again after streaming is installed, closing the initial gap.
      // SDK 2.118 adds 10s error-delivery grace (15s join budget); REST starts
      // immediately below, so editor access never waits on this handshake.
      config: { postgres_changes_options: { wait: true, timeout: 5_000 } },
    })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'documents', filter: `id=eq.${documentId}` }, payload => {
        if (payload.new['project_id'] === projectId) revision(payload.new['version']);
      }).subscribe(status => {
        if (!current()) return;
        if (status === 'SUBSCRIBED') void check();
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          onUnavailable();
          void check(); // REST still reconciles when Realtime is unavailable.
        }
      });
    const timer = setInterval(() => void check(), 30_000);
    const refresh = () => void check();
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    let detachUser: (() => void) | undefined;
    const dispose = () => {
      if (disposed) return;
      disposed = true; clearInterval(timer); detachUser?.();
      window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      void supabase.removeChannel(channel);
    };
    detachUser = this.sessions.onUserChange(user => { if (user?.id !== userId) { onRole(null); dispose(); } });
    if (disposed) detachUser();
    // Permissions/version do not depend on a working WebSocket connection.
    void check();
    return dispose;
  }
}
