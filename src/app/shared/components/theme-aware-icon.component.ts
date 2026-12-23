import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { RewardPersonalizationService } from '../../domains/gamification/reward-personalization.service';
import {
  premiumThemeIconSource,
  type PremiumNavIconKey,
} from '../premium-theme-assets.catalog';
import { ScriptoriaIconComponent } from './scriptoria-icon.component';

const NAV_ICON_KEY: Readonly<Record<string, PremiumNavIconKey>> = {
  home: 'home',
  'scr-project': 'projects',
  folder: 'collections',
  'pen-tool': 'writer',
  feather: 'writer',
  'trending-up': 'progress',
  target: 'goals',
  'scr-achievement': 'achievements',
  chart: 'stats',
  'scr-reward': 'collection',
  sparkles: 'mascots',
};

/**
 * Navigation icon adapter for Premium packages.
 *
 * A package is opt-in and validated by the central asset catalog. If a cached
 * install cannot resolve a PNG, it renders the existing accessible SVG icon so
 * changing a theme can never leave an empty sidebar cell.
 */
@Component({
  selector: 'app-theme-icon',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <span class="theme-icon-frame" [style.width.px]="iconSize()" [style.height.px]="iconSize()">
      @if (renderedSource(); as source) {
        <img
          class="theme-icon"
          [src]="source"
          [alt]="title() ?? ''"
          [attr.width]="iconSize()"
          [attr.height]="iconSize()"
          loading="lazy"
          decoding="async"
          (error)="failed.set(true)"
        />
      }
      @if (!renderedSource()) {
        <app-icon [name]="name()" [size]="iconSize()" [strokeWidth]="strokeWidth()" [title]="title()" />
      }
    </span>
  `,
  styles: [`
    :host { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; line-height: 0; }
    .theme-icon-frame { display: inline-grid; place-items: center; line-height: 0; }
    /* PNGs are cropped to their artwork bounds, so use the complete icon box.
       This keeps the illustration optically aligned with the SVG fallback. */
    .theme-icon { display: block; width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 1px 2px rgba(0,0,0,.22)); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeAwareIconComponent {
  readonly name = input('circle-dot');
  readonly size = input<number | string>(24);
  readonly strokeWidth = input<number | string>(1.8);
  readonly title = input<string | null>(null);
  readonly failed = signal(false);

  readonly iconSize = computed(() => {
    const value = this.size();
    if (typeof value === 'number' && Number.isFinite(value)) return Math.max(12, value);
    const parsed = Number.parseFloat(String(value));
    return Number.isFinite(parsed) ? Math.max(12, parsed) : 24;
  });

  private readonly personalization = inject(RewardPersonalizationService);
  private readonly iconKey = computed(() => NAV_ICON_KEY[this.name()] ?? null);
  readonly source = computed(() => {
    const key = this.iconKey();
    return key ? premiumThemeIconSource(this.personalization.equippedThemeToken(), key) : null;
  });
  readonly renderedSource = computed(() => this.failed() ? null : this.source());
}
