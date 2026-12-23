import {
  DocumentStatus,
  DocumentType,
  NarrativeDocument,
  StructuredContent,
  WritingStatus,
  documentMetrics,
} from '../documents/document.models';
import { OfflineRecord } from './offline.models';

/**
 * El documento tal y como está **en este dispositivo**.
 *
 * En un modelo local-first el disco es la verdad mientras haya algo sin subir.
 * Esta es la regla que lo hace cierto: si un capítulo tiene cambios pendientes,
 * lo que se lee es la copia local, no la del servidor. Sin esto, el escritor
 * abriría su capítulo y vería la versión de antes de escribir —la del
 * servidor— con su trabajo escondido en una cola. Es la clase de fallo que
 * hace que alguien crea que perdió una tarde entera.
 *
 * Cuando la cola se vacía, el registro desaparece y vuelve a mandar el
 * servidor. La copia local no es una segunda verdad permanente: es la verdad
 * mientras dura el trayecto.
 */

/** Los estados en los que el registro local todavía manda. */
const PENDING_STATES = new Set(['LOCAL', 'PENDING', 'CONFLICT']);
const DOCUMENT_TYPES = new Set<DocumentType>([
  'SERIES', 'BOOK', 'PART', 'ARC', 'VOLUME', 'CHAPTER', 'SCENE', 'PAGE', 'PANEL', 'ACT', 'SEQUENCE', 'NOTE',
]);
const DOCUMENT_STATUSES = new Set<DocumentStatus>([
  'IDEA', 'PLANNED', 'DRAFT', 'REVISION', 'COMPLETE', 'ARCHIVED', 'TRASHED',
]);
const WRITING_STATUSES = new Set<WritingStatus>([
  'NOT_STARTED', 'DRAFT', 'INCOMPLETE', 'NEEDS_WORK', 'IN_REVIEW', 'COMPLETE',
]);

export interface PendingDocumentState {
  readonly documentType: DocumentType;
  readonly parentId: string | null;
  readonly title: string;
  readonly summary: string | null;
  readonly contentJson: StructuredContent;
  readonly plainText: string;
  readonly status: DocumentStatus;
  readonly writingStatus: WritingStatus;
  readonly position: number;
  readonly metadata: Record<string, unknown>;
}

export function isPending(record: OfflineRecord | null | undefined): boolean {
  return Boolean(record) && PENDING_STATES.has(record!.syncState);
}

/**
 * Aplica sobre un documento lo que hay guardado en local.
 *
 * `base` es lo último que se sabe del servidor, cuando se sabe algo. Para un
 * capítulo creado sin conexión no hay base y se construye entero desde el
 * registro.
 *
 * Conserva la revisión BASE del borrador. La revisión remota consultada al
 * reabrir puede ser posterior: asignarla a prosa antigua sería un rebase sin
 * comparar. Si no se conoce la base, cero no autoriza sobrescribir el servidor.
 */
export function applyPending(record: OfflineRecord, base: NarrativeDocument | null): NarrativeDocument {
  const state = readPendingDocumentState(record, base);
  const metrics = documentMetrics(state.plainText);
  const originVersion=Number.isSafeInteger(record.baseVersion)&&record.baseVersion!>=0?record.baseVersion!:0;

  if (base) {
    return {
      ...base,
      version: originVersion,
      localRevision: record.localRevision,
      parentId: state.parentId,
      documentType: state.documentType,
      title: state.title,
      summary: state.summary,
      contentJson: state.contentJson,
      plainText: state.plainText,
      status: state.status,
      writingStatus: state.writingStatus,
      position: state.position,
      wordCount: metrics.wordCount,
      estimatedReadingMinutes: metrics.estimatedReadingMinutes,
      metadata: state.metadata,
      updatedAt: new Date(record.updatedAt),
    };
  }

  // Sin copia base: reconstruir desde el registro; puede ser un borrador nuevo
  // o un documento conocido cuyo cache falta. No inventar una revisión remota.
  return {
    id: record.remoteId ?? record.localId,
    projectId: record.projectId,
    parentId: state.parentId,
    documentType: state.documentType,
    title: state.title,
    summary: state.summary,
    contentJson: state.contentJson,
    plainText: state.plainText,
    status: state.status,
    writingStatus: state.writingStatus,
    position: state.position,
    wordCount: metrics.wordCount,
    estimatedReadingMinutes: metrics.estimatedReadingMinutes,
    metadata: state.metadata,
    // Cero significa «el servidor no ha visto esto todavía», y es lo que hace
    // que la sincronización sepa que tiene que crearlo en vez de actualizarlo.
    version: originVersion,
    localRevision: record.localRevision,
    createdAt: new Date(record.updatedAt),
    updatedAt: new Date(record.updatedAt),
  };
}

/**
 * Reconstruye el estado lógico completo de un documento pendiente.
 *
 * Los registros antiguos solo contienen texto. En ese caso se cae a la copia
 * del servidor; los registros nuevos llevan todos los campos editables y la
 * estructura necesaria para crear el documento sin perder su tipo.
 */
export function readPendingDocumentState(
  record: OfflineRecord,
  base: NarrativeDocument | null,
): PendingDocumentState {
  const payload = record.payload;
  const fallbackType: DocumentType = record.kind === 'SCENE' ? 'SCENE' : 'CHAPTER';
  const documentType = readEnum(payload['documentType'], DOCUMENT_TYPES)
    ?? base?.documentType
    ?? fallbackType;
  const status = readEnum(payload['status'], DOCUMENT_STATUSES) ?? base?.status ?? 'DRAFT';
  const writingStatus = readEnum(payload['writingStatus'], WRITING_STATUSES)
    ?? base?.writingStatus
    ?? 'DRAFT';

  return {
    documentType,
    parentId: readNullableString(payload, 'parentId', base?.parentId ?? null),
    title: record.title || base?.title || 'Sin título',
    summary: readNullableString(payload, 'summary', base?.summary ?? null),
    contentJson: readStructured(payload['contentJson']) ?? base?.contentJson ?? emptyContent(),
    plainText: typeof payload['content'] === 'string' ? payload['content'] : base?.plainText ?? '',
    status,
    writingStatus,
    position: readFiniteNumber(payload['position']) ?? base?.position ?? 0,
    metadata: hasOwn(payload, 'metadata')
      ? readObject(payload['metadata'])
      : base?.metadata ?? {},
  };
}

/**
 * Mezcla los pendientes en un índice de capítulos.
 *
 * Los creados sin conexión se añaden al final y los editados se actualizan en
 * su sitio. Sin esto, un capítulo creado en un avión no aparecería en el índice
 * de su propia obra hasta volver a tener red.
 */
export function mergePending(
  documents: readonly NarrativeDocument[],
  records: readonly OfflineRecord[],
): NarrativeDocument[] {
  const byId = new Map(documents.map(document => [document.id, document]));

  for (const record of records) {
    if (!isPending(record)) continue;
    if (record.kind !== 'CHAPTER' && record.kind !== 'SCENE') continue;
    const id = record.remoteId ?? record.localId;
    byId.set(id, applyPending(record, byId.get(id) ?? null));
  }

  return [...byId.values()].sort((left, right) => left.position - right.position);
}

function readStructured(value: unknown): StructuredContent | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as StructuredContent
    : null;
}

function readObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function readNullableString(
  source: Record<string, unknown>,
  key: string,
  fallback: string | null,
): string | null {
  if (!hasOwn(source, key)) return fallback;
  const value = source[key];
  return typeof value === 'string' ? value : value === null ? null : fallback;
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readEnum<T extends string>(value: unknown, allowed: ReadonlySet<T>): T | null {
  return typeof value === 'string' && allowed.has(value as T) ? value as T : null;
}

function hasOwn(source: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(source, key);
}

function emptyContent(): StructuredContent {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}
