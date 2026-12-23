import {
  ContinuityContext,
  ContinuityDocument,
  ContinuityEntity,
  ContinuityEvent,
  ContinuityMention,
  ContinuityThread,
  normalizeNarrativeMode,
} from './continuity.models';

const EMPTY: ContinuityContext = { documents: [], entities: [], mentions: [], events: [], threads: [] };

/** Defensive decoder for the hand-built JSON returned by PostgreSQL. */
export function normalizeContinuitySnapshot(value: unknown): ContinuityContext {
  if (!isRecord(value)) return EMPTY;
  return {
    documents: asArray(value['documents']).map(readDocument).filter(present),
    entities: asArray(value['entities']).map(readEntity).filter(present),
    mentions: asArray(value['mentions']).map(readMention).filter(present),
    events: asArray(value['events']).map(readEvent).filter(present),
    threads: asArray(value['threads']).map(readThread).filter(present),
  };
}

function readDocument(raw: unknown): ContinuityDocument | null {
  if (!isRecord(raw) || typeof raw['id'] !== 'string') return null;
  if (typeof raw['order'] !== 'number' || !Number.isFinite(raw['order'])) return null;
  return {
    id: raw['id'],
    title: text(raw['title']) || 'Sin título',
    order: raw['order'],
    wordCount: typeof raw['wordCount'] === 'number' ? raw['wordCount'] : 0,
    ...(typeof raw['version'] === 'number' ? { version: raw['version'] } : {}),
    ...(typeof raw['updatedAt'] === 'string' ? { updatedAt: raw['updatedAt'] } : {}),
    narrativeMode: normalizeNarrativeMode(raw['narrativeMode']),
  };
}

function readEntity(raw: unknown): ContinuityEntity | null {
  if (!isRecord(raw) || typeof raw['id'] !== 'string') return null;
  return {
    id: raw['id'],
    name: text(raw['name']) || 'Sin nombre',
    aliases: [...new Set(asArray(raw['aliases']).map(text).map(alias => alias.trim()).filter(Boolean))],
    typeKey: text(raw['typeKey']),
    enumeratedFields: asArray(raw['enumeratedFields']).map(field => {
      if (!isRecord(field)) return null;
      const vocabulary = asArray(field['vocabulary']).map(text).filter(Boolean);
      const value = text(field['value']);
      if (!value || vocabulary.length < 2) return null;
      return { fieldKey: text(field['fieldKey']), label: text(field['label']), value, vocabulary };
    }).filter(present),
  };
}

function readMention(raw: unknown): ContinuityMention | null {
  if (!isRecord(raw)) return null;
  const documentId = text(raw['documentId']);
  const entityId = text(raw['entityId']);
  if (!documentId || !entityId) return null;
  const excerpts = asArray(raw['excerpts']).map(text).filter(Boolean);
  const roles = asArray(raw['roles']).map(text).filter(Boolean);
  return { documentId, entityId, ...(roles.length ? { roles } : {}), ...(excerpts.length ? { excerpts } : {}) };
}

function readEvent(raw: unknown): ContinuityEvent | null {
  if (!isRecord(raw) || typeof raw['id'] !== 'string') return null;
  const roles: Record<string, string> = {};
  if (isRecord(raw['roles'])) {
    for (const [entityId, role] of Object.entries(raw['roles'])) {
      const value = text(role);
      if (value) roles[entityId] = value;
    }
  }
  return {
    id: raw['id'],
    title: text(raw['title']) || 'Evento sin título',
    sortValue: typeof raw['sortValue'] === 'number' ? raw['sortValue'] : null,
    documentId: text(raw['documentId']) || null,
    roles,
    narrativeMode: normalizeNarrativeMode(raw['narrativeMode']),
  };
}

function readThread(raw: unknown): ContinuityThread | null {
  if (!isRecord(raw) || typeof raw['id'] !== 'string') return null;
  return {
    id: raw['id'],
    name: text(raw['name']) || 'Trama sin título',
    entityIds: asArray(raw['entityIds']).map(text).filter(Boolean),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function asArray(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function text(value: unknown): string { return typeof value === 'string' ? value : ''; }
function present<T>(value: T | null): value is T { return value !== null; }
