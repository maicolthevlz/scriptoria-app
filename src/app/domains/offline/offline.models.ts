import type { UploadMediaInput } from '../media/media.models';
import type { StoryCompilerSnapshot } from '../story-compiler/story-compiler.snapshot';

export type OfflineKind = 'IDEA' | 'CHAPTER' | 'SCENE' | 'ENTITY_SHEET' | 'WORKSPACE';
export type OfflineSyncState = 'LOCAL' | 'PENDING' | 'SYNCED' | 'CONFLICT';

export interface OfflineRecord {
  localId: string;
  /**
   * Cuenta a la que pertenece el borrador.
   *
   * El almacén local es del DISPOSITIVO, no de la sesión: sobrevive al cierre
   * de sesión. Sin este campo, quien iniciara sesión después veía los
   * borradores sin sincronizar del anterior. Nulo solo en registros creados
   * antes de esta corrección, que por eso quedan ocultos.
   */
  userId: string | null;
  projectId: string;
  remoteId: string | null;
  kind: OfflineKind;
  title: string;
  payload: Record<string, unknown>;
  baseVersion: number | null;
  serverUpdatedAt: string | null;
  syncState: OfflineSyncState;
  lastError: string | null;
  updatedAt: string;
  /** Identifies a durable local edit, independently of server revision/time. */
  localRevision?:string;
}

export function sameOfflineRevision(a:OfflineRecord|null,b:OfflineRecord):boolean{
  if(!a)return false;
  if(a.localRevision&&b.localRevision)return a.localRevision===b.localRevision&&a.updatedAt===b.updatedAt;
  return JSON.stringify(a)===JSON.stringify(b);
}
export function validOfflineRecord(value:unknown):value is OfflineRecord{
  const r=value as OfflineRecord;
  return !!r&&typeof r.localId==='string'&&typeof r.title==='string'&&!!r.payload&&typeof r.payload==='object'&&!Array.isArray(r.payload)&&typeof r.updatedAt==='string';
}

/** Preserve a displaced *unacknowledged* tab's edit in the existing Recovery
 * records, in the SAME transaction as its replacement. No second outbox and
 * no copy per keystroke. A revision UUID makes a retried commit idempotent. */
export function concurrentDraftRecovery(previous: OfflineRecord | null, next: OfflineRecord): OfflineRecord | null {
  if (!previous || previous.syncState === 'SYNCED'
    || (previous.kind !== 'CHAPTER' && previous.kind !== 'SCENE')
    || previous.userId !== next.userId || previous.projectId !== next.projectId
    || previous.remoteId !== next.remoteId || !previous.remoteId
    || previous.localRevision === next.localRevision
    // A new process/tab may legitimately continue the exact local revision it
    // read. A stale editor still preserves both branches below.
    || (typeof next.payload['observedLocalRevision'] === 'string'
      && previous.localRevision === next.payload['observedLocalRevision'])
    || typeof next.payload['localWriterId'] !== 'string'
    || previous.payload['localWriterId'] === next.payload['localWriterId']) return null;
  return {
    ...previous, localId: previous.localRevision ?? crypto.randomUUID(),
    remoteId: null, baseVersion: null, syncState: 'CONFLICT',
    payload: { ...previous.payload, deleted: false, recoverySourceDocumentId: previous.remoteId },
    lastError: 'Otra pestaña modificó este documento. Copia anterior conservada para comparar, recuperar o exportar; no se sincroniza automáticamente.',
  };
}

export interface OfflineQueueItem {
  id: string;
  localId: string;
  /** Igual que en el registro: una operación pendiente pertenece a una cuenta. */
  userId: string | null;
  projectId: string;
  operation: 'UPSERT' | 'DELETE';
  force: boolean;
  createdAt: string;
}

/**
 * An optimized image whose remote upload is still pending.
 *
 * The blob is stored natively by IndexedDB. Android's persistence adapter
 * encodes it only at the SQLite boundary, keeping the rest of the application
 * on the same model and avoiding a second synchronization subsystem.
 */
export interface OfflineMediaUpload {
  id: string;
  userId: string | null;
  projectId: string;
  input: Omit<UploadMediaInput, 'file'>;
  file: Blob;
  fileName: string;
  fileType: string;
  fileLastModified: number;
  createdAt: string;
  lastError: string | null;
}

/**
 * Last bounded Story Compiler input available on this device.
 *
 * It is account-scoped for the same reason as offline drafts: a device may be
 * shared by more than one Scriptoria account. The cache is input, never build
 * history, and is overwritten per project instead of growing without bound.
 */
export interface OfflineStoryCompilerSnapshot {
  readonly id: string;
  readonly userId: string;
  readonly projectId: string;
  readonly snapshot: StoryCompilerSnapshot;
  readonly cachedAt: string;
  readonly compilerVersion: string;
}

export function offlineStoryCompilerSnapshotId(userId: string, projectId: string): string {
  return `${userId}:${projectId}`;
}

/** The image is safe locally, but has not reached private storage yet. */
export class OfflineMediaUploadQueued extends Error {
    constructor(readonly uploadId: string, message='Imagen guardada en este dispositivo. Se subirá al recuperar la conexión.') {
      super(message);
    this.name = 'OfflineMediaUploadQueued';
  }
}

export interface OfflineDraftInput {
  userId: string;
  projectId: string;
  kind: OfflineKind;
  title: string;
  content: string;
  entityType?: string;
}

export function createOfflineRecord(input: OfflineDraftInput, now = new Date()): OfflineRecord {
  const title = input.title.trim(); const content = input.content;
  if (!title) throw new Error('El borrador necesita un título.');
  if (!input.userId) throw new Error('El borrador necesita una sesión iniciada.');
  return {
    localId: crypto.randomUUID(), userId: input.userId, projectId: input.projectId, remoteId: null, kind: input.kind, title,
    payload: { content, entityType: input.entityType || 'CHARACTER' }, baseVersion: null, serverUpdatedAt: null,
    syncState: 'LOCAL', lastError: null, updatedAt: now.toISOString(),
  };
}

/**
 * Si un registro pertenece a la sesión actual.
 *
 * Deniega por defecto en los dos casos ambiguos: sin sesión no se ve nada, y
 * un registro sin dueño —creado antes de esta corrección— no se atribuye a
 * quien pase por ahí. Se conserva en disco, pero no se muestra ni se
 * sincroniza: preferimos un borrador huérfano a entregárselo a otra cuenta.
 */
export function belongsToUser(
  item: { userId: string | null } | null | undefined,
  userId: string | null | undefined,
): boolean {
  if (!item || !userId) return false;
  return item.userId === userId;
}

/** Filtra una lista por dueño. Es la barrera que aplica el almacén. */
export function ownedBy<T extends { userId: string | null }>(
  items: readonly T[],
  userId: string | null | undefined,
): T[] {
  return items.filter(item => belongsToUser(item, userId));
}

export function textDocumentJson(content: string): Record<string, unknown> {
  const paragraphs = content.split(/\n{2,}/u).map(value => value.trim()).filter(Boolean);
  return { type: 'doc', content: (paragraphs.length ? paragraphs : ['']).map(value => ({ type: 'paragraph', content: value ? [{ type: 'text', text: value }] : undefined })) };
}

export function canTransitionOffline(from: OfflineSyncState, to: OfflineSyncState): boolean {
  const transitions: Record<OfflineSyncState, readonly OfflineSyncState[]> = {
    LOCAL: ['PENDING'], PENDING: ['SYNCED', 'CONFLICT', 'LOCAL'], SYNCED: ['LOCAL', 'PENDING'], CONFLICT: ['PENDING', 'LOCAL'],
  };
  return from === to || transitions[from].includes(to);
}
