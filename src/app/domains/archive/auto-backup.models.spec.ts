import { describe, expect, it } from 'vitest';

import {
  AutoBackupState,
  MIN_BACKUP_GAP_MINUTES,
  backupFileName,
  backupSummary,
  shouldAutoBackup,
} from './auto-backup.models';

/**
 * The promise is «tu obra está en tu teléfono, sin que hagas nada». These
 * tests hold the two halves of it: the copy really happens when it matters,
 * and it does not happen so often that it costs the writer battery or a
 * worn-out card.
 */

const at = (iso: string) => new Date(iso);

const state = (patch: Partial<AutoBackupState> = {}): AutoBackupState => ({
  enabled: true,
  lastBackupAt: null,
  projectUpdatedAt: '2026-08-24T10:00:00.000Z',
  hasContent: true,
  ...patch,
});

describe('when the copy runs', () => {
  it('runs the very first time, because that copy exists nowhere else', () => {
    expect(shouldAutoBackup(state())).toEqual({ run: true });
  });

  it('runs again once the writer has been working', () => {
    expect(shouldAutoBackup(
      state({ lastBackupAt: '2026-08-24T09:00:00.000Z', projectUpdatedAt: '2026-08-24T10:00:00.000Z' }),
      at('2026-08-24T10:05:00.000Z'),
    )).toEqual({ run: true });
  });
});

describe('when it stays out of the way', () => {
  it('does nothing when the writer turned it off', () => {
    expect(shouldAutoBackup(state({ enabled: false })))
      .toEqual({ run: false, because: 'DISABLED' });
  });

  it('does nothing on an empty project', () => {
    // There is nothing to lose yet, and a backup notice on a blank page is
    // the kind of noise an author learns to ignore.
    expect(shouldAutoBackup(state({ hasContent: false })))
      .toEqual({ run: false, because: 'EMPTY' });
  });

  it('refuses to rewrite an identical file', () => {
    expect(shouldAutoBackup(
      state({ lastBackupAt: '2026-08-24T10:30:00.000Z', projectUpdatedAt: '2026-08-24T10:00:00.000Z' }),
      at('2026-08-24T12:00:00.000Z'),
    )).toEqual({ run: false, because: 'UNCHANGED' });
  });

  it('does not write once per autosave', () => {
    // The editor saves every few seconds. Without the floor, a two-hour
    // session would write the whole manuscript to storage a hundred times.
    expect(shouldAutoBackup(
      state({ lastBackupAt: '2026-08-24T10:00:00.000Z', projectUpdatedAt: '2026-08-24T10:04:00.000Z' }),
      at('2026-08-24T10:05:00.000Z'),
    )).toEqual({ run: false, because: 'TOO_SOON' });
  });

  it('lets the floor pass and then runs', () => {
    const justAfter = new Date(Date.parse('2026-08-24T10:00:00.000Z') + (MIN_BACKUP_GAP_MINUTES + 1) * 60_000);
    expect(shouldAutoBackup(
      state({ lastBackupAt: '2026-08-24T10:00:00.000Z', projectUpdatedAt: justAfter.toISOString() }),
      justAfter,
    )).toEqual({ run: true });
  });

  it('checks the floor before it checks for changes', () => {
    // Otherwise a project saved every few seconds would pass the change test
    // and write every time, and the floor would never be reached.
    const decision = shouldAutoBackup(
      state({ lastBackupAt: '2026-08-24T10:00:00.000Z', projectUpdatedAt: '2026-08-24T10:09:00.000Z' }),
      at('2026-08-24T10:10:00.000Z'),
    );
    expect(decision).toEqual({ run: false, because: 'TOO_SOON' });
  });

  it('treats an unreadable timestamp as never copied rather than as fresh', () => {
    // Wrong in the safe direction: a spurious copy costs a few seconds, a
    // skipped one costs the manuscript.
    expect(shouldAutoBackup(state({ lastBackupAt: 'no es una fecha' }))).toEqual({ run: true });
  });
});

describe('the file it writes', () => {
  it('uses one stable name per project, so copies replace rather than pile up', () => {
    expect(backupFileName('El mundo de los caídos', 'scriptoria')).toBe('el-mundo-de-los-caidos.scriptoria');
    expect(backupFileName('El mundo de los caídos', 'md')).toBe('el-mundo-de-los-caidos.md');
  });

  it('survives a title made only of punctuation', () => {
    expect(backupFileName('¿¡…!?', 'md')).toBe('obra.md');
    expect(backupFileName('', 'scriptoria')).toBe('obra.scriptoria');
  });

  it('keeps the name short enough for any filesystem', () => {
    expect(backupFileName('a'.repeat(400), 'md').length).toBeLessThanOrEqual(52);
  });
});

describe('what the writer is told', () => {
  it('says nothing celebratory', () => {
    // A backup worth celebrating is a backup the author had to think about.
    const summary = backupSummary('2026-08-24T10:00:00.000Z', at('2026-08-24T10:00:30.000Z'));
    expect(summary).toBe('Copia local al día.');
    expect(summary).not.toMatch(/[!¡]/u);
  });

  it('is honest before the first copy', () => {
    expect(backupSummary(null)).toBe('Todavía sin copia local.');
  });

  it('scales the wording with the wait', () => {
    const base = Date.parse('2026-08-24T10:00:00.000Z');
    const after = (minutes: number) => backupSummary('2026-08-24T10:00:00.000Z', new Date(base + minutes * 60_000));
    expect(after(35)).toBe('Copia local de hace 35 minutos.');
    expect(after(60)).toBe('Copia local de hace 1 hora.');
    expect(after(60 * 5)).toBe('Copia local de hace 5 horas.');
    expect(after(60 * 24)).toBe('Copia local de hace 1 día.');
    expect(after(60 * 24 * 3)).toBe('Copia local de hace 3 días.');
  });
});
