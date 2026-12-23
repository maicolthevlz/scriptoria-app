import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  isMascotEquipmentVisible,
  MASCOT_VARIANT_VISIBILITY,
} from './mascot-accessory-visibility.policy';
import { MASCOT_EQUIPMENT, mascotEquipmentFor } from './mascot-equipment.catalog';
import type { MascotKey } from './mascot.models';

const compatibleWith = (mascot: MascotKey) => MASCOT_EQUIPMENT.filter(asset =>
  asset.compatibility === mascot || asset.compatibility === 'BOTH');

describe('mascot accessory visibility policy', () => {
  it('keeps icons and portraits clean for both companions', () => {
    for (const mascot of ['LUMA', 'FOLIO'] as const) {
      for (const variant of ['tiny-icon', 'portrait'] as const) {
        expect(compatibleWith(mascot).filter(asset => isMascotEquipmentVisible(asset, variant))).toEqual([]);
      }
    }
  });

  it('uses a deliberately restrained sticker rather than a smaller full loadout', () => {
    const lumaBeret = mascotEquipmentFor('LUMA', 'beret_rare');
    const lumaCrown = mascotEquipmentFor('LUMA', 'crown_rare');
    const lumaQuill = mascotEquipmentFor('LUMA', 'quill_rare');
    const folioScarf = mascotEquipmentFor('FOLIO', 'scarf_common');
    const folioGlasses = mascotEquipmentFor('FOLIO', 'round_glasses_common');

    expect(lumaBeret && isMascotEquipmentVisible(lumaBeret, 'sticker')).toBe(true);
    expect(folioScarf && isMascotEquipmentVisible(folioScarf, 'sticker')).toBe(true);
    expect(lumaCrown && isMascotEquipmentVisible(lumaCrown, 'sticker')).toBe(false);
    expect(lumaQuill && isMascotEquipmentVisible(lumaQuill, 'sticker')).toBe(false);
    expect(folioGlasses && isMascotEquipmentVisible(folioGlasses, 'sticker')).toBe(false);
  });

  it('allows every compatible asset in the requested main poses', () => {
    const mainVariants = ['idle-front', 'happy', 'thinking', 'surprised', 'wave'] as const;

    for (const mascot of ['LUMA', 'FOLIO'] as const) {
      for (const variant of mainVariants) {
        const hidden = compatibleWith(mascot).filter(asset => !isMascotEquipmentVisible(asset, variant));
        expect(hidden, `${mascot} should show its full loadout in ${variant}`).toEqual([]);
      }
    }
  });

  it('declares every requested visibility concern per visual variant', () => {
    for (const policy of Object.values(MASCOT_VARIANT_VISIBILITY)) {
      expect(policy).toHaveProperty('showHeadAccessory');
      expect(policy).toHaveProperty('showBodyAccessory');
      expect(policy).toHaveProperty('showHandObject');
      expect(policy).toHaveProperty('showBackgroundFx');
      expect(policy).toHaveProperty('showOutfit');
      expect(policy).toHaveProperty('allowComplexCosmetics');
    }
  });

  it('applies the policy before shared avatar layers are created', () => {
    const avatarSource = readFileSync(resolve(process.cwd(), 'src/app/domains/mascots/mascot-avatar.component.ts'), 'utf8');
    expect(avatarSource).toContain('.filter(asset => isMascotEquipmentVisible(asset, variant))');
  });
});
