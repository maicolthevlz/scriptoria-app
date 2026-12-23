import { Injectable } from '@angular/core';

import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { ProjectRepository, ProjectRow, SessionService, supabase } from '../../core/services';
import { runQuery } from '../../core/data-resilience';
import { mayUseLocalAfter } from '../../core/data-access-failure';
import { WritingStatus } from '../../domains/documents/document.models';
import {
  HomeActiveSession,
  HomeDocumentPreview,
  HomeReadModel,
  HomeReadRepository,
} from '../repositories/home-read.repository';

type JsonRecord = Record<string, unknown>;

/**
 * Supabase transport for the Home aggregate. The RPC is deliberately the only
 * source for projects, recent chapters, continue target, active session and
 * revision count on this surface.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseHomeReadRepository extends HomeReadRepository {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly cache: ClientReadCacheService,
    private readonly session: SessionService,
  ) {
    super();
  }

  override async load(maxProjects: number): Promise<HomeReadModel> {
    const userId = this.session.user()?.id;
    if (!userId) return Promise.reject(new Error('Debes iniciar sesión para cargar tu estudio.'));

    const limit = Math.min(50, Math.max(1, Math.floor(maxProjects) || 12));
    // Local boot is independent of auth refresh / captive portals / server
    // reachability. No fabricated remote counts or active writing sessions.
    const local = async (): Promise<HomeReadModel> => ({
      source: 'LOCAL', projects: (await this.projects.listLocal()).slice(0, limit),
      recentChapters: [], continueTarget: null, activeSession: null,
      openFindingCount: 0, generatedAt: null,
    });
    if ((typeof navigator !== 'undefined' && navigator.onLine === false) ||
      (this.session.localAuthState && this.session.localAuthState() !== 'AUTHENTICATED_ONLINE')) {
      const model = await local();
      if (model.projects.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) return model;
    }
    try { return await this.cache.getOrLoad(
      `home:${userId}:read-model:${limit}`,
      () => this.loadNetwork(limit),
      { scope: 'home', ttlMs: 15_000 },
    ); } catch (error) {
      if (!mayUseLocalAfter(error)) throw error;
      const model = await local();
      if (!model.projects.length) throw error;
      return model;
    }
  }

  private async loadNetwork(maxProjects: number): Promise<HomeReadModel> {
    const startedAt = performance.now();
    try {
      const outcome = await runQuery('home_read_model', async signal => {
        const request = supabase.rpc('home_read_model', { max_projects: maxProjects });
        const { data, error } = await abortable(request, signal);
        if (error) throw error;
        return asRecord(data);
      }, { idempotent: true });
      const model = await this.mapModel(outcome.value);
      this.reportMetric(outcome.attempts, outcome.durationMs, estimatePayloadBytes(outcome.value), false);
      return model;
    } catch (error) {
      this.reportMetric(1, performance.now() - startedAt, null, true);
      throw error;
    }
  }

  private async mapModel(raw: JsonRecord): Promise<HomeReadModel> {
    const projects = await this.projects.hydrateReadModelProjects(
      records(raw['projects']) as unknown as ProjectRow[],
    );
    return {
      projects,
      recentChapters: records(raw['recentChapters']).map(mapDocumentPreview),
      continueTarget: recordOrNull(raw['continueTarget']) ? mapDocumentPreview(recordOrNull(raw['continueTarget'])!) : null,
      activeSession: recordOrNull(raw['activeSession']) ? mapActiveSession(recordOrNull(raw['activeSession'])!) : null,
      openFindingCount: nonNegativeNumber(raw['openFindingCount']),
      generatedAt: dateOrNull(raw['generatedAt']),
    };
  }

  /** Sampling keeps observability from becoming a second workload. */
  private reportMetric(operations: number, durationMs: number, payloadBytes: number | null, failed: boolean): void {
    if (Math.random() >= 0.05) return;
    void (async () => {
      try {
        const { error } = await supabase.rpc('record_query_metric', {
          target_flow: 'home_read_model',
          operations: Math.max(1, operations),
          duration_ms: Math.max(0, Math.round(durationMs)),
          payload_bytes: payloadBytes === null ? null : Math.max(0, payloadBytes),
          failed,
        });
        if (error) console.warn('[metrics.home] No se pudo registrar la muestra.', error);
      } catch {
        // Metrics are intentionally non-blocking and must not affect Home.
      }
    })();
  }
}

function abortable<T>(request: T, signal: AbortSignal): T {
  return (request as T & { abortSignal: (value: AbortSignal) => T }).abortSignal(signal);
}

function asRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('El resumen de Inicio no tiene el formato esperado.');
  }
  return value as JsonRecord;
}

function recordOrNull(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : null;
}

function records(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.flatMap(item => {
    const record = recordOrNull(item);
    return record ? [record] : [];
  }) : [];
}

function mapDocumentPreview(row: JsonRecord): HomeDocumentPreview {
  return {
    id: stringValue(row['id']),
    projectId: stringValue(row['project_id']),
    title: stringValue(row['title']),
    wordCount: nonNegativeNumber(row['word_count']),
    updatedAt: requiredDate(row['updated_at']),
    writingStatus: writingStatus(row['writing_status']),
  };
}

function mapActiveSession(row: JsonRecord): HomeActiveSession {
  return {
    id: stringValue(row['id']),
    projectId: stringValue(row['project_id']),
    documentId: stringValue(row['document_id']),
    startedAt: requiredDate(row['started_at']),
    wordsWritten: nonNegativeNumber(row['words_written']),
    activeSeconds: nonNegativeNumber(row['active_seconds']),
  };
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function nonNegativeNumber(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? Math.max(0, numeric) : 0;
}

function requiredDate(value: unknown): Date {
  const date = dateOrNull(value);
  if (!date) throw new Error('El resumen de Inicio contiene una fecha inválida.');
  return date;
}

function dateOrNull(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function writingStatus(value: unknown): WritingStatus | null {
  const statuses: readonly WritingStatus[] = ['NOT_STARTED', 'DRAFT', 'INCOMPLETE', 'NEEDS_WORK', 'IN_REVIEW', 'COMPLETE'];
  return typeof value === 'string' && statuses.includes(value as WritingStatus)
    ? value as WritingStatus
    : null;
}

function estimatePayloadBytes(value: unknown): number | null {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return null;
  }
}
