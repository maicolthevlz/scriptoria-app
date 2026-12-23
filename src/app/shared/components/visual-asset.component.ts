import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  VISUAL_ASSETS,
  VisualAssetKey,
} from '../visual-assets.catalog';

@Component({
  selector: 'app-visual-asset',
  standalone: true,
  template: `
    @if (source(); as source) {
      <img
        [src]="source"
        [alt]="definition().alt"
        [style.object-position]="definition().objectPosition"
        [attr.loading]="priority() ? 'eager' : 'lazy'"
        [attr.fetchpriority]="priority() ? 'high' : 'auto'"
        decoding="async"
        [attr.width]="definition().width"
        [attr.height]="definition().height"
      />
    }
  `,
  styles: [`
    :host {
      position: absolute;
      inset: 0;
      display: block;
      overflow: hidden;
      pointer-events: none;
    }

    img {
      width: 100%;
      height: 100%;
      display: block;
      object-fit: cover;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VisualAssetComponent {
  readonly assetKey = input.required<VisualAssetKey>();
  readonly priority = input(false);
  readonly definition = computed(() => VISUAL_ASSETS[this.assetKey()]);
  readonly source = computed(() => this.definition()?.url?.trim() ?? null);
}
