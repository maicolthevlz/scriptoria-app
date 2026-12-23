import type { MascotEquipmentAsset } from './mascot-equipment.catalog';
import type { MascotVisualVariant } from './mascot-visuals.catalog';

/**
 * Rendering contract for cosmetics. A pet can keep a full persisted loadout
 * while a small or presentational pose elects to show only what reads cleanly.
 */
export interface MascotAccessoryVisibilityPolicy {
  readonly showHeadAccessory: boolean;
  readonly showFaceAccessory: boolean;
  readonly showNeckAccessory: boolean;
  readonly showBodyAccessory: boolean;
  readonly showBackAccessory: boolean;
  readonly showHandObject: boolean;
  readonly showBackgroundFx: boolean;
  readonly showOutfit: boolean;
  readonly allowComplexCosmetics: boolean;
}

const FULL_LOADOUT: MascotAccessoryVisibilityPolicy = {
  showHeadAccessory: true,
  showFaceAccessory: true,
  showNeckAccessory: true,
  showBodyAccessory: true,
  showBackAccessory: true,
  showHandObject: true,
  showBackgroundFx: true,
  showOutfit: true,
  allowComplexCosmetics: true,
};

const CLEAN: MascotAccessoryVisibilityPolicy = {
  showHeadAccessory: false,
  showFaceAccessory: false,
  showNeckAccessory: false,
  showBodyAccessory: false,
  showBackAccessory: false,
  showHandObject: false,
  showBackgroundFx: false,
  showOutfit: false,
  allowComplexCosmetics: false,
};

const STICKER: MascotAccessoryVisibilityPolicy = {
  ...CLEAN,
  showHeadAccessory: true,
  showNeckAccessory: true,
};

/**
 * A variant is a visual composition, not merely a different bitmap. Keep icon
 * and portrait clean, use a deliberately restrained sticker, and let the
 * larger storytelling poses carry the actual equipped loadout.
 */
export const MASCOT_VARIANT_VISIBILITY: Readonly<Record<MascotVisualVariant, MascotAccessoryVisibilityPolicy>> = {
  'idle-front': FULL_LOADOUT,
  happy: FULL_LOADOUT,
  thinking: FULL_LOADOUT,
  surprised: FULL_LOADOUT,
  sleepy: FULL_LOADOUT,
  celebrate: FULL_LOADOUT,
  concerned: FULL_LOADOUT,
  wave: FULL_LOADOUT,
  'tiny-icon': CLEAN,
  portrait: CLEAN,
  sticker: STICKER,
  'egg-closed': CLEAN,
  'egg-cracking': CLEAN,
  hatch: CLEAN,
};

export function mascotAccessoryVisibility(variant: MascotVisualVariant): MascotAccessoryVisibilityPolicy {
  return MASCOT_VARIANT_VISIBILITY[variant];
}

export function isMascotEquipmentVisible(
  asset: Pick<MascotEquipmentAsset, 'category' | 'slot' | 'complex'>,
  variant: MascotVisualVariant,
): boolean {
  const policy = mascotAccessoryVisibility(variant);
  if (asset.complex && !policy.allowComplexCosmetics) return false;
  if (asset.category === 'special') return policy.showBackgroundFx;

  switch (asset.slot) {
    case 'HEAD': return policy.showHeadAccessory;
    case 'FACE': return policy.showFaceAccessory;
    case 'NECK': return policy.showNeckAccessory;
    case 'BODY': return policy.showBodyAccessory && policy.showOutfit;
    case 'BACK': return policy.showBackAccessory && policy.showOutfit;
    case 'HAND': return policy.showHandObject;
    case 'AURA': return policy.showBackgroundFx;
  }
}
