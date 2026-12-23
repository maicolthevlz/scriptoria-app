import { describe, expect, it } from 'vitest';

import { OfflineRecord, OfflineSyncState } from '../offline/offline.models';
import {
  ProtectionSignal,
  SIGNAL_SEVERITY,
  summarizeProtection,
} from './recovery.models';

/**
 * The classification rules the Recovery Center depends on.
 *
 * `RecoveryService` reaches into IndexedDB and Supabase, so these tests
 * target the pure decisions it makes about a record: the difference between
 * "not sent yet" and "we tried and failed" is what separates an honest
 * amber state from a false green one.
 */

function record(overrides: Partial<OfflineRecord> = {}): OfflineRecord {
  return {
    localId: crypto.randomUUID(),
    userId: 'user-1',
    projectId: 'project-1',
    remoteId: null,
    kind: 'CHAPTER',
    title: 'Capítulo 1',
    payload: { content: 'texto' },
    baseVersion: null,
    serverUpdatedAt: null,
    syncState: 'LOCAL',
    lastError: null,
    updatedAt: '2026-08-09T10:00:00.000Z',
    ...overrides,
  };
}

/** Mirrors `RecoveryService.isLocalAhead`. */
function isLocalAhead(item: OfflineRecord): boolean {
  if (item.syncState !== 'SYNCED' || !item.serverUpdatedAt) return false;
  const local = Date.parse(item.updatedAt);
  const server = Date.parse(item.serverUpdatedAt);
  return Number.isFinite(local) && Number.isFinite(server) && local > server;
}

/** Mirrors the LOCAL split in `RecoveryService.snapshot`. */
function classifyLocal(item: OfflineRecord): 'SYNC_FAILED' | 'LOCAL_ONLY' | null {
  if (item.syncState !== 'LOCAL') return null;
  return item.lastError ? 'SYNC_FAILED' : 'LOCAL_ONLY';
}

function signalOf(kind: keyof typeof SIGNAL_SEVERITY, count = 1): ProtectionSignal {
  return {
    kind,
    severity: SIGNAL_SEVERITY[kind],
    summary: kind,
    count,
    projectId: 'project-1',
    detectedAt: '2026-08-09T10:00:00.000Z',
  };
}

describe('local record classification', () => {
  it('separates a failed sync from an untouched local draft', () => {
    expect(classifyLocal(record({ lastError: 'La red falló' }))).toBe('SYNC_FAILED');
    expect(classifyLocal(record({ lastError: null }))).toBe('LOCAL_ONLY');
  });

  it('ignores records that are not local', () => {
    for (const state of ['PENDING', 'SYNCED', 'CONFLICT'] as OfflineSyncState[]) {
      expect(classifyLocal(record({ syncState: state }))).toBeNull();
    }
  });
});

describe('local-ahead detection', () => {
  it('flags a synced record edited after the server copy', () => {
    expect(isLocalAhead(record({
      syncState: 'SYNCED',
      serverUpdatedAt: '2026-08-09T09:00:00.000Z',
      updatedAt: '2026-08-09T10:00:00.000Z',
    }))).toBe(true);
  });

  it('does not flag a record the server already knows about', () => {
    expect(isLocalAhead(record({
      syncState: 'SYNCED',
      serverUpdatedAt: '2026-08-09T10:00:00.000Z',
      updatedAt: '2026-08-09T10:00:00.000Z',
    }))).toBe(false);
  });

  it('does not flag a record that never synced', () => {
    expect(isLocalAhead(record({ syncState: 'LOCAL', serverUpdatedAt: null }))).toBe(false);
  });

  it('ignores an unparseable server timestamp instead of guessing', () => {
    expect(isLocalAhead(record({
      syncState: 'SYNCED',
      serverUpdatedAt: 'ayer',
    }))).toBe(false);
  });
});

describe('headline state from aggregated signals', () => {
  it('is green only when nothing needs attention', () => {
    expect(summarizeProtection([signalOf('SYNCED', 4)])).toBe('OK');
    expect(summarizeProtection([signalOf('SYNCED'), signalOf('VERSION_AVAILABLE')])).toBe('OK');
  });

  it('never reports green while a conflict exists', () => {
    expect(summarizeProtection([
      signalOf('SYNCED', 40),
      signalOf('VERSION_AVAILABLE'),
      signalOf('CONFLICT'),
    ])).toBe('AT_RISK');
  });

  it('treats a stale backup as attention, not failure', () => {
    expect(summarizeProtection([signalOf('STALE_BACKUP')])).toBe('ATTENTION');
  });

  it('treats a failed sync as at-risk, not merely pending', () => {
    expect(SIGNAL_SEVERITY['SYNC_FAILED']).toBe('AT_RISK');
    expect(SIGNAL_SEVERITY['PENDING_SYNC']).toBe('ATTENTION');
  });
});
