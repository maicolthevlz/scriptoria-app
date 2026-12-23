import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { VisualAssetKey } from '../../shared/visual-assets.catalog';

/**
 * The one header for the writer-journey section.
 *
 * It replaces eight hand-copied headers that had drifted apart: three
 * different panel treatments (radial gradient, linear gradient, none at
 * all), two `min-height` values, two `margin-bottom` values — and, most
 * visibly, headings set in Georgia while the rest of Scriptoria uses the
 * display face. Walking Progreso → Metas → Logros → Rangos showed four
 * different header designs in four taps.
 *
 * Everything here reads from the semantic token layer, so the section
 * follows the active theme instead of carrying its own palette.
 */
@Component({
  selector: 'app-journey-header',
  standalone: true,
  imports: [RouterLink, ScriptoriaIconComponent, VisualAssetComponent],
  template: `
    <header class="journey-header" [class.has-atmosphere]="asset()" data-scr-motion-node="heading">
      @if (asset(); as assetKey) {
        <app-visual-asset [assetKey]="assetKey" [priority]="true" data-scr-motion-node="ambient" />
      }

      <div class="header-copy">
        <a class="back-link" [routerLink]="backRoute()">
          <app-icon name="arrow-left" size="15" />
          <span>{{ tr(backLabel()) }}</span>
        </a>

        <p class="scr-eyebrow">{{ tr(eyebrow()) }}</p>
        <h1>{{ heading() }}</h1>

        @if (description()) {
          <p class="header-description">{{ description() }}</p>
        }
      </div>

      <div class="header-actions">
        <ng-content />
      </div>
    </header>
  `,
  styles: [`
    :host { display: block; }

    .journey-header {
      position: relative;
      isolation: isolate;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--scr-space-5);
      margin-bottom: var(--scr-space-6);
      overflow: hidden;
      padding-bottom: var(--scr-space-5);
      border-bottom: 1px solid var(--scr-border-strong);
    }

    /* Only pages with real artwork get the panel treatment; the rest render
       as plain headings rather than an empty gradient box pretending to
       hold something. */
    .journey-header.has-atmosphere { min-height: 0; background: transparent; }
    .journey-header app-visual-asset { opacity: .1; mask-image: linear-gradient(90deg, transparent 40%, black); pointer-events: none; }

    .header-copy { position: relative; z-index: 1; display: grid; gap: 5px; min-width: 0; }

    .back-link {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-bottom: 2px;
      color: var(--scr-accent-quiet);
      font-size: var(--scr-type-micro);
    }

    .back-link:hover { color: var(--scr-accent-contrast); }

    h1 {
      font-family: var(--scr-font-display);
      font-size: var(--scr-type-display);
      font-weight: var(--scr-weight-semibold);
      line-height: var(--scr-leading-tight);
      letter-spacing: var(--scr-tracking-display);
    }

    .header-description {
      max-width: 60ch;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
      line-height: var(--scr-leading-normal);
    }

    .header-actions {
      position: relative;
      z-index: 1;
      display: flex;
      flex: none;
      align-items: center;
      gap: var(--scr-space-2);
    }

    @media (max-width: 720px) {
      .journey-header { flex-direction: column; align-items: stretch; gap: var(--scr-space-4); }
      .journey-header.has-atmosphere { padding: 0 0 var(--scr-space-5); min-height: 0; }
      .header-actions { flex-wrap: wrap; }
      .journey-header app-visual-asset { opacity: .05; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JourneyHeaderComponent {
  readonly heading = input.required<string>();
  readonly tr = uiText;
  readonly eyebrow = input('Gamificación');
  readonly description = input('');
  readonly backRoute = input<readonly string[]>(['/gamification']);
  readonly backLabel = input('Progreso');
  readonly asset = input<VisualAssetKey | null>(null);
}
