import { Injectable } from '@angular/core';
import { SessionService } from '../../core/services';

import { ContinuityNote, normalizeNote } from './continuity-note';

const STORAGE_KEY = 'scriptoria.continuity-notes.v1';
const MAX_ENTRIES = 200;

/**
 * Dónde vive la línea de «¿qué pasa después?».
 *
 * **Limitación conocida, y no escondida:** vive en el dispositivo, igual que
 * `SessionIntentStore` y por la misma razón — el documento no tiene una
 * columna donde guardarla y añadirla es una migración con su RLS, su
 * sincronización y su resolución de conflictos offline. Empezar por ahí habría
 * retrasado la única parte que de verdad importa: que mañana la línea esté
 * arriba.
 *
 * La consecuencia es honesta y acotada: quien escribe en el móvil y sigue en
 * el móvil —que es casi todo el mundo, casi siempre— la encuentra. Quien
 * cambia de aparato, no. Cuando exista la columna, `read()` pasa a preferir el
 * valor del servidor y esto queda como caché.
 *
 * Nada de esto puede tumbar el editor: sin almacenamiento —modo privado, cuota
 * llena— se devuelve nulo y no se enseña ningún gancho. Perder una nota no
 * merece una pantalla de error.
 */
@Injectable({ providedIn: 'root' })
export class ContinuityNoteStore {
  constructor(private readonly sessions: SessionService) {}

  private storageKey(): string | null {
    const userId = this.sessions.user()?.id;
    // Unscoped legacy records have no verifiable owner; keep them on disk,
    // but never adopt them into whichever account signs in next.
    return userId ? `${STORAGE_KEY}:${userId}` : null;
  }

  read(documentId: string): ContinuityNote | null {
    return this.readAll()[documentId] ?? null;
  }

  /** Guarda la línea. Una vacía borra la anterior en vez de dejar un hueco. */
  save(documentId: string, text: string): ContinuityNote | null {
    const clean = normalizeNote(text);
    if (!clean) {
      this.forget(documentId);
      return null;
    }

    const note: ContinuityNote = { documentId, text: clean, savedAt: Date.now() };
    const entries = this.readAll();
    entries[documentId] = note;

    // Acotado: un aparato de dos años no debe acumular una nota por cada
    // documento que se abrió alguna vez. Se van las más viejas.
    const keys = Object.keys(entries);
    if (keys.length > MAX_ENTRIES) {
      const oldest = keys
        .sort((left, right) => (entries[left]!.savedAt) - (entries[right]!.savedAt))
        .slice(0, keys.length - MAX_ENTRIES);
      for (const key of oldest) delete entries[key];
    }

    this.write(entries);
    return note;
  }

  forget(documentId: string): void {
    const entries = this.readAll();
    if (!(documentId in entries)) return;
    delete entries[documentId];
    this.write(entries);
  }

  private readAll(): Record<string, ContinuityNote> {
    try {
      const key = this.storageKey();
      if (!key) return {};
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return parsed as Record<string, ContinuityNote>;
    } catch {
      return {};
    }
  }

  private write(entries: Record<string, ContinuityNote>): void {
    try {
      const key = this.storageKey();
      if (key) localStorage.setItem(key, JSON.stringify(entries));
    } catch {
      /* modo privado o cuota llena: se sigue sin gancho */
    }
  }
}
