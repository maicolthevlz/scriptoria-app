import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, OnChanges, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { humanError, SessionService } from '../../core/services';
import { ManuscriptCollaborationRepository, ManuscriptRole, ProjectCollaborator, ProjectInvitation, newInvitationCode } from '../../data/repositories/manuscript-collaboration.repository';

@Component({
  selector: 'app-project-team', standalone: true, imports: [LocalizedDatePipe, CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="team-panel">
      <summary>{{ projectId ? tr('Equipo del manuscrito') : tr('Abrir una invitación de coedición') }}</summary>
      <p>{{ tr('Comparte la escritura con editores o permite lectura. Los cambios simultáneos se comparan por revisión; no se mezclan automáticamente.') }}</p>
      <form *ngIf="!projectId" (ngSubmit)="accept()">
        <label>{{ tr('Código de invitación') }}<input name="code" [(ngModel)]="code" autocomplete="off" maxlength="64" required /></label>
        <button type="submit" [disabled]="busy()">{{ busy() ? tr('Comprobando…') : tr('Abrir manuscrito compartido') }}</button>
        <button type="button" [disabled]="busy() || !code.trim()" (click)="reject()">{{ tr('Rechazar invitación') }}</button>
        <small>{{ tr('Usa la cuenta con el correo verificado al que se dirigió la invitación.') }}</small>
      </form>
      <ng-container *ngIf="projectId">
        <button type="button" (click)="load()" [disabled]="busy()">{{ tr('Consultar permisos y equipo') }}</button>
        <p *ngIf="role()">{{ tr('Tu acceso: {p0}', {p0: (role() === 'OWNER' ? tr('Propietario') : role() === 'EDITOR' ? tr('Editor') : tr('Solo lectura'))}) }}</p>
        <ng-container *ngIf="role() === 'OWNER'">
          <form (ngSubmit)="invite()">
            <label>{{ tr('Correo verificado del colaborador') }}<input name="email" type="email" [(ngModel)]="email" required maxlength="254" autocomplete="email" /></label>
            <label>{{ tr('Permiso') }}<select name="role" [(ngModel)]="inviteRole"><option value="EDITOR">{{ tr('Editor') }}</option><option value="READER">{{ tr('Lector') }}</option></select></label>
            <button type="submit" [disabled]="busy()">{{ tr('Crear invitación') }}</button>
          </form>
          <div *ngIf="createdCode()"><label>{{ tr('Código privado para compartir') }}<input readonly [value]="createdCode()" (click)="$any($event.target).select()" /></label><small>{{ tr('Caduca en siete días. Compártelo solo con su destinatario. No se envió ningún correo.') }}</small></div>
          <ul><li *ngFor="let member of members()"><span>{{ member.user_id }} · {{ member.role === 'EDITOR' ? tr('Editor') : tr('Lector') }}</span>
            <button type="button" [disabled]="busy()" (click)="change(member, member.role === 'EDITOR' ? 'READER' : 'EDITOR')">{{ tr('Cambiar permiso') }}</button>
            <button type="button" [disabled]="busy()" (click)="change(member, null)">{{ tr('Revocar acceso') }}</button>
          </li></ul>
          <ul><li *ngFor="let invitation of invitations()"><span>{{ invitation.role === 'EDITOR' ? tr('Editor') : tr('Lector') }} · {{ invitationStatus(invitation) }} · {{ invitation.expires_at | scrDate:'short' }}</span><button *ngIf="invitation.status === 'PENDING' && !expired(invitation)" type="button" [disabled]="busy()" (click)="revoke(invitation)">{{ tr('Cancelar invitación') }}</button></li></ul>
        </ng-container>
      </ng-container>
      <p *ngIf="error()" role="alert">{{ tr(error()) }}</p>
      <p *ngIf="message()" role="status">{{ tr(message()) }}</p>
    </details>`,
  styles: [`:host{display:block;margin:16px 0}.team-panel{padding:16px;border:1px solid var(--scr-border);border-radius:14px;background:var(--scr-surface)}summary{cursor:pointer;font-weight:600}p,small{color:var(--scr-muted)}form,label{display:grid;gap:8px}form{margin:14px 0}input,select,button{max-width:100%;min-width:0;padding:10px;border:1px solid var(--scr-border);border-radius:8px;background:var(--scr-surface);color:inherit}button{cursor:pointer}li{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}li span{overflow-wrap:anywhere}ul{padding:0;list-style:none}input{width:100%;box-sizing:border-box}`],
})
export class ProjectTeamComponent implements OnChanges, OnDestroy {
  readonly tr = uiText;

  @Input() projectId = '';
  private readonly collaboration = inject(ManuscriptCollaborationRepository);
  private readonly router = inject(Router);
  private readonly sessions = inject(SessionService);
  private readonly detachUser: () => void;
  private generation = 0;
  private pendingInvite?: { projectId: string; email: string; role: 'EDITOR' | 'READER'; code: string };
  readonly busy = signal(false); readonly error = signal(''); readonly createdCode = signal('');
  readonly message = signal('');
  readonly role = signal<ManuscriptRole | null>(null);
  readonly members = signal<ProjectCollaborator[]>([]); readonly invitations = signal<ProjectInvitation[]>([]);
  email = ''; code = ''; inviteRole: 'EDITOR' | 'READER' = 'EDITOR';
  constructor() { this.detachUser = this.sessions.onUserChange(() => this.ngOnChanges()); }
  ngOnChanges(): void { this.generation++; this.pendingInvite=undefined; this.busy.set(false); this.role.set(null); this.members.set([]); this.invitations.set([]); this.createdCode.set(''); this.error.set(''); this.message.set(''); this.code = ''; this.email=''; this.inviteRole='EDITOR'; }
  ngOnDestroy(): void { this.generation++; this.createdCode.set(''); this.detachUser(); }
  private async run(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    const generation = this.generation; this.busy.set(true); this.error.set(''); this.message.set('');
    try { await work(); } catch (error) { if (generation === this.generation) this.error.set(humanError(error)); }
    finally { if (generation === this.generation) this.busy.set(false); }
  }
  async load(): Promise<void> { await this.run(() => this.refresh()); }
  private async refresh(): Promise<void> {
    const projectId = this.projectId; const generation = this.generation;
    const role = await this.collaboration.role(projectId);
    const team = role === 'OWNER' ? await this.collaboration.team(projectId) : { members: [], invitations: [] };
    if (generation !== this.generation) return;
    this.role.set(role); this.members.set(team.members); this.invitations.set(team.invitations);
  }
  async invite(): Promise<void> { await this.run(async () => {
    const generation = this.generation;
    if (!this.pendingInvite || this.pendingInvite.projectId!==this.projectId || this.pendingInvite.email!==this.email.trim().toLowerCase() || this.pendingInvite.role!==this.inviteRole)
      this.pendingInvite={projectId:this.projectId,email:this.email.trim().toLowerCase(),role:this.inviteRole,code:newInvitationCode()};
    const code=this.pendingInvite.code;
    await this.collaboration.invite(this.projectId, this.email, this.inviteRole, code);
    if (generation !== this.generation) return;
    this.pendingInvite=undefined;
    this.createdCode.set(code); await this.refresh();
  }); }
  async accept(): Promise<void> { await this.run(async () => {
    const generation = this.generation; const id = await this.collaboration.accept(this.code);
    if (generation !== this.generation) return;
    this.code = ''; await this.router.navigate(['/projects', id]);
  }); }
  async change(member: ProjectCollaborator, role: 'EDITOR' | 'READER' | null): Promise<void> { await this.run(async () => { await this.collaboration.changeRole(this.projectId, member.user_id, role); await this.refresh(); }); }
  async reject(): Promise<void> { await this.run(async()=>{
    const generation=this.generation;
    await this.collaboration.reject(this.code);
    if(generation!==this.generation)return;
    this.code='';this.message.set(uiText("Invitación rechazada. No se ha modificado ningún acceso anterior."));
  }); }
  expired(invitation:ProjectInvitation):boolean { return Date.parse(invitation.expires_at)<=Date.now(); }
  invitationStatus(invitation:ProjectInvitation):string {
    if(invitation.status==='PENDING'&&this.expired(invitation))return 'Caducada';
    return ({PENDING:'Pendiente',ACCEPTED:'Aceptada',REVOKED:'Revocada',REJECTED:'Rechazada'} as Record<string,string>)[invitation.status]??invitation.status;
  }
  async revoke(invitation: ProjectInvitation): Promise<void> { await this.run(async () => { await this.collaboration.revokeInvitation(this.projectId, invitation.id); await this.refresh(); }); }
}
