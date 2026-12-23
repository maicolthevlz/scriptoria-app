import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { describeDiff, diffParagraphs, summarizeDiff } from './conflict-diff';

export type ConflictChoice = 'MINE' | 'THEIRS' | 'BOTH';

/**
 * Las dos versiones, una al lado de la otra, y tres salidas.
 *
 * El orden de los botones no es casual: «conservar las dos» va primero porque
 * es la única opción de la que nadie se arrepiente. Las otras dos borran
 * trabajo de alguien —tuyo o del que escribió en el otro dispositivo— y esa
 * decisión debería costar un segundo más que la que no borra nada.
 *
 * En pantalla estrecha se apilan en vez de ponerse en columnas: dos columnas
 * de prosa en un móvil son dos columnas ilegibles.
 */
@Component({
  selector: 'app-conflict-resolver',
  standalone: true,
  template: `
    <section class="resolver" [attr.aria-label]="tr('Resolver conflicto')">
      <p class="resolver-summary">{{ summary() }}</p>

      @if (parts().length) {
        <div class="resolver-diff" role="group" [attr.aria-label]="tr('Diferencias entre las dos versiones')">
          @for (part of parts(); track $index) {
            <p class="part" [attr.data-kind]="part.kind">
              <span class="part-tag" aria-hidden="true">
                @switch (part.kind) {
                  @case ('LOCAL') {  {{ tr('tuyo') }} }
                  @case ('REMOTE') {  {{ tr('servidor') }} }
                  @default { }
                }
              </span>
              {{ part.text }}
            </p>
          }
        </div>
      }

      <div class="resolver-actions">
        @if (allowCopy()) { <button type="button" class="keep-both" (click)="choose.emit('BOTH')">
          
          {{ tr('Conservar las dos') }}
        </button> }
        <button type="button" (click)="choose.emit('MINE')">
          
          {{ tr('Quedarme con la mía') }}
        </button>
        <button type="button" (click)="choose.emit('THEIRS')">
          
          {{ tr('Quedarme con la del servidor') }}
        </button>
        <button type="button" class="cancel" (click)="dismiss.emit()">{{ tr('Ahora no') }}</button>
      </div>
    </section>
  `,
  styles: [`
    .resolver { display: grid; gap: 12px; margin-top: 12px; }
    .resolver-summary { margin: 0; font-weight: var(--scr-weight-bold); }

    .resolver-diff {
      display: grid;
      gap: 8px;
      max-height: 46vh;
      overflow-y: auto;
      padding: 12px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-soft, var(--scr-surface));
    }

    .part {
      margin: 0;
      padding: 6px 10px;
      border-left: 3px solid transparent;
      border-radius: var(--scr-radius-sm);
      font-family: var(--scr-font-writing, serif);
      line-height: var(--scr-leading-reading, 1.6);
      white-space: pre-wrap;
    }

    /* Lo común queda apagado: lo que hay que mirar es lo que difiere. */
    .part[data-kind='SAME'] { color: var(--scr-muted); }
    .part[data-kind='LOCAL'] {
      border-left-color: var(--scr-primary);
      background: color-mix(in srgb, var(--scr-primary) 10%, transparent);
    }
    .part[data-kind='REMOTE'] {
      border-left-color: var(--scr-warning, #c08a2e);
      background: color-mix(in srgb, var(--scr-warning, #c08a2e) 10%, transparent);
    }

    .part-tag {
      display: inline-block;
      margin-right: 8px;
      font-family: var(--scr-font-ui, sans-serif);
      font-size: var(--scr-type-eyebrow);
      text-transform: uppercase;
      letter-spacing: .1em;
      color: var(--scr-muted);
    }
    .part[data-kind='SAME'] .part-tag { display: none; }

    .resolver-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .resolver-actions button {
      min-height: 44px;
      padding: 0 16px;
      border: 1px solid var(--scr-border);
      border-radius: 999px;
      background: transparent;
      color: var(--ion-text-color);
    }
    .resolver-actions .keep-both {
      border-color: var(--scr-primary);
      background: color-mix(in srgb, var(--scr-primary) 16%, transparent);
      font-weight: var(--scr-weight-bold);
    }
    .resolver-actions .cancel { border-color: transparent; color: var(--scr-muted); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConflictResolverComponent {
  readonly tr = uiText;

  readonly allowCopy = input(true);
  /** El texto de este dispositivo. */
  readonly mine = input<string>('');
  /** El texto que hay ahora mismo en el servidor. */
  readonly theirs = input<string>('');

  readonly choose = output<ConflictChoice>();
  readonly dismiss = output<void>();

  readonly parts = computed(() => diffParagraphs(this.mine(), this.theirs()));
  readonly summary = computed(() =>
    describeDiff(summarizeDiff(this.parts(), this.mine(), this.theirs())));
}
