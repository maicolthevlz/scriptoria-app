import { describe, expect, it } from 'vitest';

import {
  ProtectionSignal,
  ProtectionSignalKind,
  SIGNAL_SEVERITY,
  actionsForSignals,
  backupReminderDue,
  daysSinceArchive,
  normalizeBackupCadence,
  sortProtectionSignals,
  summarizeProtection,
} from './recovery.models';

function signal(kind: ProtectionSignalKind, count = 1): ProtectionSignal {
  return {
    kind,
    severity: SIGNAL_SEVERITY[kind],
    summary: kind,
    count,
    projectId: 'project-1',
    detectedAt: '2026-08-09T10:00:00.000Z',
  };
}

describe('summarizeProtection', () => {
  it('reports OK only when nothing needs attention', () => {
    expect(summarizeProtection([])).toBe('OK');
    expect(summarizeProtection([signal('SYNCED'), signal('VERSION_AVAILABLE')])).toBe('OK');
  });

  it('never averages away a single at-risk signal', () => {
    const signals = [
      signal('SYNCED'),
      signal('VERSION_AVAILABLE'),
      signal('SYNCED'),
      signal('CONFLICT'),
    ];

    expect(summarizeProtection(signals)).toBe('AT_RISK');
  });

  it('downgrades to ATTENTION for pending work that is not yet lost', () => {
    expect(summarizeProtection([signal('SYNCED'), signal('PENDING_SYNC', 3)])).toBe('ATTENTION');
  });

  it('treats a stale backup as attention, not a failure', () => {
    expect(SIGNAL_SEVERITY['STALE_BACKUP']).toBe('ATTENTION');
  });
});

describe('sortProtectionSignals', () => {
  it('puts the most severe first, then the largest', () => {
    const sorted = sortProtectionSignals([
      signal('SYNCED'),
      signal('PENDING_SYNC', 2),
      signal('CONFLICT'),
      signal('PENDING_SYNC', 9),
    ]);

    expect(sorted.map(item => item.kind)).toEqual([
      'CONFLICT',
      'PENDING_SYNC',
      'PENDING_SYNC',
      'SYNCED',
    ]);
    expect(sorted[1].count).toBe(9);
  });
});

describe('actionsForSignals', () => {
  it('offers the archive download unconditionally', () => {
    expect(actionsForSignals([]).map(action => action.kind)).toEqual(['DOWNLOAD_ARCHIVE']);
  });

  it('offers retry only when there is something to retry', () => {
    const kinds = actionsForSignals([signal('SYNC_FAILED')]).map(action => action.kind);
    expect(kinds).toContain('RETRY_SYNC');
    expect(kinds).not.toContain('REVIEW_CONFLICT');
  });
});

describe('backupReminderDue', () => {
  const now = new Date('2026-08-09T00:00:00.000Z');

  it('stays quiet on an empty project', () => {
    expect(backupReminderDue({
      cadence: 'MONTHLY', lastArchiveAt: null, hasContent: false, now,
    })).toBe(false);
  });

  it('stays quiet when the author opted out', () => {
    expect(backupReminderDue({
      cadence: 'NEVER', lastArchiveAt: null, hasContent: true, now,
    })).toBe(false);
  });

  it('asks once a project with content has never been archived', () => {
    expect(backupReminderDue({
      cadence: 'MONTHLY', lastArchiveAt: null, hasContent: true, now,
    })).toBe(true);
  });

  it('respects the chosen cadence', () => {
    const twentyDaysAgo = '2026-07-20T00:00:00.000Z';

    expect(backupReminderDue({
      cadence: 'FORTNIGHTLY', lastArchiveAt: twentyDaysAgo, hasContent: true, now,
    })).toBe(true);
    expect(backupReminderDue({
      cadence: 'MONTHLY', lastArchiveAt: twentyDaysAgo, hasContent: true, now,
    })).toBe(false);
  });

  it('treats an unparseable timestamp as never archived', () => {
    expect(backupReminderDue({
      cadence: 'MONTHLY', lastArchiveAt: 'ayer', hasContent: true, now,
    })).toBe(true);
  });
});

describe('daysSinceArchive', () => {
  it('returns null when there is no archive yet', () => {
    expect(daysSinceArchive(null)).toBeNull();
  });

  it('counts whole days', () => {
    expect(daysSinceArchive('2026-07-28T00:00:00.000Z', new Date('2026-08-09T00:00:00.000Z')))
      .toBe(12);
  });
});

describe('normalizeBackupCadence', () => {
  it('falls back to monthly for anything unrecognised', () => {
    expect(normalizeBackupCadence('WEEKLY')).toBe('MONTHLY');
    expect(normalizeBackupCadence(undefined)).toBe('MONTHLY');
    expect(normalizeBackupCadence('QUARTERLY')).toBe('QUARTERLY');
  });
});
