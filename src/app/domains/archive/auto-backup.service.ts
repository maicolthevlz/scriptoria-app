import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

import { ProjectRepository } from '../../core/services';
import { ProjectExportService } from '../export/project-export.service';
import { projectBundleToMarkdown } from '../export/project-export.models';
import { ScriptoriaArchiveService } from './scriptoria-archive.service';
import {
  AutoBackupState,
  backupFileName,
  backupSummary,
  shouldAutoBackup,
} from './auto-backup.models';

/** Guardado junto al resto de `projects.config`, como la cadencia. */
const AUTO_BACKUP_KEY = 'autoBackupAt';
const AUTO_BACKUP_ENABLED_KEY = 'autoBackupEnabled';

/**
 * La copia que el autor no tiene que pedir.
 *
 * Dos ficheros, y cada uno responde a un miedo distinto:
 *
 *   · `.scriptoria` — respaldo textual parcial y reimportable, sin imágenes.
 *   · `.md`         — legible por cualquier cosa. Si NO vuelves, tampoco.
 *
 * El markdown es el que de verdad cierra la promesa: un JSON propietario en tu
 * teléfono solo sirve si Scriptoria sigue existiendo, y esa es justo la duda
 * que esto viene a responder.
 *
 * Van a Documentos. Su supervivencia a desinstalación depende del sistema y
 * los permisos; una copia externa sigue siendo necesaria. Una carpeta
 * elegida a mano sería más «suya», pero pone un selector de carpetas entre el
 * autor y su primera frase.
 */
@Injectable({ providedIn: 'root' })
export class AutoBackupService {
  private readonly projects = inject(ProjectRepository);
  private readonly archive = inject(ScriptoriaArchiveService);
  private readonly exporter = inject(ProjectExportService);

  /** Para que la interfaz pueda decirlo sin volver a preguntar. */
  readonly lastBackupAt = signal<string | null>(null);
  private running = false;

  /** En navegador no hay dónde escribir que sobreviva; ahí sigue el botón. */
  available(): boolean {
    return Capacitor.isNativePlatform();
  }

  summary(): string {
    return backupSummary(this.lastBackupAt());
  }

  async isEnabled(projectId: string): Promise<boolean> {
    const config = await this.projects.readConfig(projectId);
    // Por defecto encendida: quien no toca nada es exactamente quien más
    // necesita que su obra esté copiada.
    return config[AUTO_BACKUP_ENABLED_KEY] !== false;
  }

  async setEnabled(projectId: string, enabled: boolean): Promise<void> {
    await this.projects.mergeConfig(projectId, { [AUTO_BACKUP_ENABLED_KEY]: enabled });
  }

  /**
   * Se llama al terminar de escribir. Decide y, si toca, copia.
   *
   * Nunca lanza: un fallo de disco no puede interrumpir a quien escribe, y la
   * próxima sesión lo reintenta sola.
   */
  async maybeBackup(projectId: string, hasContent: boolean): Promise<void> {
    if (!this.available() || this.running) return;

    try {
      const config = await this.projects.readConfig(projectId);
      const project = await this.projects.get(projectId);
      const state: AutoBackupState = {
        enabled: config[AUTO_BACKUP_ENABLED_KEY] !== false,
        lastBackupAt: asText(config[AUTO_BACKUP_KEY]),
        projectUpdatedAt: asText((project as { updatedAt?: unknown }).updatedAt),
        hasContent,
      };
      this.lastBackupAt.set(state.lastBackupAt);

      const decision = shouldAutoBackup(state);
      if (!decision.run) return;

      this.running = true;
      await this.write(projectId);
    } catch {
      // Silencio a propósito. Ver un error de copia mientras escribes es peor
      // que no tener copia: rompe la sesión y no puedes hacer nada al respecto.
    } finally {
      this.running = false;
    }
  }

  /** Fuerza una copia. Aquí sí se propaga el fallo: el autor la pidió. */
  async backupNow(projectId: string): Promise<void> {
    if (!this.available()) throw new Error('La copia local solo existe en la app instalada.');
    await this.write(projectId);
  }

  private async write(projectId: string): Promise<void> {
    const archive = await this.archive.buildFor(projectId);
    const title = archive.project.identity.title;

    // Immutable revision path: an incomplete write must not replace yesterday's copy.
    const revision=archive.manifest.createdAt.replace(/[^0-9]/g,'')+'-'+crypto.randomUUID();
    const prefix=projectId.replace(/[^a-zA-Z0-9-]/g,'')+'/'+revision+'-';
    await this.save(prefix+backupFileName(title, 'scriptoria'), JSON.stringify(archive, null, 2));

    // El markdown se intenta aparte: si falla, la copia textual ya está
    // escrita y perderla por el formato legible sería el peor cambio posible.
    try {
      const bundle = await this.exporter.loadBundle(projectId);
      await this.save(prefix+backupFileName(title, 'md'), projectBundleToMarkdown(bundle));
    } catch { /* el .scriptoria ya está a salvo */ }

    const at = new Date().toISOString();
    await this.projects.mergeConfig(projectId, { [AUTO_BACKUP_KEY]: at });
    this.lastBackupAt.set(at);
  }

  private async save(name: string, data: string): Promise<void> {
    await Filesystem.writeFile({
      path: `Scriptoria/${name}`,
      data,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    const persisted=await Filesystem.readFile({path:`Scriptoria/${name}`,directory:Directory.Documents,encoding:Encoding.UTF8});
    if(persisted.data!==data)throw new Error('No se pudo verificar la copia escrita. La revisión anterior se conserva.');
  }
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}
