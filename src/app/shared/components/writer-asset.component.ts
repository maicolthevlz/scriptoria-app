import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { ScriptoriaIconComponent } from './scriptoria-icon.component';
import { WRITER_FALLBACK_ASSET, writerAssetForKey } from '../writer-assets.catalog';

@Component({
  selector: 'app-writer-asset',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <span class="writer-asset" [class.is-locked]="locked()" [class.is-equipped]="equipped()" [style.--writer-size.px]="size()">
      @if (definition() && !failed()) {
        <img [src]="definition()!.src" [width]="size()" [height]="size()" [alt]="decorative() ? '' : definition()!.alt" [attr.aria-hidden]="decorative() ? 'true' : null" loading="lazy" decoding="async" (error)="failedKey.set(writerKey())" />
      } @else {
        @if (!fallbackFailed()) {
          <img class="fallback-image" [src]="fallbackAsset" [width]="size()" [height]="size()"
               [alt]="decorative() ? '' : tr('Emblema de escritor')" [attr.aria-hidden]="decorative() ? 'true' : null"
               loading="lazy" decoding="async" (error)="fallbackFailed.set(true)" />
        } @else {
          <app-icon [name]="fallbackIcon()" [size]="fallbackSize()" />
        }
      }
    </span>
  `,
  styles: [`
    :host { display:inline-grid; place-items:center; line-height:0; }
    .writer-asset { position:relative; display:grid; place-items:center; width:var(--writer-size); height:var(--writer-size); }
    img { display:block; width:100%; height:100%; object-fit:contain; filter:drop-shadow(0 5px 10px rgba(0,0,0,.22)); }
    .fallback-image { filter:drop-shadow(0 4px 9px rgba(0,0,0,.24)); }
    .is-locked { filter:grayscale(.84) saturate(.5); opacity:.48; }
    .is-equipped img { filter:drop-shadow(0 0 8px color-mix(in srgb,var(--scr-gold,#e7b85d) 48%,transparent)); }
    @media (prefers-reduced-motion: no-preference) { .is-equipped img { animation: writer-glow 3.2s ease-in-out infinite; } }
    @keyframes writer-glow { 50% { transform:translateY(-2px) scale(1.025); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WriterAssetComponent {
  readonly tr = uiText;

  readonly writerKey = input.required<string>();
  readonly size = input(48);
  readonly locked = input(false);
  readonly equipped = input(false);
  readonly decorative = input(true);
  readonly fallbackIcon = input('feather');
  readonly failedKey = signal<string | null>(null);
  readonly fallbackFailed = signal(false);
  readonly fallbackAsset = WRITER_FALLBACK_ASSET;
  readonly definition = computed(() => writerAssetForKey(this.writerKey()));
  readonly failed = computed(() => this.failedKey() === this.writerKey());

  fallbackSize(): number {
    return Math.max(14, Math.round(this.size() * 0.52));
  }
}
