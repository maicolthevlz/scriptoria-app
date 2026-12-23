import {uiText} from '../i18n/ui-locale';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  input,
  output,
} from '@angular/core';

import { OfflineSyncService } from '../../domains/offline/offline-sync.service';
import { ScriptoriaIconComponent } from '../components/scriptoria-icon.component';
import { VisualAssetComponent } from '../components/visual-asset.component';

/**
 * Keeps network failures inside Scriptoria's visual language. Consumers project
 * their ordinary error state, which remains visible for server-side failures;
 * only a confirmed offline connection replaces it with this recovery surface.
 */
@Component({
  selector: 'app-connection-state',
  standalone: true,
  imports: [ScriptoriaIconComponent, VisualAssetComponent],
  template: `
    @if (sync.online()) {
      <ng-content />
    } @else {
      <section
        class="connection-state"
        [class.is-compact]="compact()"
        role="status"
        aria-live="polite"
      >
        <div class="connection-art" aria-hidden="true">
          <app-visual-asset assetKey="offlineLanternAtmosphere" [priority]="priority()" />
        </div>

        <div class="connection-copy">
          <span class="connection-symbol" aria-hidden="true">
            <app-icon name="wifi-off" size="26" />
          </span>
          <p class="connection-eyebrow">{{ tr('Conexión en pausa') }}</p>
          <h2>{{ heading() }}</h2>
          <p>{{ tr(message()) }}</p>

          @if (showRetry()) {
            <button type="button" (click)="retry.emit()">
              <app-icon name="refresh-cw" size="16" />
              {{ retryLabel() }}
            </button>
          }
        </div>
      </section>
    }
  `,
  styles: [`
    :host { display: block; }

    .connection-state {
      position: relative;
      display: grid;
      min-height: min(480px, 58vh);
      place-items: center;
      overflow: hidden;
      isolation: isolate;
      padding: clamp(28px, 6vw, 54px);
      border: 1px solid color-mix(in srgb, var(--scr-accent) 34%, var(--scr-border));
      border-radius: var(--scr-radius-xl, 24px);
      background:
        radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--scr-accent) 15%, transparent), transparent 48%),
        var(--scr-panel-bg, var(--scr-surface));
      box-shadow: var(--scr-shadow-soft);
      text-align: center;
    }

    .connection-art {
      position: absolute;
      z-index: -2;
      inset: 0;
      opacity: .5;
      filter: saturate(.82) contrast(.9);
    }

    .connection-state::after {
      position: absolute;
      z-index: -1;
      inset: 0;
      content: '';
      background: linear-gradient(180deg, color-mix(in srgb, var(--scr-app-bg) 28%, transparent), var(--scr-app-bg) 100%);
    }

    .connection-copy {
      display: grid;
      max-width: 430px;
      justify-items: center;
      gap: 10px;
    }

    .connection-symbol {
      display: grid;
      width: 54px;
      height: 54px;
      place-items: center;
      border: 1px solid color-mix(in srgb, var(--scr-accent) 58%, transparent);
      border-radius: var(--scr-radius-xl);
      color: var(--scr-accent);
      background: color-mix(in srgb, var(--scr-surface) 74%, transparent);
      box-shadow: 0 12px 28px color-mix(in srgb, var(--scr-accent) 16%, transparent);
      backdrop-filter: var(--scr-glass-blur);
    }

    .connection-eyebrow {
      margin: 8px 0 0;
      color: var(--scr-accent);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-bold);
      letter-spacing: .15em;
      text-transform: uppercase;
    }

    h2 {
      margin: 0;
      color: var(--scr-text);
      font-family: var(--scr-font-display, Georgia, serif);
      font-size: clamp(1.45rem, 4vw, 2.15rem);
      font-weight: var(--scr-weight-medium);
    }

    .connection-copy > p:last-of-type {
      margin: 0;
      color: var(--scr-text-muted, var(--scr-muted));
      line-height: var(--scr-leading-relaxed);
    }

    button {
      display: inline-flex;
      min-height: 42px;
      align-items: center;
      gap: 8px;
      margin-top: 8px;
      padding: 0 15px;
      border: 1px solid color-mix(in srgb, var(--scr-accent) 65%, transparent);
      border-radius: var(--scr-radius-md);
      color: var(--scr-on-accent, #fff);
      background: var(--scr-accent);
      font: inherit;
      font-size: .84rem;
      font-weight: var(--scr-weight-bold);
    }

    button:hover { filter: brightness(1.08); }
    button:focus-visible { outline: 3px solid color-mix(in srgb, var(--scr-accent) 46%, transparent); outline-offset: 3px; }

    .connection-state.is-compact {
      min-height: 300px;
      padding-block: 28px;
    }

    .connection-state.is-compact .connection-art { opacity: .36; }

    @media (max-width: 430px) {
      .connection-state { min-height: min(430px, 56vh); padding-inline: 20px; }
      .connection-state.is-compact { min-height: 270px; }
    }

    @media (prefers-reduced-motion: reduce) {
      button { transition: none; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionStateComponent implements OnInit {
  readonly tr = uiText;

  readonly heading = input('No tienes conexión a internet');
  readonly message = input('Esta sección necesita conexión para actualizarse. Cuando vuelvas a conectarte, seguiremos justo aquí.');
  readonly retryLabel = input('Reintentar');
  readonly showRetry = input(false);
  readonly compact = input(false);
  readonly priority = input(false);
  readonly retry = output<void>();

  readonly sync = inject(OfflineSyncService);

  ngOnInit(): void {
    void this.sync.initialize();
  }
}
