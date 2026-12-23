import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { CARD_BACKGROUND_ASSETS, cardBackgroundAssetById, cardBackgroundAssetForReward } from './card-background-assets.catalog';

describe('CARD_BACKGROUND_ASSETS', () => {
  it('registers the base and seasonal horizontal cover files', () => {
    expect(CARD_BACKGROUND_ASSETS).toHaveLength(19);
    for (const asset of CARD_BACKGROUND_ASSETS) {
      expect(asset.src).toMatch(/^\/assets\/scriptoria\/(card-backgrounds\/[^/]+|halloween\/card-backgrounds\/[^/]+)\.webp$/u);
      expect(existsSync(resolve(process.cwd(), 'public', asset.src.slice(1)))).toBe(true);
    }
  });

  it('maps existing profile background tokens to real imagery', () => {
    expect(cardBackgroundAssetForReward('nebula')?.id).toBe('cosmico-etereo');
    expect(cardBackgroundAssetForReward('library')?.id).toBe('biblioteca-encantada');
    expect(cardBackgroundAssetForReward('neon')?.id).toBe('comic-sci-fi');
    expect(cardBackgroundAssetForReward('forest')?.id).toBe('bosque-de-tinta');
    expect(cardBackgroundAssetForReward('parchment')?.id).toBe('dark-academia');
  });

  it('resolves persisted card selections only from the typed catalog', () => {
    expect(cardBackgroundAssetById('cosmico-mistico')?.name).toBe('Cosmico mistico');
    expect(cardBackgroundAssetById('pixel-fantasy')?.src).toContain('02-pixel-fantasy.webp');
    expect(cardBackgroundAssetById('unknown-background')).toBeNull();
  });

  it('keeps the requested visual families selectable for the profile hero', () => {
    for (const id of ['cosmico-mistico', 'pixel-nocturno', 'kawaii-pastel', 'comic-neo-noir', 'bosque-de-tinta']) {
      expect(cardBackgroundAssetById(id)?.src).toMatch(/^\/assets\/scriptoria\/card-backgrounds\/\d{2}-.+\.webp$/u);
    }
  });

  it('keeps the public manifest in sync with the typed catalog', () => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/assets/scriptoria/card-backgrounds/manifest.json'), 'utf8')) as { items: unknown[] };
    expect(manifest.items).toHaveLength(CARD_BACKGROUND_ASSETS.length);
  });
});
