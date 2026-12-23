import {uiRegion} from '../../shared/i18n/ui-locale';
import { OfflineRecord } from '../offline/offline.models';
import {
  ContinuityDocument,
  ContinuityEntity,
  normalizeNarrativeMode,
} from '../continuity/continuity.models';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';

/**
 * Overlays unsynchronised structural edits onto the last server snapshot.
 * Unknown links are removed conservatively instead of fabricating graph data.
 */
export function mergeOfflineStoryCompilerSnapshot(
  snapshot: StoryCompilerSnapshot,
  records: readonly OfflineRecord[],
): StoryCompilerSnapshot {
  const pending = records.filter(record => record.syncState !== 'SYNCED');
  if (!pending.length) return snapshot;
  const changedDocumentIds = new Set(pending
    .filter(record => record.kind === 'CHAPTER' || record.kind === 'SCENE')
    .map(record => record.remoteId ?? record.localId));

  const documents = new Map(snapshot.continuity.documents.map(item => [item.id, item]));
  const entities = new Map(snapshot.continuity.entities.map(item => [item.id, item]));

  for (const record of pending) {
    const id = record.remoteId ?? record.localId;
    const deleted = record.payload['deleted'] === true;
    if (record.kind === 'CHAPTER' || record.kind === 'SCENE') {
      if (deleted) {
        documents.delete(id);
      } else {
        documents.set(id, offlineDocument(record, documents.get(id), documents.size));
      }
    } else if (record.kind === 'ENTITY_SHEET') {
      if (deleted) {
        entities.delete(id);
      } else {
        entities.set(id, offlineEntity(record, entities.get(id)));
      }
    }
  }

  const documentIds = new Set(documents.keys());
  const entityIds = new Set(entities.keys());
  const timelineEvents = snapshot.timelineEvents.filter(event =>
    (!event.documentId || documentIds.has(event.documentId))
    && (!event.locationEntityId || entityIds.has(event.locationEntityId)));
  const eventIds = new Set(timelineEvents.map(event => event.id));

  return {
    ...snapshot,
    narrativeUnits: snapshot.narrativeUnits?.filter(unit => !changedDocumentIds.has(unit.sourceDocumentId)),
    narrativeUnitCoverage: snapshot.narrativeUnitCoverage && changedDocumentIds.size
      ? {
          ...snapshot.narrativeUnitCoverage,
          complete: false,
          limitations: [...new Set([
            ...snapshot.narrativeUnitCoverage.limitations,
            'Se omitieron unidades con cambios locales pendientes; la fuente aún no está sincronizada.',
          ])],
        }
      : snapshot.narrativeUnitCoverage,
    coverage: changedDocumentIds.size ? { ...snapshot.coverage, narrativeUnits: false } : snapshot.coverage,
    continuity: {
      ...snapshot.continuity,
      documents: [...documents.values()],
      entities: [...entities.values()],
      mentions: snapshot.continuity.mentions.filter(mention =>
        documentIds.has(mention.documentId) && entityIds.has(mention.entityId)),
      events: snapshot.continuity.events.filter(event =>
        (!event.documentId || documentIds.has(event.documentId))
        && Object.keys(event.roles).every(entityId => entityIds.has(entityId))),
      threads: snapshot.continuity.threads.map(thread => ({
        ...thread,
        entityIds: thread.entityIds.filter(entityId => entityIds.has(entityId)),
      })),
    },
    timelineEvents,
    timelineStates: snapshot.timelineStates.filter(state =>
      entityIds.has(state.subjectEntityId)
      && (!state.valueEntityId || entityIds.has(state.valueEntityId))
      && (!state.startsAtEventId || eventIds.has(state.startsAtEventId))
      && (!state.endsAtEventId || eventIds.has(state.endsAtEventId))),
    timelineParticipations: snapshot.timelineParticipations.filter(item =>
      eventIds.has(item.eventId) && entityIds.has(item.entityId)),
    narrativeFindings: snapshot.narrativeFindings.filter(item => documentIds.has(item.documentId)),
    reviewedDocumentIds: snapshot.reviewedDocumentIds.filter(id => documentIds.has(id)),
    plotBeats: snapshot.plotBeats?.filter(beat =>
      (!beat.documentId || documentIds.has(beat.documentId))
      && (!beat.timelineEventId || eventIds.has(beat.timelineEventId))),
    sourceWarning: appendWarning(
      snapshot.sourceWarning,
      `Se incluyeron ${pending.length} cambios locales pendientes de sincronizar.`,
    ),
  };
}

export function markOfflineStoryCompilerSnapshot(
  snapshot: StoryCompilerSnapshot,
  cachedAt: string,
): StoryCompilerSnapshot {
  const date = new Date(cachedAt);
  const label = Number.isNaN(date.getTime()) ? cachedAt : date.toLocaleString(uiRegion());
  return {
    ...snapshot,
    sourceWarning: appendWarning(
      snapshot.sourceWarning,
      `Sin conexión: compilación local con el snapshot guardado el ${label}.`,
    ),
  };
}

/**
 * Device cache contract: retain the structured graph, not manuscript excerpts
 * or revision before/after fragments. Offline coverage reports revision as not
 * run, so a missing prose layer can never become a false PASS.
 */
export function sanitizeStoryCompilerSnapshotForOfflineCache(
  snapshot: StoryCompilerSnapshot,
): StoryCompilerSnapshot {
  return {
    ...snapshot,
    continuity: {
      ...snapshot.continuity,
      mentions: snapshot.continuity.mentions.map(({ excerpts: _excerpts, ...mention }) => mention),
    },
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: { ...snapshot.coverage, revision: false },
    sourceWarning: appendWarning(
      snapshot.sourceWarning,
      'La caché local omite fragmentos del manuscrito; la revisión textual no se evaluará sin conexión.',
    ),
  };
}

function offlineDocument(
  record: OfflineRecord,
  previous: ContinuityDocument | undefined,
  fallbackOrder: number,
): ContinuityDocument {
  const content = typeof record.payload['content'] === 'string'
    ? record.payload['content'] as string
    : '';
  const position = finiteNumber(record.payload['position']);
  const metadata = object(record.payload['metadata']);
  return {
    id: record.remoteId ?? record.localId,
    title: record.title || previous?.title || 'Documento sin título',
    order: position ?? previous?.order ?? fallbackOrder,
    wordCount: content.trim() ? content.trim().split(/\s+/u).length : previous?.wordCount ?? 0,
    version: previous?.version,
    updatedAt: record.updatedAt,
    narrativeMode: normalizeNarrativeMode(metadata['narrativeMode'] ?? previous?.narrativeMode),
  };
}

function offlineEntity(record: OfflineRecord, previous: ContinuityEntity | undefined): ContinuityEntity {
  const patch = object(record.payload['patch']);
  const aliases = stringArray(patch['aliases']) ?? previous?.aliases;
  return {
    id: record.remoteId ?? record.localId,
    name: text(patch['name']) || record.title || previous?.name || 'Entidad sin nombre',
    aliases,
    typeKey: text(patch['typeKey'])
      || text(record.payload['entityType'])
      || previous?.typeKey
      || 'CHARACTER',
    // Field definitions carry the accepted vocabulary. A free-form local patch
    // cannot safely recreate that contract, so existing structured fields win.
    enumeratedFields: previous?.enumeratedFields ?? [],
  };
}

function appendWarning(current: string | null, next: string): string {
  return [current, next].filter(Boolean).join(' ');
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringArray(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()));
}
