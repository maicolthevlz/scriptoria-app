import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';

import { humanError, ProjectRepository } from '../../core/services';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import {
  PageHeaderComponent,
  SectionHeaderComponent,
  StatusBadgeComponent,
} from '../../shared/design-system/primitives';
import { ImportReport, ScriptoriaArchiveService } from '../archive/scriptoria-archive.service';
import { SCRIPTORIA_ARCHIVE_ACCEPT, TEXT_ARCHIVE_COVERAGE_NOTE } from '../archive/scriptoria-archive.models';
import { ParsedArchive } from '../archive/scriptoria-archive.parser';
import {
  BACKUP_CADENCE_OPTIONS,
  BackupCadence,
  backupReminderDue,
  daysSinceArchive,
} from '../recovery/recovery.models';
import { ProjectExportService } from './project-export.service';
import { ProjectRecoveryComponent } from '../archive/project-recovery.component';

type ExportFormat = 'SCRIPTORIA' | 'JSON' | 'MARKDOWN' | 'PDF';

@Component({
  selector: 'app-project-export',
  standalone: true,
  imports: [
    ProjectRecoveryComponent,
    RouterLink,
    IonContent,
    IonSpinner,
    ScriptoriaIconComponent,
    PageHeaderComponent,
    SectionHeaderComponent,
    StatusBadgeComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page is-narrow export-page">
        <app-page-header
          [heading]="tr('Protección de tu obra')"
          [eyebrow]="tr('Respaldo y portabilidad')"
          icon="shield"
          [subheading]="tr('Descarga una copia privada de {p0}. Nada se publica ni se comparte.', {p0: ((projectTitle() || 'tu proyecto'))})"
        >
          <a class="scr-button is-ghost" [routerLink]="['/projects', projectId]">
            <app-icon name="arrow-left" size="15" />
            
            {{ tr('Proyecto') }}
          </a>
        </app-page-header>

        <!-- ── Backup status ─────────────────────────────────────── -->
        <section class="scr-panel backup-status" [class.is-due]="reminderDue()">
          <div class="status-copy">
            <span class="status-icon">
              <app-icon [name]="reminderDue() ? 'alert-circle' : 'shield'" size="20" />
            </span>

            <div>
              <strong>{{ tr('Último respaldo de texto') }}</strong>
              <p>{{ lastArchiveLabel() }}</p>
            </div>
          </div>

          <app-status-badge
            [label]="reminderDue() ? tr('Conviene respaldar') : tr('Al día')"
            [tone]="reminderDue() ? 'warning' : 'success'"
          />
        </section>

        <label class="cadence-field">
          <span>{{ tr('Recordarme crear un respaldo') }}</span>
          <select [value]="cadence()" (change)="changeCadence($event)">
            @for (option of cadenceOptions; track option.value) {
              <option [value]="option.value">{{ option.label }}</option>
            }
          </select>
        </label>

        @if (error()) {
          <p class="error" role="alert">{{ tr(error()) }}</p>
        }
        @if (success()) {
          <p class="success" role="status">{{ success() }}</p>
        }

        <!-- ── The archive format ────────────────────────────────── -->
        <app-project-recovery [projectId]="projectId" />
        <section class="archive-card">
          <div class="archive-head">
            <span class="archive-mark">{{ tr('.scriptoria') }}</span>
            <div>
              <h2>{{ tr('Archivo de texto Scriptoria') }}</h2>
              <p>
                
                {{ tr('El formato portable de tu obra. Conserva lo irremplazable — manuscrito, fichas, mundo, cronología, tramas y notas — en un formato estable que sobrevive a los cambios de la aplicación.') }}
              </p>
            </div>
          </div>

          <ul class="archive-facts">
            <li><app-icon name="check" size="14" />  {{ tr('Sólo texto: ninguna imagen, audio ni archivo binario.') }}</li>
            <li><app-icon name="check" size="14" />  {{ tr('Sin credenciales, roles ni datos de suscripción.') }}</li>
            <li><app-icon name="check" size="14" />  {{ tr('Versionado y migrable: los respaldos antiguos se seguirán abriendo.') }}</li>
            <li><app-icon name="alert-circle" size="14" /> {{ coverageNote }}</li>
          </ul>

          <div class="archive-actions">
            <button
              type="button"
              class="scr-button is-primary"
              [disabled]="busy()"
              (click)="download('SCRIPTORIA')"
            >
              <app-icon name="download" size="16" />
              {{ busy() === 'SCRIPTORIA' ? tr('Preparando…') : tr('Descargar .scriptoria') }}
            </button>

            <button type="button" class="scr-button is-secondary" (click)="picker.click()">
              <app-icon name="upload" size="16" />
              
              {{ tr('Importar un respaldo') }}
            </button>

            <input
              [attr.aria-label]="tr('Importar respaldo')"
              #picker
              type="file"
              [attr.accept]="archiveAccept"
              class="scr-visually-hidden"
              (change)="choose($event)"
            />
          </div>
        </section>

        <!-- ── Import preview ────────────────────────────────────── -->
        @if (preview(); as parsed) {
          <section class="scr-panel import-preview">
            <app-section-header [label]="tr('Vista previa del respaldo')" icon="scroll" />

            <p class="preview-title">{{ parsed.project.identity.title }}</p>

            <div class="preview-counts">
              <span>{{ tr('{p0} documentos', {p0: (parsed.project.manuscript.length)}) }}</span>
              <span>{{ tr('{p0} fichas', {p0: (parsed.project.encyclopedia.length)}) }}</span>
              <span>{{ tr('{p0} relaciones', {p0: (parsed.project.relationships.length)}) }}</span>
              <span>{{ tr('{p0} eventos', {p0: (parsed.project.timeline.length)}) }}</span>
              <span>{{ tr('{p0} tramas', {p0: (parsed.project.plot.length)}) }}</span>
              <span>{{ tr('{p0} notas', {p0: (parsed.project.notes.length)}) }}</span>
            </div>

            @if (droppedTotal() > 0) {
              <p class="preview-warning">
                <app-icon name="alert-triangle" size="14" />
                {{ tr('{p0} registros del archivo no se pudieron leer y se omitirán.', {p0: (droppedTotal())}) }}</p>
            }

            <p class="preview-note">
              
              {{ tr('Se creará un') }} <strong>{{ tr('proyecto nuevo') }}</strong>  {{ tr('a tu nombre. Nada de lo que ya tienes se modifica.') }}
            </p>

            <div class="archive-actions">
              <button
                type="button"
                class="scr-button is-primary"
                [disabled]="importing()"
                (click)="runImport()"
              >
                {{ importing() ? importLabel() : tr('Importar como proyecto nuevo') }}
              </button>
              <button
                type="button"
                class="scr-button is-ghost"
                [disabled]="importing()"
                (click)="clearPreview()"
              >
                
                {{ tr('Cancelar') }}
              </button>
            </div>
          </section>
        }

        @if (importResult(); as result) {
          <section class="scr-panel import-partial" role="alert">
            <app-section-header [label]="tr('Restauración incompleta')" icon="alert-triangle" />

            <p>
              
              {{ tr('El proyecto se creó, pero algunas partes del respaldo no se pudieron restaurar. Revísalo antes de darlo por recuperado.') }}
            </p>

            <ul class="partial-sections">
              @for (row of sectionRows(); track row.stage) {
                <li [class.is-short]="row.restored < row.attempted">
                  {{ tr('{p0}: {p1} de {p2}', {p0: (row.label), p1: (row.restored), p2: (row.attempted)}) }}</li>
              }
            </ul>

            @if (result.failures.length) {
              <p class="partial-count">
                {{ tr('{p0} registros con error. Primero: {p1}', {p0: (result.failures.length), p1: (result.failures[0].reason)}) }}</p>
            }

            <div class="archive-actions">
              <a class="scr-button is-primary" [routerLink]="['/projects', result.projectId]">
                
                {{ tr('Abrir el proyecto igualmente') }}
              </a>
              <button type="button" class="scr-button is-ghost" (click)="importResult.set(null)">
                
                {{ tr('Cerrar') }}
              </button>
            </div>
          </section>
        }

        <!-- ── Secondary formats ─────────────────────────────────── -->
        <app-section-header [label]="tr('Otros formatos')" icon="download" />

        <section class="format-list">
          @for (format of secondaryFormats; track format.id) {
            <article>
              <span class="format-icon">{{ format.badge }}</span>
              <div>
                <h3>{{ format.title }}</h3>
                <p>{{ format.description }}</p>
              </div>
              <button
                type="button"
                class="scr-button is-secondary"
                [disabled]="busy()"
                (click)="download(format.id)"
              >
                {{ busy() === format.id ? tr('Preparando…') : tr('Descargar') }}
              </button>
            </article>
          }
        </section>

        @if (busy()) {
          <div class="busy-row"><ion-spinner [attr.aria-label]="tr('Preparando descarga')" /></div>
        }
      </div>
    </ion-content>
  `,
  styles: [`
    .export-page { display: grid; align-content: start; gap: var(--scr-space-4); }

    .backup-status {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--scr-space-4);
      padding: var(--scr-space-4);
    }

    .backup-status.is-due { border-color: var(--scr-warning-soft); }

    .status-copy { display: flex; align-items: center; gap: var(--scr-space-3); min-width: 0; }

    .status-icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: var(--scr-radius-sm);
      background: var(--scr-violet-soft);
      color: var(--scr-accent-contrast);
    }

    .is-due .status-icon { background: var(--scr-warning-soft); color: var(--scr-warning); }

    .status-copy strong { display: block; font-size: var(--scr-type-small); }
    .status-copy p { color: var(--scr-text-secondary); font-size: var(--scr-type-micro); }

    .cadence-field {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--scr-space-4);
      font-size: var(--scr-type-small);
    }

    .cadence-field select { width: auto; min-width: 190px; }

    .archive-card {
      display: grid;
      gap: var(--scr-space-4);
      padding: var(--scr-space-5);
      border: 1px solid var(--scr-violet-strong);
      border-radius: var(--scr-radius-lg);
      background:
        radial-gradient(90% 120% at 100% 0%, var(--scr-violet-soft), transparent 60%),
        var(--scr-panel-bg);
    }

    .archive-head { display: flex; gap: var(--scr-space-4); }

    .archive-mark {
      display: grid;
      flex: none;
      place-items: center;
      width: 92px;
      height: 60px;
      border: 1px solid var(--scr-violet-strong);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
      color: var(--scr-accent-contrast);
      font-family: var(--scr-font-mono);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
    }

    .archive-head h2 {
      font-family: var(--scr-font-display);
      font-size: 1.15rem;
      font-weight: var(--scr-weight-semibold);
    }

    .archive-head p {
      margin-top: 4px;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
      line-height: var(--scr-leading-normal);
    }

    .archive-facts { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }

    .archive-facts li {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .archive-facts app-icon { color: var(--scr-success); }

    .archive-actions { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); }

    .import-preview { display: grid; gap: var(--scr-space-3); padding: var(--scr-space-4); }

    .preview-title {
      font-family: var(--scr-font-display);
      font-size: 1.1rem;
      font-weight: var(--scr-weight-semibold);
    }

    .preview-counts { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); }

    .preview-counts span {
      padding: 4px 10px;
      border-radius: var(--scr-radius-pill);
      background: var(--scr-panel-inset);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .preview-warning {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--scr-warning);
      font-size: var(--scr-type-micro);
    }

    .preview-note { color: var(--scr-text-secondary); font-size: var(--scr-type-micro); }
    .preview-note strong { color: var(--scr-text-primary); }

    .format-list { display: grid; gap: var(--scr-space-2); }

    .format-list article {
      display: grid;
      grid-template-columns: 52px minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--scr-space-3);
      padding: var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
    }

    .format-icon {
      display: grid;
      place-items: center;
      width: 52px;
      height: 44px;
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-inset);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
    }

    .import-partial { display: grid; gap: var(--scr-space-3); padding: var(--scr-space-4); border-color: var(--scr-warning-soft); }
    .import-partial p { color: var(--scr-text-secondary); font-size: var(--scr-type-small); }
    .partial-sections { display: grid; gap: 2px; margin: 0; padding-left: 18px; font-size: var(--scr-type-micro); color: var(--scr-text-secondary); }
    .partial-sections li.is-short { color: var(--scr-warning); font-weight: var(--scr-weight-semibold); }
    .partial-count { color: var(--scr-warning); font-size: var(--scr-type-micro); }

    .format-list h3 { font-size: var(--scr-type-small); font-weight: var(--scr-weight-semibold); }
    .format-list p { margin-top: 2px; color: var(--scr-text-secondary); font-size: var(--scr-type-micro); }

    .busy-row { display: grid; place-items: center; min-height: 60px; }

    .success {
      padding: 10px 13px;
      border-radius: var(--scr-radius-md);
      background: var(--scr-success-soft);
      color: var(--scr-success);
      font-size: var(--scr-type-small);
    }

    @media (max-width: 620px) {
      .archive-head { flex-direction: column; }
      .backup-status { flex-direction: column; align-items: flex-start; }
      .cadence-field { flex-direction: column; align-items: stretch; gap: 6px; }
      .cadence-field select { width: 100%; }
      .format-list article { grid-template-columns: 44px 1fr; }
      .format-list article button { grid-column: 1 / -1; width: 100%; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectExportPage implements OnInit {
  readonly tr = uiText;

  private readonly projects = inject(ProjectRepository);
  private readonly exporter = inject(ProjectExportService);
  private readonly archive = inject(ScriptoriaArchiveService);
  private readonly router = inject(Router);

  readonly projectId: string;
  readonly projectTitle = signal('');
  readonly busy = signal<ExportFormat | null>(null);
  readonly error = signal('');
  readonly success = signal('');

  readonly cadence = signal<BackupCadence>('MONTHLY');
  readonly lastArchiveAt = signal<string | null>(null);
  readonly hasContent = signal(false);

  readonly preview = signal<ParsedArchive | null>(null);
  readonly importing = signal(false);
  readonly importStage = signal('');
  /** Set only when an import finished with something missing. */
  readonly importResult = signal<ImportReport | null>(null);

  readonly cadenceOptions = BACKUP_CADENCE_OPTIONS;

  readonly secondaryFormats: readonly {
    id: ExportFormat; badge: string; title: string; description: string;
  }[] = [
    {
      id: 'JSON', badge: 'JSON', get title(){return uiText("Respaldo técnico completo");},
      get description(){return uiText("Estructura, esquema dinámico y metadatos. Útil para soporte y restauración técnica.");},
    },
    {
      id: 'MARKDOWN', badge: 'MD', get title(){return uiText("Markdown legible");},
      get description(){return uiText("El manuscrito y el contenido narrativo en texto plano formateado.");},
    },
    {
      id: 'PDF', badge: 'PDF', get title(){return uiText("PDF paginado");},
      get description(){return uiText("Para leer, revisar o imprimir. No es un respaldo integral.");},
    },
  ];

  readonly reminderDue = computed(() =>
    backupReminderDue({
      cadence: this.cadence(),
      lastArchiveAt: this.lastArchiveAt(),
      hasContent: this.hasContent(),
    }),
  );

  readonly lastArchiveLabel = computed(() => {
    const days = daysSinceArchive(this.lastArchiveAt());
    if (days === null) return uiText('Todavía no has creado un respaldo de texto.');
    if (days === 0) return uiText('Hoy.');
    if (days === 1) return uiText('Ayer.');
    return uiText('Hace {p0} días.', {p0: days});
  });

  /** Lo que ofrece el diálogo del sistema. Acepta también los respaldos viejos. */
  readonly archiveAccept = SCRIPTORIA_ARCHIVE_ACCEPT;
  get coverageNote(): string { return uiText(TEXT_ARCHIVE_COVERAGE_NOTE); }

  readonly droppedTotal = computed(() => {
    const dropped = this.preview()?.dropped;
    if (!dropped) return 0;
    return Object.values(dropped).reduce((total, value) => total + value, 0);
  });

  readonly importLabel = computed(() => this.importStage() || 'Importando…');

  /** Per-section restore counts, for the partial-import panel. */
  readonly sectionRows = computed(() => {
    const sections = this.importResult()?.sections ?? {};
    return Object.entries(sections)
      .filter(([, count]) => count.attempted > 0)
      .map(([stage, count]) => ({
        stage,
        label: IMPORT_STAGE_LABELS[stage] ?? stage,
        attempted: count.attempted,
        restored: count.restored,
      }));
  });

  constructor(route: ActivatedRoute) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
  }

  async ngOnInit(): Promise<void> {
    try {
      const { project } = await this.projects.get(this.projectId);
      this.projectTitle.set(project.title);
      this.hasContent.set(project.progress > 0 || Boolean(project.description));

      const status = await this.archive.backupStatus(this.projectId);
      this.cadence.set(status.cadence);
      this.lastArchiveAt.set(status.lastArchiveAt);
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  async download(format: ExportFormat): Promise<void> {
    if (this.busy()) return;
    this.busy.set(format);
    this.error.set('');
    this.success.set('');

    try {
      if (format === 'SCRIPTORIA') {
        await this.archive.download(this.projectId);
        this.lastArchiveAt.set(new Date().toISOString());
        this.success.set('Respaldo .scriptoria creado. Guárdalo donde tú decidas.');
      } else if (format === 'JSON') {
        await this.exporter.downloadJson(this.projectId);
        this.success.set('Exportación JSON creada correctamente.');
      } else if (format === 'MARKDOWN') {
        await this.exporter.downloadMarkdown(this.projectId);
        this.success.set('Exportación Markdown creada correctamente.');
      } else {
        await this.exporter.downloadPdf(this.projectId);
        this.success.set('Exportación PDF creada correctamente.');
      }
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busy.set(null);
    }
  }

  async changeCadence(event: Event): Promise<void> {
    const value = (event.target as HTMLSelectElement).value as BackupCadence;
    this.cadence.set(value);
    try {
      await this.archive.setCadence(this.projectId, value);
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  async choose(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset immediately so choosing the same file twice still fires a change.
    input.value = '';
    if (!file) return;

    this.error.set('');
    this.success.set('');
    this.preview.set(null);

    try {
      const result = await this.archive.preview(file);
      if (!result.result.ok) {
        this.error.set(result.result.message);
        return;
      }
      this.preview.set(result.parsed);
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  clearPreview(): void {
    this.preview.set(null);
  }

  async runImport(): Promise<void> {
    const parsed = this.preview();
    if (!parsed || this.importing()) return;

    this.importing.set(true);
    this.error.set('');

    try {
      const result = await this.archive.import(parsed.project, progress => {
        this.importStage.set(IMPORT_STAGE_LABELS[progress.stage] ?? 'Importando…');
      });
      this.preview.set(null);

      if (!result.complete) {
        // Navigating straight into a half-restored project would present it
        // as finished. The author decides whether to open it.
        this.importResult.set(result);
        return;
      }

      await this.router.navigate(['/projects', result.projectId]);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.importing.set(false);
      this.importStage.set('');
    }
  }
}

const IMPORT_STAGE_LABELS: Readonly<Record<string, string>> = {
  get project(){return uiText("Proyecto");},
  get manuscript(){return uiText("Manuscrito");},
  get encyclopedia(){return uiText("Fichas");},
  get relationships(){return uiText("Relaciones");},
  get timeline(){return uiText("Cronología");},
  get plot(){return uiText("Tramas");},
  get notes(){return uiText("Notas");},
  get done(){return uiText("Listo");},
};
