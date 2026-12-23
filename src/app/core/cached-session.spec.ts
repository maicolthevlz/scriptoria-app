import { afterEach, describe, expect, it, vi } from 'vitest';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { authStorageKey, localAuthState, readCachedSession } from './cached-session';
import { SessionService, supabase } from './services';

const uid = 'dbd00000-0000-4000-8000-000000000001';
const fixture = (expiry = Date.now() / 1000 + 3600): Session => ({
  access_token: 'fixture-token', refresh_token: 'fixture-refresh', expires_at: expiry,
  expires_in: 3600, token_type: 'bearer', user: { id: uid, factors: [] },
} as unknown as Session);
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('SDK cached identity, never remote authorization', () => {
  it('uses the SDK storage key without making a second store', () => {
    expect(authStorageKey('https://project.supabase.co')).toBe('sb-project-auth-token');
  });
  it('accepts a structurally valid expired session for LOCAL access', () => {
    const stored = fixture(1);
    expect(readCachedSession({ getItem: () => JSON.stringify(stored) }, 'key')).toEqual(stored);
    expect(localAuthState(stored, false)).toBe('SESSION_EXPIRED_OFFLINE');
  });
  it.each([null, '{}', '{', 'null', JSON.stringify({ ...fixture(), user: {} }),
    JSON.stringify({ ...fixture(), refresh_token: null }), 'x'.repeat(128_001)])('rejects missing/corrupt cached identity without deleting storage (%#)', raw => {
    const storage = { getItem: () => raw, removeItem: vi.fn() };
    expect(readCachedSession(storage, 'key')).toBeNull();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });
  it('does not treat cached roles/user_metadata as verified authentication', () => {
    expect(localAuthState(fixture(), false)).toBe('AUTHENTICATED_CACHED');
    expect(localAuthState(fixture(), true)).toBe('AUTHENTICATED_ONLINE');
    expect(localAuthState(null, true)).toBe('SIGNED_OUT');
  });
});

function create(stored: Session | null = fixture(1)) {
  vi.stubGlobal('localStorage', { getItem: () => stored ? JSON.stringify(stored) : null });
  let changed!: (event: AuthChangeEvent, session: Session | null) => void;
  const unsubscribe = vi.fn();
  vi.spyOn(supabase.auth, 'onAuthStateChange').mockImplementation(callback => {
    changed = callback as typeof changed;
    return { data: { subscription: { unsubscribe } } } as never;
  });
  const getSession = vi.spyOn(supabase.auth, 'getSession').mockReturnValue(new Promise(() => {}));
  const getUser = vi.spyOn(supabase.auth, 'getUser').mockReturnValue(new Promise(() => {}));
  const injector = Injector.create({ providers: [{ provide: DestroyRef, useValue: { onDestroy: vi.fn() } }] });
  const service = runInInjectionContext(injector, () => new SessionService());
  return { service, changed, getSession, getUser, injector };
}

describe('cold boot session readiness', () => {
  it('opens the cached local partition while refresh/validation NEVER completes', async () => {
    const { service, getSession, getUser } = create();
    await service.restore();
    void service.validateLiveSession();
    expect(service.ready()).toBe(true);
    expect(service.user()?.id).toBe(uid);
    expect(service.localAuthState()).toBe('SESSION_EXPIRED_OFFLINE');
    expect(getSession).not.toHaveBeenCalled();
    expect(getUser).toHaveBeenCalledOnce();
  });
  it('does not discard cached identity on a transient null INITIAL_SESSION', () => {
    const { service, changed } = create();
    changed('INITIAL_SESSION', null);
    expect(service.user()?.id).toBe(uid);
  });
  it('honors explicit SDK signout and never restores the old account', async () => {
    const { service, changed } = create();
    changed('SIGNED_OUT', null);
    await service.restore();
    expect(service.user()).toBeNull();
    expect(service.localAuthState()).toBe('SIGNED_OUT');
  });
  it('retains MFA requirements for cached sessions', () => {
    const stored = fixture();
    stored.user.factors = [{ id: 'factor', status: 'verified', factor_type: 'totp' }] as never;
    const { service } = create(stored);
    expect(service.mfaRequired()).toBe(true);
    expect(service.isAuthenticated()).toBe(false);
  });
  it('clears identity after definitive server revocation without any local draft deletion API', async () => {
    const { service, getUser, changed } = create();
    getUser.mockResolvedValue({ data: { user: null }, error: { status: 401, code: 'session_not_found' } } as never);
    vi.spyOn(supabase.auth, 'signOut').mockImplementation(async () => { changed('SIGNED_OUT', null); return { error: null }; });
    await service.validateLiveSession(true);
    expect(service.user()).toBeNull();
  });
});
