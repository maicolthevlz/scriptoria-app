import { Injectable } from '@angular/core';
import { SessionService } from '../../core/services';

import { WritingSession } from './writing.models';
import { SessionIntent, normalizeIntent } from './session-intent.models';

const STORAGE_KEY = 'scriptoria.session-intent.v1';
const MAX_ENTRIES = 400;

/**
 * Remembers what a writer said they were doing in each session.
 *
 * **Known limitation, deliberately not hidden:** sessions are created by the
 * `start_writing_session` RPC, whose signature is fixed and which has no
 * metadata column to carry intent. Adding one needs a database migration
 * this build cannot apply, so intent lives on the device that started the
 * session.
 *
 * The consequence is honest and bounded: intent survives reloads and drives
 * the summary and history on the device where the writing happened. A
 * session started on another device falls back to inferring from `mode`
 * (REVISION → Revisar, otherwise Escribir), which is never wrong, only less
 * specific. When the RPC gains a metadata parameter, `resolve()` should read
 * the server value first and this store becomes a cache.
 */
@Injectable({ providedIn: 'root' })
export class SessionIntentStore {
  constructor(private readonly sessions: SessionService) {}

  private storageKey(): string | null {
    const userId = this.sessions.user()?.id;
    return userId ? `${STORAGE_KEY}:${userId}` : null;
  }

  remember(sessionId: string, intent: SessionIntent): void {
    const entries = this.read();
    entries[sessionId] = intent;

    // Bounded: a long-lived device should not accumulate an entry per
    // session for ever.
    const keys = Object.keys(entries);
    if (keys.length > MAX_ENTRIES) {
      for (const key of keys.slice(0, keys.length - MAX_ENTRIES)) delete entries[key];
    }

    this.write(entries);
  }

  /** The declared intent when we have it, otherwise inferred from the mode. */
  resolve(session: Pick<WritingSession, 'id' | 'mode'>): SessionIntent {
    return normalizeIntent(this.read()[session.id], session.mode);
  }

  forget(sessionId: string): void {
    const entries = this.read();
    if (!(sessionId in entries)) return;
    delete entries[sessionId];
    this.write(entries);
  }

  private read(): Record<string, SessionIntent> {
    try {
      const key = this.storageKey();
      if (!key) return {};
      const parsed = JSON.parse(localStorage.getItem(key) ?? '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, SessionIntent>
        : {};
    } catch {
      return {};
    }
  }

  private write(entries: Record<string, SessionIntent>): void {
    try {
      const key = this.storageKey();
      if (key) localStorage.setItem(key, JSON.stringify(entries));
    } catch {
      /* private mode — intent falls back to the mode inference */
    }
  }
}
