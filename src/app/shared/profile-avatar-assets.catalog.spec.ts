import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import manifest from '../../../public/assets/scriptoria/profile-avatars/collage-30/manifest.json';
import { PROFILE_AVATAR_ASSETS, profileAvatarAssetForReward, canonicalAvatarRewards } from './profile-avatar-assets.catalog';
import policy from '../../../tools/validation/fixtures/avatar-catalog-policy.json';

describe('profile avatar asset catalog', () => {
  it('registers the base and seasonal avatars with valid PNG files', async () => {
    expect(PROFILE_AVATAR_ASSETS).toHaveLength(38);
    expect(new Set(PROFILE_AVATAR_ASSETS.map(asset => asset.id)).size).toBe(38);
    for (const asset of PROFILE_AVATAR_ASSETS) expect(asset.src).toMatch(/\.png$/u);
    const base = PROFILE_AVATAR_ASSETS.filter(asset => !asset.event);
    expect(base).toHaveLength(30);
    for (const asset of PROFILE_AVATAR_ASSETS) {
      const path = resolve(process.cwd(), 'public', asset.src.replace(/^\//u, ''));
      expect(existsSync(path), asset.src).toBe(true);
      expect(statSync(path).size, asset.src).toBeGreaterThan(0);
      expect(readFileSync(path).subarray(0, 8), asset.src).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const image = await sharp(path).metadata();
      expect(image.width, asset.src).toBeLessThanOrEqual(512);
      expect(image.height, asset.src).toBeLessThanOrEqual(512);
    }
  });

  it('resolves existing ICON tokens to visual avatars', () => {
    expect(profileAvatarAssetForReward('quill')?.id).toBe('avatar-01-escritora');
    expect(profileAvatarAssetForReward('moon')?.id).toBe('avatar-26-lunar');
    expect(profileAvatarAssetForReward('seed_i')?.id).toBe('avatar-30-hechicito');
  });

  it('keeps the generated manifest and runtime catalog aligned', () => {
    expect(manifest.items).toHaveLength(PROFILE_AVATAR_ASSETS.length);
  });

  it('resolves every primary and historical reward to its actual portrait', () => {
    for (const row of policy) {
      expect(profileAvatarAssetForReward(row.assetId, row.key, row.name)?.id, row.key).toBe(row.assetId);
    }
    expect(profileAvatarAssetForReward('constellation')?.id).toBe('avatar-29-explorador');
    expect(profileAvatarAssetForReward('shield_i')?.id).toBe('avatar-23-caballero');
    expect(profileAvatarAssetForReward('candle')?.id).toBe('avatar-03-folio');
    expect(profileAvatarAssetForReward('compass_i')?.id).toBe('avatar-07-viajero');
  });

  it('prefers exact keys before fuzzy tokens and never matches unrelated substrings', () => {
    expect(profileAvatarAssetForReward('unrecognized_key_suffix', 'icon_shield_i')?.id).toBe('avatar-23-caballero');
    expect(profileAvatarAssetForReward('monkey')).toBeNull();
    expect(profileAvatarAssetForReward('unknown_avatar')).toBeNull();
  });

  it('balances unique portraits 50/50, including the seasonal set', () => {
    const primary = policy.filter(row => !row.aliasOf);
    expect(new Set(primary.map(row => row.assetId)).size).toBe(38);
    expect(primary.filter(row => row.rule === 'TINTA')).toHaveLength(19);
    expect(primary.filter(row => row.rule === 'LEVEL' || row.rule === 'ACHIEVEMENT')).toHaveLength(19);
    for (const [event, count] of [[null, 15], ['HALLOWEEN', 4]] as const) {
      expect(primary.filter(row => row.event === event && row.rule === 'TINTA')).toHaveLength(count);
      expect(primary.filter(row => row.event === event && row.rule !== 'TINTA')).toHaveLength(count);
    }
    expect(primary.some(row => row.rule === 'LEVEL' && row.value < 6)).toBe(false);
  });

  const rewards = policy.map(row => ({id: row.key, key: row.key, kind: 'ICON', name: row.name,
    config: {token: row.assetId, ...(row.aliasOf ? {avatarAliasOf: row.aliasOf} : {})} as Record<string, unknown>}));

  it('renders one card per portrait and retains the actual purchased legacy ID', () => {
    const selected = canonicalAvatarRewards(rewards, new Set(['icon_feather']), 'icon_feather');
    expect(selected).toHaveLength(38);
    expect(selected.some(row => row.id === 'icon_feather')).toBe(true);
    expect(selected.some(row => row.id === 'icon_quill')).toBe(false);
    expect(selected.some(row => row.id === 'avatar_starter_escritora')).toBe(false);
  });

  it('does not treat an unowned equipped ID as ownership and leaves other categories intact', () => {
    const other = {...rewards[0], id: 'theme-test', kind: 'THEME'};
    const selected = canonicalAvatarRewards([...rewards, other], new Set(), 'icon_feather');
    expect(selected).toHaveLength(39);
    expect(selected.some(row => row.id === 'icon_quill')).toBe(true);
    expect(selected.some(row => row.id === 'icon_feather')).toBe(false);
    expect(selected.at(-1)).toBe(other);
  });
});
