import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { humanError } from '../../core/services';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { CanonicalProject, SCRIPTORIA_ARCHIVE_ACCEPT, TEXT_ARCHIVE_COVERAGE_NOTE } from './scriptoria-archive.models';
import { ImportReport, ScriptoriaArchiveService } from './scriptoria-archive.service';

/**
 * Traer una obra desde un archivo `.scriptoria`.
 *
 * Vive suelto en vez de dentro de la pantalla de exportación porque hace falta
 * en dos sitios que no se parecen: al respaldar un proyecto que ya existe y,
 * sobre todo, **al crear uno nuevo**. Quien llega con un respaldo bajo el brazo
 * —porque cambió de teléfono, porque reinstaló, porque se lo pasó un amigo— no
 * tiene ningún proyecto todavía, así que buscarlo dentro de la exportación de
 * un proyecto era pedirle que entrara por una puerta que aún no existe.
 *
 * Primero enseña lo que hay dentro y sólo después escribe. Un respaldo es un
 * manuscrito entero: mostrar el recuento antes de tocar nada es la diferencia
 * entre importar y confiar.
 */
@Component({
  selector: 'app-archive-import',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <div class="archive-import">
      <button type="button" class="scr-button is-secondary" [disabled]="importing()" (click)="picker.click()">
        <app-icon name="upload" size="16" />
        {{ label }}
      </button>

      <input
        [attr.aria-label]="tr('Importar respaldo')"
        #picker
        type="file"
        [attr.accept]="accept"
        class="scr-visually-hidden"
        (change)="choose($event)"
      />

      @if (error(); as problema) {
        <p class="archive-error" role="alert">{{ problema }}</p>
      }

      @if (preview(); as parsed) {
        <section class="archive-preview">
          <p class="preview-title">{{ parsed.identity.title }}</p>

          <div class="preview-counts">
            <span>{{ tr('{p0} documentos', {p0: (parsed.manuscript.length)}) }}</span>
            <span>{{ tr('{p0} fichas', {p0: (parsed.encyclopedia.length)}) }}</span>
            <span>{{ tr('{p0} relaciones', {p0: (parsed.relationships.length)}) }}</span>
            <span>{{ tr('{p0} eventos', {p0: (parsed.timeline.length)}) }}</span>
            <span>{{ tr('{p0} tramas', {p0: (parsed.plot.length)}) }}</span>
            <span>{{ tr('{p0} notas', {p0: (parsed.notes.length)}) }}</span>
          </div>

          @if (dropped() > 0) {
            <p class="preview-warning">
              <app-icon name="alert-triangle" size="14" />
              {{ tr('{p0} registros del archivo no se pudieron leer y se omitirán.', {p0: (dropped())}) }}</p>
          }

          <p class="preview-note">
            {{ coverageNote }}
          </p>
          <p class="preview-note">
            
            {{ tr('Se creará un') }} <strong>{{ tr('proyecto nuevo') }}</strong>  {{ tr('a tu nombre. Nada de lo que ya tienes se modifica.') }}
          </p>

          <div class="preview-actions">
            <button type="button" class="scr-button is-primary" [disabled]="importing()" (click)="run()">
              {{ importing() ? stage() : tr('Importar como proyecto nuevo') }}
            </button>
            <button type="button" class="scr-button is-ghost" [disabled]="importing()" (click)="clear()">
              
              {{ tr('Cancelar') }}
            </button>
          </div>
        </section>
      }

      @if (partial(); as informe) {
        <p class="archive-partial">
          {{ tr('El respaldo se importó a medias: {p0} elementos no entraron. El proyecto existe y puedes abrirlo para revisarlo.', {p0: (informe.failures.length)}) }}</p>
      }
    </div>
  `,
  styles: [`
    .archive-import { display: grid; gap: 12px; }

    .archive-error {
      margin: 0;
      color: var(--scr-danger, #d9534f);
      font-size: var(--scr-type-micro, .8rem);
    }

    .archive-preview {
      display: grid;
      gap: 10px;
      padding: 14px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg, 14px);
      background: var(--scr-surface-soft);
    }

    .preview-title {
      margin: 0;
      font-weight: var(--scr-weight-bold, 700);
    }

    .preview-counts {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .preview-counts span {
      padding: 4px 10px;
      border-radius: var(--scr-radius-pill, 999px);
      background: color-mix(in srgb, var(--scr-primary) 10%, transparent);
      font-size: var(--scr-type-micro, .8rem);
    }

    .preview-warning,
    .preview-note,
    .archive-partial {
      margin: 0;
      color: var(--scr-muted);
      font-size: var(--scr-type-micro, .8rem);
    }

    .preview-warning {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--scr-warning, #c98a2e);
    }

    .preview-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArchiveImportComponent {
  readonly tr = uiText;

  private readonly archive = inject(ScriptoriaArchiveService);
  private readonly router = inject(Router);

  /** Lo que acepta el diálogo del sistema. Ver `SCRIPTORIA_ARCHIVE_ACCEPT`. */
  readonly accept = SCRIPTORIA_ARCHIVE_ACCEPT;
  get coverageNote(): string { return uiText(TEXT_ARCHIVE_COVERAGE_NOTE); }
  readonly label = 'Importar un archivo .scriptoria';

  readonly preview = signal<CanonicalProject | null>(null);
  readonly importing = signal(false);
  readonly stage = signal('Importando…');
  readonly error = signal('');
  readonly partial = signal<ImportReport | null>(null);

  /** Cuántos registros del archivo no se pudieron leer, sumando secciones. */
  readonly dropped = signal(0);

  /** Lee el archivo sin escribir nada: primero se mira, luego se decide. */
  async choose(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Se limpia en el acto para que elegir el mismo archivo dos veces vuelva
    // a disparar el evento.
    input.value = '';
    if (!file) return;

    this.error.set('');
    this.partial.set(null);
    this.preview.set(null);

    try {
      const result = await this.archive.preview(file);
      if (!result.result.ok) {
        this.error.set(result.result.message);
        return;
      }
      this.preview.set(result.parsed?.project ?? null);
      const descartados = result.parsed?.dropped;
      this.dropped.set(descartados ? Object.values(descartados).reduce((total, value) => total + value, 0) : 0);
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  clear(): void {
    this.preview.set(null);
    this.dropped.set(0);
  }

  /**
   * Crea el proyecto y entra en él.
   *
   * Si el respaldo entró a medias **no** se navega: enseñar un proyecto
   * incompleto como si estuviera terminado es peor que decirlo. El proyecto
   * existe igual y quien importa decide si lo abre.
   */
  async run(): Promise<void> {
    const parsed = this.preview();
    if (!parsed || this.importing()) return;

    this.importing.set(true);
    this.error.set('');
    try {
      const report = await this.archive.import(parsed, progress => {
        this.stage.set(STAGE_LABELS[progress.stage] ?? 'Importando…');
      });
      this.preview.set(null);

      if (!report.complete) {
        this.partial.set(report);
        return;
      }
      await this.router.navigate(['/projects', report.projectId]);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.importing.set(false);
      this.stage.set('Importando…');
    }
  }
}

const STAGE_LABELS: Readonly<Record<string, string>> = {
  get project(){return uiText("Creando el proyecto…");},
  get manuscript(){return uiText("Restaurando el manuscrito…");},
  get encyclopedia(){return uiText("Restaurando las fichas…");},
  get relationships(){return uiText("Restaurando las relaciones…");},
  get timeline(){return uiText("Restaurando la línea de tiempo…");},
  get plot(){return uiText("Restaurando las tramas…");},
  get notes(){return uiText("Restaurando las notas…");},
  get done(){return uiText("Listo");},
};
