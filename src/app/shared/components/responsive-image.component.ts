import { ChangeDetectionStrategy, Component, effect, input, signal } from '@angular/core';

/**
 * Stable image surface for private media and future delivery variants.
 *
 * `src` works with the signed URLs currently issued by MediaRepository. Once
 * the media delivery boundary exposes R2 variants, callers can pass `srcset`
 * and `sizes` without changing layout or duplicating loading/error handling.
 */
@Component({
  selector: 'app-responsive-image',
  standalone: true,
  template: `
    <span class="image-frame" [class.is-loaded]="loaded()" [class.has-error]="failed()">
      @if (src() && !failed()) {
        <img
          [src]="src()"
          [attr.srcset]="srcset() || null"
          [attr.sizes]="sizes() || null"
          [alt]="alt()"
          [attr.width]="width() || null"
          [attr.height]="height() || null"
          [attr.loading]="priority() ? 'eager' : 'lazy'"
          [attr.fetchpriority]="priority() ? 'high' : 'auto'"
          decoding="async"
          [style.object-fit]="fit()"
          (load)="loaded.set(true)"
          (error)="failed.set(true)"
        />
      }

      @if ((!src() || failed()) && fallbackLabel()) {
        <span class="image-fallback" role="img" [attr.aria-label]="fallbackLabel()">{{ fallbackLabel() }}</span>
      }
      @if (!src() || failed()) {
        <span class="image-fallback-content"><ng-content /></span>
      }

      @if (src() && !loaded() && !failed()) {
        <span class="image-skeleton" aria-hidden="true"></span>
      }
    </span>
  `,
  styles: [`
    :host{display:block;min-width:0;min-height:0}.image-frame{position:relative;display:block;width:100%;height:100%;overflow:hidden;background:var(--scr-surface-soft)}.image-frame img{position:relative;z-index:1;display:block;width:100%;height:100%;object-position:center;color:transparent;transition:opacity .18s ease}.image-frame:not(.is-loaded) img{opacity:0}.image-skeleton{position:absolute;inset:0;background:linear-gradient(105deg,var(--scr-surface-soft) 20%,color-mix(in srgb,var(--scr-text) 8%,var(--scr-surface-soft)) 42%,var(--scr-surface-soft) 62%);background-size:220% 100%;animation:image-shimmer 1.35s ease-in-out infinite}.image-fallback,.image-fallback-content{position:absolute;inset:0;z-index:2}.image-fallback{display:grid;place-items:center;padding:10px;box-sizing:border-box;color:var(--scr-muted);font-size:var(--scr-type-eyebrow);text-align:center;background:linear-gradient(145deg,color-mix(in srgb,var(--scr-accent) 12%,var(--scr-surface-soft)),var(--scr-surface-soft))}.image-fallback-content{display:block}@keyframes image-shimmer{to{background-position:-220% 0}}:host-context(html[data-reduce-motion="true"]) .image-skeleton{animation:none}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResponsiveImageComponent {
  readonly src = input<string | null>(null);
  readonly srcset = input<string | null>(null);
  readonly sizes = input<string | null>(null);
  readonly alt = input('');
  readonly width = input<number | null>(null);
  readonly height = input<number | null>(null);
  readonly priority = input(false);
  readonly fit = input<'cover' | 'contain'>('cover');
  readonly fallbackLabel = input('');
  readonly loaded = signal(false);
  readonly failed = signal(false);

  constructor() {
    effect(() => {
      this.src();
      this.srcset();
      this.loaded.set(false);
      this.failed.set(false);
    });
  }
}
