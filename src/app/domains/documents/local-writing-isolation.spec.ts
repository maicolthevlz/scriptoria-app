import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../core/services';
import { ContinuityNoteStore } from './continuity-note.store';
import { SessionIntentStore } from './session-intent.store';

describe('device writing state account isolation', () => {
  let userId: string | null;
  let values: Map<string, string>;
  const sessions = { user: () => userId ? { id: userId } : null } as SessionService;
  beforeEach(() => {
    userId = 'user-a';
    values = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('isolates the same document and restores notes after account switching/reload', () => {
    const store = new ContinuityNoteStore(sessions);
    store.save('document', 'Private next scene');
    userId = 'user-b';
    expect(store.read('document')).toBeNull();
    store.save('document', 'Other next scene');
    userId = 'user-a';
    expect(new ContinuityNoteStore(sessions).read('document')?.text).toBe('Private next scene');
  });

  it('isolates session intent and does not delete another account entry', () => {
    const store = new SessionIntentStore(sessions);
    store.remember('session', 'PLAN');
    userId = 'user-b';
    const session = { id: 'session', mode: 'FIRST_DRAFT' as const };
    expect(store.resolve(session)).toBe('WRITE');
    store.forget('session');
    userId = 'user-a';
    expect(new SessionIntentStore(sessions).resolve(session)).toBe('PLAN');
  });

  it('does not adopt unowned legacy entries or persist after logout', () => {
    values.set('scriptoria.continuity-notes.v1', JSON.stringify({ d: { text: 'legacy' } }));
    values.set('scriptoria.session-intent.v1', JSON.stringify({ s: 'PLAN' }));
    expect(new ContinuityNoteStore(sessions).read('d')).toBeNull();
    expect(new SessionIntentStore(sessions).resolve({ id: 's', mode: 'REVISION' })).toBe('REVISE');
    userId = null;
    new ContinuityNoteStore(sessions).save('d', 'signed out');
    new SessionIntentStore(sessions).remember('s', 'PLAN');
    expect(values.size).toBe(2);
  });

  it('degrades silently when device storage fails', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('quota'); }, setItem: () => { throw new Error('quota'); } });
    expect(new ContinuityNoteStore(sessions).read('d')).toBeNull();
    expect(() => new SessionIntentStore(sessions).remember('s', 'WRITE')).not.toThrow();
  });
});
