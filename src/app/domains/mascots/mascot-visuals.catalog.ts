import {uiText} from '../../shared/i18n/ui-locale';
import type { MascotKey } from './mascot.models';

export const MASCOT_VISUAL_VARIANTS = [
  'idle-front',
  'happy',
  'thinking',
  'surprised',
  'sleepy',
  'celebrate',
  'concerned',
  'wave',
  'tiny-icon',
  'portrait',
  'sticker',
  'egg-closed',
  'egg-cracking',
  'hatch',
] as const;

export type MascotVisualVariant = (typeof MASCOT_VISUAL_VARIANTS)[number];

export interface MascotVisualAsset {
  readonly src: string;
  readonly srcset: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

const names: Readonly<Record<MascotKey, string>> = { LUMA: 'Luma', FOLIO: 'Folio' };

export const MASCOT_VISUAL_VARIANT_LABELS: Readonly<Record<MascotVisualVariant, string>> = {
  get 'idle-front'(){return uiText("en pose de descanso");},
  happy: 'feliz',
  thinking: 'pensando',
  surprised: 'sorprendido',
  get sleepy(){return uiText("con sueño");},
  celebrate: 'celebrando',
  concerned: 'preocupado',
  wave: 'saludando',
  get 'tiny-icon'(){return uiText("en icono");},
  get portrait(){return uiText("en retrato");},
  get sticker(){return uiText("en pegatina");},
  get 'egg-closed'(){return uiText("dentro de su huevo");},
  get 'egg-cracking'(){return uiText("rompiendo el cascarón");},
  get hatch(){return uiText("saliendo del huevo");},
};

const visual = (mascot: MascotKey, variant: MascotVisualVariant): MascotVisualAsset => {
  const base = `/assets/scriptoria/official/mascots/${mascot.toLowerCase()}`;
  return {
    src: `${base}/160/${variant}.webp`,
    srcset: `${base}/160/${variant}.webp 160w, ${base}/320/${variant}.webp 320w`,
    width: 320,
    height: 320,
    alt: `${names[mascot]} ${MASCOT_VISUAL_VARIANT_LABELS[variant]}`,
  };
};

const mascotVisuals = (mascot: MascotKey): Readonly<Record<MascotVisualVariant, MascotVisualAsset>> =>
  Object.fromEntries(MASCOT_VISUAL_VARIANTS.map((variant) => [variant, visual(mascot, variant)])) as
    unknown as Readonly<Record<MascotVisualVariant, MascotVisualAsset>>;

/** Official runtime catalog. SVG masters and transparent PNG exports stay outside `public`. */
export const MASCOT_VISUALS: Readonly<Record<MascotKey, Readonly<Record<MascotVisualVariant, MascotVisualAsset>>>> = {
  LUMA: mascotVisuals('LUMA'),
  FOLIO: mascotVisuals('FOLIO'),
};

/** Backward-compatible alias for consumers that only need the resting portrait. */
export const MASCOT_PORTRAITS: Readonly<Record<MascotKey, MascotVisualAsset>> = {
  LUMA: MASCOT_VISUALS.LUMA['idle-front'],
  FOLIO: MASCOT_VISUALS.FOLIO['idle-front'],
};

export function mascotVisual(mascot: MascotKey, variant: MascotVisualVariant): MascotVisualAsset {
  return MASCOT_VISUALS[mascot][variant];
}
