import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { OFFICIAL_ITEM_ASSETS, OfficialItemAssetKey } from '../official-assets.catalog';

@Component({
  selector: 'app-official-item-asset',
  standalone: true,
  template: `
    <span class="asset" [attr.data-motion]="definition().motion" [style.--asset-size.px]="size()">
      @if (!failed()) {
        <img
          [src]="definition().src"
          [attr.srcset]="definition().srcset"
          [attr.sizes]="size() + 'px'"
          [attr.width]="definition().width"
          [attr.height]="definition().height"
          [attr.alt]="decorative() ? '' : definition().alt"
          [attr.aria-hidden]="decorative() ? 'true' : null"
          loading="lazy"
          decoding="async"
          fetchpriority="low"
          (error)="failedSource.set(definition().src)"
        />
      } @else {
        <span class="fallback" aria-hidden="true">◇</span>
      }
    </span>
  `,
  styles: [`
    :host { display: inline-grid; place-items: center; line-height: 0; }
    .asset, img { display: block; width: var(--asset-size); height: var(--asset-size); }
    .asset { transform-origin: 50% 72%; }
    img { object-fit: contain; }
    .fallback { display: grid; width: 100%; height: 100%; place-items: center; color: var(--scr-text-muted); font-size: calc(var(--asset-size) * .55); }
    [data-motion="float"] { animation: asset-float 4.8s ease-in-out infinite; }
    [data-motion="pulse"] { animation: asset-pulse 3.6s ease-in-out infinite; }
    [data-motion="shine"] { animation: asset-shine 4.5s ease-in-out infinite; }
    [data-motion="tilt"] { animation: asset-tilt 5.2s ease-in-out infinite; }
    [data-motion="spin-slow"] { animation: asset-spin 16s linear infinite; }
    @keyframes asset-float { 50% { transform: translateY(-3%); } }
    @keyframes asset-pulse { 50% { transform: scale(1.045); filter: brightness(1.08); } }
    @keyframes asset-shine { 50% { filter: brightness(1.12) drop-shadow(0 0 8px color-mix(in srgb, var(--scr-primary) 25%, transparent)); } }
    @keyframes asset-tilt { 50% { transform: rotate(-2deg) translateY(-2%); } }
    @keyframes asset-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .asset { animation: none !important; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfficialItemAssetComponent {
  readonly asset = input.required<OfficialItemAssetKey>();
  readonly size = input(40);
  readonly decorative = input(true);
  readonly failedSource = signal<string | null>(null);
  readonly definition = computed(() => OFFICIAL_ITEM_ASSETS[this.asset()]);
  readonly failed = computed(() => this.failedSource() === this.definition().src);
}
