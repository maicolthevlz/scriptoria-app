import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

import { MASCOT_IDENTITIES, MascotKey, MascotState } from './mascot.models';
import { isMascotEquipmentVisible } from './mascot-accessory-visibility.policy';
import { mascotEquipmentFor, mascotEquipmentPlacement } from './mascot-equipment.catalog';
import { MASCOT_VISUALS, MascotVisualVariant } from './mascot-visuals.catalog';

/** Single rendering boundary for every official mascot pose, birth frame and accessory. */
@Component({
  selector: 'app-mascot-avatar',
  standalone: true,
  template: `
    <span
      class="character"
      role="img"
      [attr.aria-label]="label()"
      [attr.data-mascot]="mascot()"
      [attr.data-state]="state()"
      [attr.data-variant]="selectedVariant()"
      [attr.data-accessory]="equipmentTokens().join(' ') || null"
      [class.is-loaded]="imageLoaded()"
      [class.has-error]="imageFailed()"
    >
      @if (!imageFailed()) {
        <img
          class="portrait"
          [src]="visual().src"
          [attr.srcset]="visual().srcset"
          sizes="(max-width: 520px) 112px, 180px"
          [attr.width]="visual().width"
          [attr.height]="visual().height"
          alt=""
          aria-hidden="true"
          loading="lazy"
          fetchpriority="low"
          decoding="async"
          (load)="loadedSource.set(visual().src)"
          (error)="failedSource.set(visual().src)"
        />
      } @else {
        <span class="portrait-fallback" aria-hidden="true">
          {{ mascot() === 'LUMA' ? '✦' : '▤' }}
        </span>
      }

      @for (equipment of equipmentLayers(); track equipment.asset.token) {
        <img
          class="accessory-layer"
          [src]="equipment.asset.src"
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          [attr.data-category]="equipment.asset.category"
          [attr.data-slot]="equipment.asset.slot"
          [attr.data-layer]="equipment.asset.layer"
          [attr.data-accessory]="equipment.asset.token"
          [style.width.%]="equipment.placement.width"
          [style.left.%]="equipment.placement.left"
          [style.top.%]="equipment.placement.top"
          [style.z-index]="equipment.placement.zIndex"
          [style.transform]="'rotate(' + equipment.placement.rotation + 'deg)'"
        />
      }
    </span>
  `,
  styles: [`
    :host {
      display: block;
      aspect-ratio: 1;
      min-width: 0;
      min-height: 0;
    }

    .character,
    .portrait {
      display: block;
      width: 100%;
      height: 100%;
    }

    .character {
      position: relative;
      isolation: isolate;
      transform-origin: 50% 88%;
      animation: companion-breathe 4.6s ease-in-out infinite;
      filter: drop-shadow(0 10px 14px rgba(0, 0, 0, .16));
    }

    .character[data-variant="happy"] { animation: companion-happy 2.8s ease-in-out infinite; }
    .character[data-variant="thinking"] { animation: companion-think 4s ease-in-out infinite; }
    .character[data-variant="surprised"] { animation: companion-pop 2.6s ease-in-out infinite; }
    .character[data-variant="sleepy"] { animation: companion-sleep 5s ease-in-out infinite; }
    .character[data-variant="celebrate"] { animation: companion-celebrate 1.8s ease-in-out infinite; }
    .character[data-variant="concerned"] { animation: companion-concern 4.2s ease-in-out infinite; }
    .character[data-variant="wave"] { animation: companion-wave 2.5s ease-in-out infinite; }
    .character[data-variant="egg-closed"] { animation: egg-breathe 3.8s ease-in-out infinite; }
    .character[data-variant="egg-cracking"] { animation: egg-crack 1.6s ease-in-out infinite; }
    .character[data-variant="hatch"] { animation: companion-hatch 2.2s ease-out both; }
    .character[data-variant="sticker"] { animation: none; }

    .portrait {
      position: relative;
      z-index: 5;
      object-fit: contain;
      opacity: 0;
      transition: opacity .16s ease;
    }
    .character.is-loaded .portrait { opacity: 1; }

    .portrait-fallback {
      position: absolute;
      inset: 18%;
      display: grid;
      place-items: center;
      border: 1px solid color-mix(in srgb, var(--scr-primary) 40%, var(--scr-border));
      border-radius: 45%;
      background: color-mix(in srgb, var(--scr-primary) 13%, var(--scr-surface));
      color: var(--scr-primary);
      font-size: clamp(1.25rem, 8cqi, 2.75rem);
    }

    .accessory-layer {
      position: absolute;
      display: block;
      max-width: none;
      height: auto;
      overflow: visible;
      pointer-events: none;
      transform-origin: 50% 50%;
    }

    @keyframes egg-breathe { 50% { transform: translateY(-3px) rotate(1deg); } }
    @keyframes companion-breathe { 50% { transform: translateY(-2px) scale(1.015); } }
    @keyframes companion-happy { 45% { transform: translateY(-4px) scale(1.02); } }
    @keyframes companion-think { 50% { transform: translateY(-2px) rotate(-1.5deg); } }
    @keyframes companion-pop {
      12%, 24% { transform: translateY(-5px) scale(1.035); }
      18%, 30% { transform: translateY(0) scale(1); }
    }
    @keyframes companion-sleep { 50% { transform: translateY(2px) scale(.992); opacity: .94; } }
    @keyframes companion-celebrate { 45% { transform: translateY(-7px) scale(1.025); } }
    @keyframes companion-concern {
      45%, 55% { transform: translateX(-1px) rotate(-1deg); }
      50%, 60% { transform: translateX(1px) rotate(1deg); }
    }
    @keyframes companion-wave { 50% { transform: translateY(-3px) rotate(1.2deg); } }
    @keyframes egg-crack {
      0%, 70%, 100% { transform: rotate(0); }
      76% { transform: rotate(-1.5deg); }
      82% { transform: rotate(1.5deg); }
      88% { transform: rotate(-.8deg); }
    }
    @keyframes companion-hatch {
      from { transform: translateY(8px) scale(.94); opacity: .2; }
      to { transform: translateY(0) scale(1); opacity: 1; }
    }

    @media (prefers-reduced-motion: reduce) {
      .character { animation: none; }
      .portrait { transition: none; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MascotAvatarComponent {
  readonly mascot = input.required<MascotKey>();
  readonly state = input<MascotState>('EGG');
  readonly variant = input<MascotVisualVariant | null>(null);
  /** Full persisted loadout. Multiple slots render together in a stable z-order. */
  readonly accessoryTokens = input<readonly string[]>([]);
  /** Compatibility input for callers not yet upgraded to the loadout API. */
  readonly accessoryToken = input<string | null>(null);
  readonly loadedSource = signal<string | null>(null);
  readonly failedSource = signal<string | null>(null);
  readonly selectedVariant = computed<MascotVisualVariant>(() =>
    this.variant() ?? (this.state() === 'EGG' ? 'egg-closed' : 'idle-front'));
  readonly visual = computed(() => MASCOT_VISUALS[this.mascot()][this.selectedVariant()]);
  readonly imageLoaded = computed(() => this.loadedSource() === this.visual().src);
  readonly imageFailed = computed(() => this.failedSource() === this.visual().src);
  readonly equipmentTokens = computed(() => {
    const tokens = this.accessoryTokens().filter(Boolean);
    const legacy = this.accessoryToken();
    return legacy && !tokens.includes(legacy) ? [...tokens, legacy] : tokens;
  });
  readonly equipmentLayers = computed(() => {
    if (this.state() !== 'HATCHED') return [];
    const variant = this.selectedVariant();
    const layersBySlot = new Map<string, ReturnType<typeof mascotEquipmentFor>>();
    for (const token of this.equipmentTokens()) {
      const asset = mascotEquipmentFor(this.mascot(), token);
      if (asset) layersBySlot.set(asset.slot, asset);
    }
    return [...layersBySlot.values()]
      .filter((asset): asset is NonNullable<typeof asset> => asset !== null)
      .filter(asset => isMascotEquipmentVisible(asset, variant))
      .map(asset => ({ asset, placement: mascotEquipmentPlacement(this.mascot(), asset) }))
      .sort((a, b) => a.placement.zIndex - b.placement.zIndex || a.asset.token.localeCompare(b.asset.token));
  });
  readonly label = computed(() => {
    const identity = MASCOT_IDENTITIES[this.mascot()];
    return this.visual().alt || (this.state() === 'EGG' ? identity.eggName : `${identity.name}, ${identity.species}`);
  });
}
