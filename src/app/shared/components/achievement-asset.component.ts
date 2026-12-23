import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { ScriptoriaIconComponent } from './scriptoria-icon.component';
import { ACHIEVEMENT_FALLBACK_ASSET, achievementAssetForKey } from '../achievement-assets.catalog';

@Component({
  selector: 'app-achievement-asset',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <span class="achievement-asset" [class.is-locked]="locked()" [style.--achievement-size.px]="size()">
      @if (definition() && !failed()) {
        <img
          [src]="definition()!.src"
          [width]="size()"
          [height]="size()"
          [alt]="decorative() ? '' : definition()!.alt"
          [attr.aria-hidden]="decorative() ? 'true' : null"
          loading="lazy"
          decoding="async"
          (error)="failedKey.set(achievementKey())"
        />
      } @else {
        @if (!fallbackFailed()) {
          <img class="fallback-image" [src]="fallbackAsset" [width]="size()" [height]="size()"
               [alt]="decorative() ? '' : tr('Insignia de logro')" [attr.aria-hidden]="decorative() ? 'true' : null"
               loading="lazy" decoding="async" (error)="fallbackFailed.set(true)" />
        } @else {
          <app-icon [name]="fallbackIcon()" [size]="fallbackSize()" />
        }
      }
    </span>
  `,
  styles: [`
    :host { display:inline-grid; place-items:center; line-height:0; }
    .achievement-asset { display:grid; place-items:center; width:var(--achievement-size); height:var(--achievement-size); }
    img { display:block; width:100%; height:100%; object-fit:contain; }
    .fallback-image { filter:drop-shadow(0 3px 8px rgba(0,0,0,.2)); }
    .is-locked { filter:grayscale(.84) saturate(.58); opacity:.52; }
    :host-context(.is-unlocked) .is-locked { opacity:1; }
    @media (prefers-reduced-motion: reduce) { img { transition:none; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AchievementAssetComponent {
  readonly tr = uiText;

  readonly achievementKey = input.required<string>();
  readonly size = input(42);
  readonly locked = input(false);
  readonly decorative = input(true);
  readonly fallbackIcon = input('award');
  readonly failedKey = signal<string | null>(null);
  readonly fallbackFailed = signal(false);
  readonly fallbackAsset = ACHIEVEMENT_FALLBACK_ASSET;
  readonly definition = computed(() => achievementAssetForKey(this.achievementKey()));
  readonly failed = computed(() => this.failedKey() === this.achievementKey());

  fallbackSize(): number {
    return Math.max(14, Math.round(this.size() * 0.52));
  }
}
