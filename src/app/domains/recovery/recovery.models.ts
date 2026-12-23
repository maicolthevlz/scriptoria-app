import {uiText} from '../../shared/i18n/ui-locale';
/**
 * RECOVERY ENGINE — shared contracts
 *
 * Unifies the four protection mechanisms Scriptoria already has (autosave,
 * offline queue + sync, document versions, project export) behind one honest
 * status the Recovery Center can render.
 *
 * The governing rule is §4.2: never claim safety that is not real. A pending
 * queue item, a failed sync or a stale backup must downgrade the headline
 * state. "Todo protegido" while a chapter sits unsynced is the single worst
 * lie this product could tell.
 */

export type ProtectionSignalKind =
  /** A local draft is newer than what the server holds. */
  | 'LOCAL_AHEAD'
  /** The offline queue holds items that have not reached the server. */
  | 'PENDING_SYNC'
  /** A sync attempt failed and was returned to local state. */
  | 'SYNC_FAILED'
  /** Server and local versions diverged; the author must choose. */
  | 'CONFLICT'
  /** A save started and never confirmed (tab closed, process killed). */
  | 'INTERRUPTED_SAVE'
  /** No textual backup for longer than the author's chosen cadence. */
  | 'STALE_BACKUP'
  /** A recoverable version snapshot exists — informational, not a problem. */
  | 'VERSION_AVAILABLE'
  /** Everything reconciled. Informational. */
  | 'SYNCED';

export type ProtectionSeverity = 'OK' | 'ATTENTION' | 'AT_RISK';

export interface ProtectionSignal {
  readonly kind: ProtectionSignalKind;
  readonly severity: ProtectionSeverity;
  /** Sentence shown in the Recovery Center row. */
  readonly summary: string;
  /** How many records this signal covers. Zero for purely informational. */
  readonly count: number;
  readonly projectId: string | null;
  readonly detectedAt: string;
}

export type RecoveryActionKind =
  | 'RETRY_SYNC'
  | 'REVIEW_CONFLICT'
  | 'RESTORE_VERSION'
  | 'COMPARE_LOCAL'
  | 'DOWNLOAD_ARCHIVE';

export interface RecoveryAction {
  readonly kind: RecoveryActionKind;
  readonly label: string;
  /** Signal kinds this action resolves. Empty means "always offered". */
  readonly resolves: readonly ProtectionSignalKind[];
}

export interface ProtectionSnapshot {
  readonly state: ProtectionSeverity;
  readonly signals: readonly ProtectionSignal[];
  readonly lastSyncedAt: string | null;
  readonly lastArchiveAt: string | null;
  readonly generatedAt: string;
}

/* ══════════════════════════════════════════════════════════════════
   Headline state
   ══════════════════════════════════════════════════════════════════ */

const SEVERITY_RANK: Readonly<Record<ProtectionSeverity, number>> = {
  OK: 0,
  ATTENTION: 1,
  AT_RISK: 2,
};

/**
 * The headline is the *worst* signal present, never an average.
 *
 * Averaging is how dashboards end up reporting "mostly fine" while one
 * chapter is stranded. One conflict is enough to make the whole project
 * "at risk" as far as the author is concerned, and the panel should say so.
 */
export function summarizeProtection(signals: readonly ProtectionSignal[]): ProtectionSeverity {
  return signals.reduce<ProtectionSeverity>(
    (worst, signal) => (SEVERITY_RANK[signal.severity] > SEVERITY_RANK[worst] ? signal.severity : worst),
    'OK',
  );
}

export function sortProtectionSignals(
  signals: readonly ProtectionSignal[],
): ProtectionSignal[] {
  return [...signals].sort((first, second) => {
    const bySeverity = SEVERITY_RANK[second.severity] - SEVERITY_RANK[first.severity];
    return bySeverity !== 0 ? bySeverity : second.count - first.count;
  });
}

/** Severity each signal kind carries. Kept in one place so no surface guesses. */
export const SIGNAL_SEVERITY: Readonly<Record<ProtectionSignalKind, ProtectionSeverity>> = {
  CONFLICT: 'AT_RISK',
  SYNC_FAILED: 'AT_RISK',
  INTERRUPTED_SAVE: 'AT_RISK',
  PENDING_SYNC: 'ATTENTION',
  LOCAL_AHEAD: 'ATTENTION',
  STALE_BACKUP: 'ATTENTION',
  VERSION_AVAILABLE: 'OK',
  SYNCED: 'OK',
};

export const RECOVERY_ACTIONS: readonly RecoveryAction[] = [
  { kind: 'RETRY_SYNC', get label(){return uiText("Reintentar sincronización");}, resolves: ['PENDING_SYNC', 'SYNC_FAILED'] },
  { kind: 'REVIEW_CONFLICT', get label(){return uiText("Revisar conflicto");}, resolves: ['CONFLICT'] },
  { kind: 'COMPARE_LOCAL', get label(){return uiText("Comparar con la nube");}, resolves: ['LOCAL_AHEAD', 'INTERRUPTED_SAVE'] },
  { kind: 'RESTORE_VERSION', get label(){return uiText("Restaurar versión");}, resolves: ['VERSION_AVAILABLE'] },
  { kind: 'DOWNLOAD_ARCHIVE', get label(){return uiText("Descargar .scriptoria");}, resolves: [] },
];

export function actionsForSignals(
  signals: readonly ProtectionSignal[],
): readonly RecoveryAction[] {
  const present = new Set(signals.map(signal => signal.kind));
  return RECOVERY_ACTIONS.filter(
    action => !action.resolves.length || action.resolves.some(kind => present.has(kind)),
  );
}

/* ══════════════════════════════════════════════════════════════════
   Backup reminders
   ══════════════════════════════════════════════════════════════════ */

export type BackupCadence = 'FORTNIGHTLY' | 'MONTHLY' | 'QUARTERLY' | 'NEVER';

export const DEFAULT_BACKUP_CADENCE: BackupCadence = 'MONTHLY';

const CADENCE_DAYS: Readonly<Record<BackupCadence, number>> = {
  FORTNIGHTLY: 15,
  MONTHLY: 30,
  QUARTERLY: 90,
  NEVER: Number.POSITIVE_INFINITY,
};

export const BACKUP_CADENCE_OPTIONS: readonly { value: BackupCadence; label: string }[] = [
  { value: 'FORTNIGHTLY', get label(){return uiText("Cada 15 días");} },
  { value: 'MONTHLY', get label(){return uiText("Cada mes");} },
  { value: 'QUARTERLY', get label(){return uiText("Cada 3 meses");} },
  { value: 'NEVER', get label(){return uiText("Nunca");} },
];

/**
 * Whether a backup nudge is due.
 *
 * A project that has never been archived is only "due" once the author has
 * actually written something worth losing — the caller passes `hasContent`.
 * Nagging on an empty project is how a reminder becomes noise the author
 * learns to dismiss reflexively.
 */
export function backupReminderDue(input: {
  readonly cadence: BackupCadence;
  readonly lastArchiveAt: string | null;
  readonly hasContent: boolean;
  readonly now?: Date;
}): boolean {
  if (input.cadence === 'NEVER' || !input.hasContent) return false;

  const now = input.now ?? new Date();
  if (!input.lastArchiveAt) return true;

  const last = Date.parse(input.lastArchiveAt);
  if (!Number.isFinite(last)) return true;

  const daysSince = (now.getTime() - last) / 86_400_000;
  return daysSince >= CADENCE_DAYS[input.cadence];
}

export function daysSinceArchive(lastArchiveAt: string | null, now: Date = new Date()): number | null {
  if (!lastArchiveAt) return null;
  const last = Date.parse(lastArchiveAt);
  if (!Number.isFinite(last)) return null;
  return Math.max(0, Math.floor((now.getTime() - last) / 86_400_000));
}

export function normalizeBackupCadence(value: unknown): BackupCadence {
  return typeof value === 'string' && value in CADENCE_DAYS
    ? (value as BackupCadence)
    : DEFAULT_BACKUP_CADENCE;
}
