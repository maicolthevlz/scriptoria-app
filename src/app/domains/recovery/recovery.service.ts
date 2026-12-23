import { Injectable, inject } from '@angular/core';

import { ProjectRepository } from '../../core/services';
import { OfflineRecord } from '../offline/offline.models';
import { OfflineStoreService } from '../offline/offline-store.service';
import { OfflineSyncService } from '../offline/offline-sync.service';
import { ScriptoriaArchiveService } from '../archive/scriptoria-archive.service';
import {
  ProtectionSignal,
  ProtectionSignalKind,
  ProtectionSnapshot,
  SIGNAL_SEVERITY,
  backupReminderDue,
  daysSinceArchive,
  sortProtectionSignals,
  summarizeProtection,
} from './recovery.models';

/**
 * Assembles the honest protection picture for one project.
 *
 * This service invents nothing. Every signal is read from a mechanism that
 * already exists — the offline queue, the sync state machine, the archive
 * bookkeeping written by C3 — and the headline is the *worst* of them.
 *
 * The reason it lives here rather than inside the Recovery Center page is
 * that Project Health (C9) consumes the same snapshot for its RECOVERY
 * category: two surfaces reading two different definitions of "protected"
 * would eventually disagree in front of the author.
 */
@Injectable({ providedIn: 'root' })
export class RecoveryService {
  private readonly store = inject(OfflineStoreService);
  private readonly sync = inject(OfflineSyncService);
  private readonly archive = inject(ScriptoriaArchiveService);
  private readonly projects = inject(ProjectRepository);

  readonly online = this.sync.online;
  readonly syncing = this.sync.syncing;
  localCopies(projectId:string):Promise<OfflineRecord[]>{return this.store.list(projectId);}

  async snapshot(projectId: string): Promise<ProtectionSnapshot> {
    const [records, backup] = await Promise.all([
      this.safeRecords(projectId),
      this.archive.backupStatus(projectId),
    ]);

    const project = await this.safeProject(projectId);
    const signals: ProtectionSignal[] = [];
    const now = new Date().toISOString();

    const conflicts = records.filter(record => record.syncState === 'CONFLICT');
    const pending = records.filter(record => record.syncState === 'PENDING');
    // A record returned to LOCAL carrying an error is a *failed* sync, not an
    // untouched draft — the distinction is the difference between "not sent
    // yet" and "we tried and could not".
    const failed = records.filter(record => record.syncState === 'LOCAL' && record.lastError);
    const localOnly = records.filter(record => record.syncState === 'LOCAL' && !record.lastError);
    const ahead = records.filter(isLocalAhead);
    const synced = records.filter(record => record.syncState === 'SYNCED');

    if (conflicts.length) {
      signals.push(signal('CONFLICT', conflicts.length, projectId, now,
        `${conflicts.length} ${plural(conflicts.length, 'borrador', 'borradores')} en conflicto con la nube.`));
    }

    if (failed.length) {
      signals.push(signal('SYNC_FAILED', failed.length, projectId, now,
        `${failed.length} ${plural(failed.length, 'cambio no llegó', 'cambios no llegaron')} al servidor.`));
    }

    if (pending.length) {
      signals.push(signal('PENDING_SYNC', pending.length, projectId, now,
        `${pending.length} ${plural(pending.length, 'cambio está', 'cambios están')} esperando a sincronizarse.`));
    }

    if (ahead.length) {
      signals.push(signal('LOCAL_AHEAD', ahead.length, projectId, now,
        `${ahead.length} ${plural(ahead.length, 'borrador es', 'borradores son')} más recientes que la copia en la nube.`));
    }

    if (localOnly.length) {
      signals.push(signal('LOCAL_AHEAD', localOnly.length, projectId, now,
        `${localOnly.length} ${plural(localOnly.length, 'borrador vive', 'borradores viven')} sólo en este dispositivo.`));
    }

    const staleBackup = backupReminderDue({
      cadence: backup.cadence,
      lastArchiveAt: backup.lastArchiveAt,
      hasContent: Boolean(project && (project.progress > 0 || records.length > 0)),
    });

    if (staleBackup) {
      const days = daysSinceArchive(backup.lastArchiveAt);
      signals.push(signal('STALE_BACKUP', 1, projectId, now,
        days === null
          ? 'Todavía no has descargado un respaldo de texto.'
          : `El último respaldo .scriptoria fue hace ${days} días.`));
    }

    // Informational signals only appear when nothing else is competing for
    // attention: "todo sincronizado" next to a conflict would be noise.
    if (!signals.length) {
      if (synced.length) {
        signals.push(signal('SYNCED', synced.length, projectId, now,
          'Todo tu trabajo local está sincronizado.'));
      } else {
        signals.push(signal('SYNCED', 0, projectId, now,
          'No hay trabajo pendiente en este dispositivo.'));
      }

      if (backup.lastArchiveAt) {
        const days = daysSinceArchive(backup.lastArchiveAt) ?? 0;
        signals.push(signal('VERSION_AVAILABLE', 1, projectId, now,
          days === 0
            ? 'Tienes un respaldo .scriptoria de hoy.'
            : `Tienes un respaldo .scriptoria de hace ${days} días.`));
      }
    }

    const ordered = sortProtectionSignals(signals);

    return {
      state: summarizeProtection(ordered),
      signals: ordered,
      lastSyncedAt: latestSyncedAt(synced),
      lastArchiveAt: backup.lastArchiveAt,
      generatedAt: now,
    };
  }

  /** Retries everything queued for the project and returns the fresh picture. */
  async retrySync(projectId: string): Promise<ProtectionSnapshot> {
    await this.store.enqueueAllLocal(projectId);
    await this.sync.syncProject(projectId);
    return this.snapshot(projectId);
  }

  /** The conflicted records, for the review screen. */
  async conflicts(projectId: string): Promise<OfflineRecord[]> {
    const records = await this.safeRecords(projectId);
    return records.filter(record => record.syncState === 'CONFLICT');
  }

  /**
   * Resolves a conflict by forcing the local copy over the server's.
   *
   * Deliberately explicit: this is the only path that can overwrite server
   * content, and it only ever runs from an author's direct choice in front
   * of both versions.
   */
  async keepLocal(projectId: string, record: OfflineRecord): Promise<void> {
    await this.store.enqueue(record, true);
    await this.sync.syncProject(projectId);
  }

  /** Discards the local copy and keeps whatever the server holds. */
  async keepRemote(record: OfflineRecord): Promise<void> {
    await this.store.remove(record.localId);
  }

  private async safeRecords(projectId: string): Promise<OfflineRecord[]> {
    try {
      return await this.store.list(projectId);
    } catch {
      // An unreadable local store is itself worth knowing about, but it must
      // not blank the whole panel; the remaining signals are still true.
      throw new Error('No se pudo leer la copia local. No borres los datos del dispositivo; recupera/exporta antes de continuar.');
    }
  }

  private async safeProject(projectId: string) {
    try {
      const { project } = await this.projects.get(projectId);
      return project;
    } catch {
      return null;
    }
  }
}

function signal(
  kind: ProtectionSignalKind,
  count: number,
  projectId: string,
  detectedAt: string,
  summary: string,
): ProtectionSignal {
  return { kind, severity: SIGNAL_SEVERITY[kind], summary, count, projectId, detectedAt };
}

/** A synced record whose local edit is newer than the server copy it knows. */
function isLocalAhead(record: OfflineRecord): boolean {
  if (record.syncState !== 'SYNCED' || !record.serverUpdatedAt) return false;
  const local = Date.parse(record.updatedAt);
  const server = Date.parse(record.serverUpdatedAt);
  return Number.isFinite(local) && Number.isFinite(server) && local > server;
}

function latestSyncedAt(records: readonly OfflineRecord[]): string | null {
  let latest: string | null = null;
  for (const record of records) {
    if (!record.serverUpdatedAt) continue;
    if (!latest || record.serverUpdatedAt > latest) latest = record.serverUpdatedAt;
  }
  return latest;
}

function plural(count: number, singular: string, many: string): string {
  return count === 1 ? singular : many;
}
