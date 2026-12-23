import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import { LegalAcceptance, LegalDocumentId } from '../../domains/legal/legal.models';
import { LegalRepository } from '../repositories/legal.repository';

interface AcceptanceRow { document: string; version: string; accepted_at: string; }

@Injectable({ providedIn: 'root' })
export class SupabaseLegalRepository extends LegalRepository {
  override async listAcceptances(): Promise<LegalAcceptance[]> {
    const userId = await currentUserId();
    if (!userId) return [];

    const { data, error } = await supabase
      .from('legal_acceptances')
      .select('document,version,accepted_at')
      .eq('user_id', userId)
      .order('accepted_at', { ascending: false });

    if (error) throw error;
    return ((data ?? []) as AcceptanceRow[]).map(row => ({
      document: row.document as LegalDocumentId,
      version: row.version,
      acceptedAt: row.accepted_at,
    }));
  }

  override async recordAcceptance(document: LegalDocumentId, version: string): Promise<void> {
    const userId = await currentUserId();
    if (!userId) throw new Error('Sesión no disponible.');

    const { error } = await supabase
      .from('legal_acceptances')
      .insert({ user_id: userId, document, version });

    // 23505 = ya existe constancia de esta versión. Es el resultado correcto
    // de un reintento, no un fallo: la fila que importa ya está escrita.
    if (error && (error as { code?: string }).code !== '23505') throw error;
  }
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}
