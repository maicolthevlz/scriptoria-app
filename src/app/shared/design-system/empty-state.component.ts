import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ScriptoriaIconComponent } from '../components/scriptoria-icon.component';
import { VISUAL_ASSETS, VisualAssetKey } from '../visual-assets.catalog';

/**
 * The single empty-state pattern used across Scriptoria: illustration slot,
 * one line of context, one primary action, one optional secondary action.
 *
 * The illustration is an *asset slot*, not decoration invented per screen —
 * pass `asset` to use the catalogued artwork, or leave it unset and the slot
 * falls back to a symbolic line-icon plate until final art is dropped into
 * `public/assets/scriptoria/`.
 */
@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [RouterLink, ScriptoriaIconComponent],
  template: `
    <div class="empty-state" [class.is-compact]="compact()" role="status">
      <span class="illustration">
        @if (illustration(); as art) {
          <img
            [src]="art.url"
            [alt]="art.alt"
            [width]="art.width"
            [height]="art.height"
            loading="lazy"
            decoding="async"
          />
        } @else {
          <app-icon [name]="icon()" size="30" />
        }
      </span>

      <h2>{{ heading() }}</h2>

      @if (message()) {
        <p>{{ tr(message()) }}</p>
      }

      @if (actionLabel()) {
        <span class="actions">
          @if (actionRoute(); as route) {
            <a class="scr-button is-primary" [routerLink]="route">
              {{ actionLabel() }}
            </a>
          } @else {
            <button type="button" class="scr-button is-primary" (click)="action.emit()">
              {{ actionLabel() }}
            </button>
          }

          @if (secondaryLabel()) {
            <button type="button" class="scr-button is-ghost" (click)="secondary.emit()">
              {{ secondaryLabel() }}
            </button>
          }
        </span>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }

    .empty-state {
      display: grid;
      align-content: center;
      justify-items: center;
      gap: var(--scr-space-3);
      max-width: 420px;
      min-height: 280px;
      margin-inline: auto;
      padding: var(--scr-space-8) var(--scr-space-5);
      text-align: center;
    }

    .empty-state.is-compact { min-height: 200px; padding-block: var(--scr-space-6); }

    .illustration {
      display: grid;
      place-items: center;
      width: 96px;
      height: 96px;
      margin-bottom: var(--scr-space-2);
      border: 0;
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--scr-accent-quiet);
      overflow: hidden;
    }

    .is-compact .illustration { width: 72px; height: 72px; }

    .illustration img { width: 100%; height: 100%; object-fit: cover; }

    h2 {
      font-family: var(--scr-font-display);
      font-size: 1.2rem;
      font-weight: var(--scr-weight-semibold);
      letter-spacing: 0;
    }

    p {
      max-width: 34ch;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
      line-height: var(--scr-leading-normal);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--scr-space-2);
      margin-top: var(--scr-space-3);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyStateComponent {
  readonly tr = uiText;

  readonly heading = input.required<string>();
  readonly message = input<string>('');
  readonly icon = input('sparkles');
  readonly asset = input<VisualAssetKey | null>(null);
  readonly actionLabel = input<string>('');
  readonly actionRoute = input<readonly string[] | null>(null);
  readonly secondaryLabel = input<string>('');
  readonly compact = input(false);

  readonly action = output<void>();
  readonly secondary = output<void>();

  readonly illustration = computed(() => {
    const key = this.asset();
    if (!key) return null;
    const definition = VISUAL_ASSETS[key];
    return definition?.url ? definition : null;
  });
}
