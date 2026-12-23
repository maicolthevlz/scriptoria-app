import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { ScriptoriaIconComponent } from './scriptoria-icon.component';
import { badgeAssetForKey } from '../badge-assets.catalog';

@Component({
  selector: 'app-badge-asset',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <span class="badge-asset" [class.is-locked]="locked()" [class.is-equipped]="equipped()" [style.--badge-size.px]="size()">
      @if (definition() && !failed()) {
        <img [src]="definition()!.src" [width]="size()" [height]="size()" [alt]="decorative() ? '' : definition()!.alt"
             [attr.aria-hidden]="decorative() ? 'true' : null" loading="lazy" decoding="async" (error)="failedKey.set(badgeKey())" />
      } @else {
        <app-icon [name]="fallbackIcon()" [size]="fallbackSize()" />
      }
    </span>
  `,
  styles: [`
    :host{display:inline-grid;place-items:center;line-height:0}
    .badge-asset{display:grid;place-items:center;width:var(--badge-size);height:var(--badge-size)}
    img{display:block;width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 4px 8px rgba(20,12,25,.2))}
    .is-locked{filter:grayscale(.84) saturate(.5);opacity:.48}
    .is-equipped img{filter:drop-shadow(0 0 8px color-mix(in srgb,var(--scr-gold,#e7b85d) 48%,transparent))}
    @media(prefers-reduced-motion:no-preference){.is-equipped img{animation:badge-glow 3.4s ease-in-out infinite}}
    @keyframes badge-glow{50%{transform:translateY(-2px) scale(1.025)}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BadgeAssetComponent {
  readonly badgeKey = input.required<string>();
  readonly size = input(64);
  readonly locked = input(false);
  readonly equipped = input(false);
  readonly decorative = input(true);
  readonly fallbackIcon = input('award');
  readonly failedKey = signal<string | null>(null);
  readonly definition = computed(() => badgeAssetForKey(this.badgeKey()));
  readonly failed = computed(() => this.failedKey() === this.badgeKey());

  fallbackSize(): number {
    return Math.max(14, Math.round(this.size() * 0.5));
  }
}
