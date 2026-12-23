import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import {
  ChallengeProjectSnapshot,
  ChallengeContextRepository,
  EMPTY_CHALLENGE_PROJECT_SNAPSHOT,
} from '../repositories/challenge-context.repository';

/** Tipos que cuentan como «lo que estabas escribiendo». */
const MANUSCRIPT_TYPES = ['CHAPTER', 'SCENE'] as const;

/** Un capítulo cerrado o archivado no es algo que se dejara a medias. */
const FINISHED_STATUSES = ['COMPLETE', 'ARCHIVED', 'TRASHED'] as const;

interface OpenDocumentRow {
  id: string;
  title: string;
  word_count: number;
}

function inList(values: readonly string[]): string {
  return `(${values.join(',')})`;
}

@Injectable({ providedIn: 'root' })
export class SupabaseChallengeContextRepository extends ChallengeContextRepository {
  override async getProjectSnapshot(projectId: string): Promise<ChallengeProjectSnapshot> {
    // Todas las consultas son `head: true`: PostgREST devuelve el total en la
    // cabecera y ninguna fila. Es una foto completa del proyecto sin traerse
    // el proyecto.
    const [
      openDocument,
      chaptersInDraft,
      chaptersNeedingWork,
      openFindings,
      characters,
      charactersWithoutSummary,
      places,
      relations,
      plotThreads,
    ] = await Promise.all([
      supabase
        .from('documents')
        .select('id,title,word_count')
        .eq('project_id', projectId)
        .in('document_type', MANUSCRIPT_TYPES)
        .not('status', 'in', inList(FINISHED_STATUSES))
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),

      supabase
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .eq('document_type', 'CHAPTER')
        .eq('status', 'DRAFT'),

      // Solo lo que el escritor marcó a mano. Las filas antiguas sin
      // `writing_status` no entran, y así debe ser: nadie las marcó.
      supabase
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .eq('document_type', 'CHAPTER')
        .eq('writing_status', 'NEEDS_WORK')
        .neq('status', 'TRASHED'),

      supabase
        .from('document_review_findings')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .eq('status', 'OPEN'),

      supabase
        .from('entities')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .eq('type_key', 'CHARACTER')
        .neq('status', 'TRASHED'),

      // El repositorio guarda los resúmenes vacíos como null, pero se cubre
      // también la cadena vacía por si quedan filas de antes de esa norma.
      supabase
        .from('entities')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .eq('type_key', 'CHARACTER')
        .neq('status', 'TRASHED')
        .or('summary.is.null,summary.eq.'),

      supabase
        .from('entities')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .eq('type_key', 'PLACE')
        .neq('status', 'TRASHED'),

      supabase
        .from('entity_relations')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId),

      supabase
        .from('story_threads')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .neq('status', 'ARCHIVED'),
    ]);

    const failure = [
      openDocument,
      chaptersInDraft,
      chaptersNeedingWork,
      openFindings,
      characters,
      charactersWithoutSummary,
      places,
      relations,
      plotThreads,
    ].find(result => result.error);
    if (failure?.error) throw failure.error;

    const open = openDocument.data as OpenDocumentRow | null;

    return {
      openDocumentId: open?.id ?? null,
      openDocumentTitle: open?.title ?? null,
      openDocumentWordCount: open?.word_count ?? 0,
      chaptersInDraft: chaptersInDraft.count ?? 0,
      chaptersNeedingWork: chaptersNeedingWork.count ?? 0,
      openFindings: openFindings.count ?? 0,
      characterCount: characters.count ?? 0,
      charactersWithoutSummary: charactersWithoutSummary.count ?? 0,
      placeCount: places.count ?? 0,
      relationCount: relations.count ?? 0,
      plotThreadCount: plotThreads.count ?? 0,
    };
  }
}

export { EMPTY_CHALLENGE_PROJECT_SNAPSHOT };
