import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';

import { ProjectContextRepository } from '../../data/repositories/project-context.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { CONVENTION_LABEL, reviewDialogue, summarizeDialogue } from './dialogue-lens';
import { DialogueConvention } from './project-context.models';

/**
 * Lo que la obra declaró, comparado con lo que este capítulo hace.
 *
 * Pide su propio ADN, pero **no decide si habla**. Calcula, lo reporta, y el
 * árbitro reparte el turno entre las siete lentes que compiten por esta
 * pantalla. Una lente que decide por su cuenta es exactamente cómo se acaba
 * apilando tres avisos sobre alguien que está escribiendo.
 *
 * Sigue teniendo su propio umbral —sin convención declarada calla, y con una
 * sola línea de diálogo también—, porque saber si tiene *algo* que decir es
 * cosa suya; decidir si le toca, no.
 */
@Component({
  selector: 'app-dialogue-lens',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    @if (!muted() && summary(); as message) {
      <aside class="lens" role="status">
        <app-icon name="quote" size="14" />
        <div>
          <p>{{ message }}</p>
          <small>{{ tr('Tu obra declara {p0} en su ADN.', {p0: (conventionLabel())}) }}</small>
        </div>
        <button type="button" (click)="dismissed.emit()" [attr.aria-label]="tr('Descartar aviso')">×</button>
      </aside>
    }
  `,
  styles: [`
    :host { display: block; }

    /* Del mismo material que el resto de avisos del editor: nada de rojo. Usar
       un guion donde va una raya no es un error del manuscrito, es lo que hace
       cualquiera que escriba en un teclado. */
    .lens {
      display: flex;
      align-items: flex-start;
      gap: var(--scr-space-2);
      width: min(100%, var(--scr-reading-width));
      margin: 0 auto var(--scr-space-3);
      padding: var(--scr-space-2) var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset);
    }

    .lens app-icon { flex: none; margin-top: 3px; color: var(--scr-text-muted); }
    .lens div { flex: 1 1 auto; min-width: 0; }
    .lens p { margin: 0; color: var(--scr-text-secondary); font-size: var(--scr-type-micro); line-height: var(--scr-leading-normal); }
    .lens small { color: var(--scr-text-muted); font-size: var(--scr-type-nano); }

    .lens button {
      flex: none;
      min-height: var(--scr-touch-target);
      min-width: var(--scr-touch-target);
      border: 0;
      background: transparent;
      color: var(--scr-text-muted);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogueLensComponent {
  readonly tr = uiText;

  private readonly context = inject(ProjectContextRepository);

  readonly projectId = input.required<string>();
  /** El capítulo en texto plano. El editor ya lo tiene; no se vuelve a pedir. */
  readonly text = input<string>('');
  /** El árbitro le ha dado el turno a otra. Calcula igual, pero no se pinta. */
  readonly muted = input(false);

  /** Lo que diría, para que el árbitro pueda compararlo con el resto. */
  readonly summaryChange = output<string>();
  readonly dismissed = output<void>();

  private readonly convention = signal<DialogueConvention>('UNSET');
  readonly summary = signal('');
  private lastMessage = '';

  constructor() {
    // El ADN se lee una vez por proyecto: no cambia mientras se escribe.
    effect(() => {
      const projectId = this.projectId();
      if (!projectId) return;
      void this.load(projectId);
    });

    effect(() => {
      const text = this.text();
      const convention = this.convention();
      const issues = reviewDialogue(text, convention);
      const message = summarizeDialogue(issues, convention);

      // `lastMessage` es un campo plano y no una señal a propósito. Leer
      // `summary()` aquí lo convertía en dependencia del propio efecto, que
      // acto seguido lo escribía: Angular corta esa realimentación y el efecto
      // dejaba de correr. La lente se quedaba con el texto de la primera carga
      // y no volvía a mirar el capítulo.
      if (message !== this.lastMessage) {
        this.lastMessage = message;
        this.summaryChange.emit(message);
      }
      this.summary.set(message);
    });
  }

  conventionLabel(): string {
    return CONVENTION_LABEL[this.convention()];
  }

  private async load(projectId: string): Promise<void> {
    try {
      const dna = await this.context.getProjectDna(projectId);
      this.convention.set(dna.dialogueConvention);
    } catch {
      // Sin ADN la lente calla, que es su estado por defecto.
      this.convention.set('UNSET');
    }
  }
}
