import type { Session } from '@supabase/supabase-js';

/** Same key as supabase-js, not a second token store. Local identity only:
 * never use this value to authorize a remote request or infer Premium/roles. */
export function authStorageKey(url: string): string {
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
}

export function readCachedSession(storage: Pick<Storage, 'getItem'>, key: string): Session | null {
  try {
    const raw = storage.getItem(key);
    if (!raw || raw.length > 128_000) return null;
    const value = JSON.parse(raw) as Partial<Session> | null;
    if (!value || typeof value !== 'object' || !value.user ||
      typeof value.user.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(value.user.id) ||
      typeof value.access_token !== 'string' || !value.access_token ||
      typeof value.refresh_token !== 'string' || !value.refresh_token ||
      typeof value.expires_at !== 'number' || !Number.isFinite(value.expires_at)) return null;
    if (value.user.factors != null && !Array.isArray(value.user.factors)) return null;
    return value as Session;
  } catch { return null; } // Preserve corrupt storage for recovery; never remove it here.
}

export type LocalAuthState = 'AUTHENTICATED_ONLINE' | 'AUTHENTICATED_CACHED' | 'SESSION_EXPIRED_OFFLINE' | 'SIGNED_OUT';
export function localAuthState(session: Session | null, remotelyValidated: boolean, now = Date.now()): LocalAuthState {
  if (!session) return 'SIGNED_OUT';
  if ((session.expires_at ?? 0) * 1000 <= now) return 'SESSION_EXPIRED_OFFLINE';
  return remotelyValidated ? 'AUTHENTICATED_ONLINE' : 'AUTHENTICATED_CACHED';
}
