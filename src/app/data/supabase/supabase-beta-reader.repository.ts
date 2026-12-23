import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import type {
  BetaChapter,
  BetaLinkReport,
  BetaReactionKind,
  BetaShareLink,
} from '../../domains/beta-readers/beta-reader.models';
import { newShareToken } from '../../domains/beta-readers/beta-reader.models';

/**
 * Both sides of the beta circle.
 *
 * The reader calls three RPCs and nothing else — `anon` has no privilege on
 * any of the tables, so there is no wider surface to reach for. The writer's
 * side goes through RLS as themselves.
 *
 * Bound per page, never in `entity.providers`: a reader who opens a share link
 * should not download the writer's app.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseBetaReaderRepository {
  /* ── El lector, sin sesión ──────────────────────────────────────── */

  async readChapter(token: string): Promise<BetaChapter> {
    const { data, error } = await supabase.rpc('beta_read_chapter', { share_token: token });
    if (error) throw error;
    const raw = (data ?? {}) as Record<string, unknown>;
    return {
      found: raw['found'] === true,
      projectTitle: asText(raw['projectTitle']),
      chapterTitle: asText(raw['chapterTitle']),
      label: asText(raw['label']),
      paragraphs: Array.isArray(raw['paragraphs'])
        ? raw['paragraphs'].map(asText).filter(Boolean)
        : [],
    };
  }

  async react(
    token: string,
    paragraph: number,
    kind: BetaReactionKind,
    reader: string,
  ): Promise<boolean> {
    const { data, error } = await supabase.rpc('beta_react', {
      share_token: token,
      target_paragraph: paragraph,
      reaction_kind: kind,
      reader,
    });
    // A reaction that fails is not worth interrupting a reader for; the caller
    // decides whether to say anything.
    if (error) return false;
    return data === true;
  }

  async recordProgress(
    token: string,
    furthest: number,
    total: number,
    reader: string,
  ): Promise<void> {
    const { error } = await supabase.rpc('beta_progress', {
      share_token: token,
      furthest,
      total,
      reader,
    });
    if (error) return;
  }

  /* ── El escritor ────────────────────────────────────────────────── */

  async listLinks(projectId: string): Promise<BetaShareLink[]> {
    const { data, error } = await supabase
      .from('beta_share_links')
      .select('id, document_id, token, label, expires_at, revoked_at, created_at, documents(title)')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(row => {
      const raw = row as Record<string, unknown>;
      const document = raw['documents'] as { title?: string } | null;
      return {
        id: asText(raw['id']),
        documentId: asText(raw['document_id']),
        documentTitle: asText(document?.title) || 'Capítulo',
        token: asText(raw['token']),
        label: asText(raw['label']),
        expiresAt: asText(raw['expires_at']),
        revokedAt: raw['revoked_at'] ? asText(raw['revoked_at']) : null,
        createdAt: asText(raw['created_at']),
      };
    });
  }

  /**
   * The token is generated here, in the writer's browser, and never derived
   * from anything the server knows. Nothing about the project or the chapter
   * can be read back out of it.
   */
  async createLink(projectId: string, documentId: string, label: string): Promise<string> {
    const { data: session } = await supabase.auth.getUser();
    const ownerId = session.user?.id;
    if (!ownerId) throw new Error('Necesitas sesión para compartir un capítulo.');

    const token = newShareToken();
    const { error } = await supabase.from('beta_share_links').insert({
      project_id: projectId,
      document_id: documentId,
      owner_id: ownerId,
      token,
      label: label.slice(0, 80),
    });
    if (error) throw error;
    return token;
  }

  /** Revoking takes effect on the next read: the RPC checks it every time. */
  async revoke(linkId: string): Promise<void> {
    const { error } = await supabase
      .from('beta_share_links')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', linkId);
    if (error) throw error;
  }

  async report(linkId: string): Promise<BetaLinkReport> {
    const { data, error } = await supabase.rpc('beta_link_report', { target_link_id: linkId });
    if (error) throw error;
    const raw = (data ?? {}) as Record<string, unknown>;
    return {
      readers: Number(raw['readers'] ?? 0),
      reactions: Array.isArray(raw['reactions'])
        ? raw['reactions'].map(item => {
            const entry = item as Record<string, unknown>;
            return {
              paragraph: Number(entry['paragraph'] ?? 0),
              kind: asText(entry['kind']) as BetaReactionKind,
              count: Number(entry['count'] ?? 0),
            };
          })
        : [],
      dropOff: Array.isArray(raw['dropOff'])
        ? raw['dropOff'].map(item => {
            const entry = item as Record<string, unknown>;
            return {
              paragraph: Number(entry['paragraph'] ?? 0),
              readers: Number(entry['readers'] ?? 0),
            };
          })
        : [],
    };
  }
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
