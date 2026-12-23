import { Injectable, signal } from '@angular/core';
import { SketchDraft, parseSketchDraft } from './sketch-history';

const DATABASE_NAME = 'scriptoria-sketches';
const DATABASE_VERSION = 1;
const STORE = 'drafts';

export type SketchSaveState = 'idle' | 'loading' | 'saving' | 'saved' | 'error';

/**
 * Copia local de los bocetos, por cuenta y por proyecto.
 *
 * Antes el lienzo solo vivía en memoria: recargar borraba el dibujo mientras la
 * barra decía «Sin cambios pendientes» (QA-01). El estado de guardado se publica
 * aquí para que la barra global hable del boceto y no del manuscrito.
 */
@Injectable({ providedIn: 'root' })
export class SketchDraftStore {
  readonly state = signal<SketchSaveState>('idle');
  readonly active = signal(false);

  private database?: Promise<IDBDatabase>;
  private chain: Promise<void> = Promise.resolve();

  key(userId: string | null | undefined, projectId: string): string {
    return `${userId || 'local'}:${projectId}`;
  }

  async load(key: string): Promise<SketchDraft | null> {
    this.state.set('loading');
    try {
      const db = await this.open();
      const value = await request(db.transaction(STORE, 'readonly').objectStore(STORE).get(key));
      this.state.set('saved');
      return parseSketchDraft((value as { draft?: unknown } | undefined)?.draft);
    } catch {
      this.state.set('error');
      return null;
    }
  }

  /** Las escrituras se encadenan: la última siempre gana y ninguna se pierde. */
  save(key: string, draft: SketchDraft): Promise<void> {
    this.state.set('saving');
    const task = this.chain.then(async () => {
      const db = await this.open();
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).put({ key, draft });
      await complete(transaction);
    });
    this.chain = task.then(
      () => { this.state.set('saved'); },
      () => { this.state.set('error'); },
    );
    return this.chain;
  }

  private open(): Promise<IDBDatabase> {
    if (this.database) return this.database;
    this.database = new Promise<IDBDatabase>((resolve, reject) => {
      if (!globalThis.indexedDB) { reject(new Error('IndexedDB no disponible.')); return; }
      const open = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE, { keyPath: 'key' });
      };
      open.onsuccess = () => {
        open.result.onversionchange = () => { open.result.close(); this.database = undefined; };
        resolve(open.result);
      };
      open.onerror = () => reject(open.error ?? new Error('No se pudo abrir el almacén de bocetos.'));
    }).catch(error => { this.database = undefined; throw error; });
    return this.database;
  }
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB no respondió.'));
  });
}

function complete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo guardar el boceto.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Guardado del boceto cancelado.'));
  });
}
