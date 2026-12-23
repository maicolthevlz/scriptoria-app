import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

import { describe, expect, it } from 'vitest';

import { MASCOT_IDENTITIES } from './mascot.models';
import { MASCOT_VISUALS, MASCOT_VISUAL_VARIANTS } from './mascot-visuals.catalog';
import { pickAmbientMascotVariant } from './mascot.service';

describe('official mascot visuals', () => {
  it('ships every requested variant at two mobile sizes for both companions', () => {
    expect(MASCOT_VISUAL_VARIANTS).toHaveLength(14);
    for (const [mascot, variants] of Object.entries(MASCOT_VISUALS)) {
      expect(Object.keys(variants)).toEqual([...MASCOT_VISUAL_VARIANTS]);
      for (const variant of MASCOT_VISUAL_VARIANTS) {
        const asset = variants[variant];
        expect(asset.src).toContain(`/official/mascots/${mascot.toLowerCase()}/160/${variant}.webp`);
        expect(asset.srcset).toContain('160w');
        expect(asset.srcset).toContain('320w');
        for (const source of asset.srcset.split(', ')) {
          const publicUrl = source.split(' ')[0]!;
          const file = resolve(process.cwd(), `public${publicUrl}`);
          expect(existsSync(file), file).toBe(true);
          expect(statSync(file).size, file).toBeLessThan(35_000);
        }
      }
    }
  });

  it('keeps responsive poses transparent, correctly sized and distinct', async () => {
    for (const [mascot, variants] of Object.entries(MASCOT_VISUALS)) {
      const poseHashes = new Set<string>();
      for (const variant of MASCOT_VISUAL_VARIANTS) {
        for (const size of [160, 320] as const) {
          const file = resolve(process.cwd(), `public/assets/scriptoria/official/mascots/${mascot.toLowerCase()}/${size}/${variant}.webp`);
          const metadata = await sharp(file).metadata();
          expect(metadata.width, file).toBe(size);
          expect(metadata.height, file).toBe(size);
          expect(metadata.hasAlpha, file).toBe(true);
        }

        const file = resolve(process.cwd(), `public/assets/scriptoria/official/mascots/${mascot.toLowerCase()}/320/${variant}.webp`);
        const digest = readFileSync(file).toString('base64');
        expect(poseHashes.has(digest), `${mascot}/${variant} duplicates another pose`).toBe(false);
        poseHashes.add(digest);
      }
    }
  });

  it('keeps transparent PNG exports and SVG masters inside the project', () => {
    for (const mascot of ['luma', 'folio']) {
      for (const variant of MASCOT_VISUAL_VARIANTS) {
        const pngFile = resolve(process.cwd(), `src/assets/official/mascots/${mascot}/exports/png/${variant}.png`);
        const svgFile = resolve(process.cwd(), `src/assets/official/mascots/${mascot}/masters/${variant}.svg`);
        expect(existsSync(pngFile), pngFile).toBe(true);
        expect(existsSync(svgFile), svgFile).toBe(true);
        const png = readFileSync(pngFile);
        expect(png[25], `${pngFile} PNG color type`).toBe(6);
        expect(readFileSync(svgFile, 'utf8')).toContain('<svg');
      }
    }
  });

  it('defines Folio as the approved turtle rather than the retired placeholder', () => {
    expect(MASCOT_IDENTITIES.FOLIO.species).toContain('Tortuga');
    expect(MASCOT_IDENTITIES.FOLIO.personality).not.toContain('escamas');
  });

  it('keeps variants, responsive loading and accessories in the shared renderer', () => {
    const component = readFileSync(resolve(process.cwd(), 'src/app/domains/mascots/mascot-avatar.component.ts'), 'utf8');
    expect(component).toContain("'egg-closed'");
    expect(component).toContain('[attr.srcset]="visual().srcset"');
    expect(component).toContain('loading="lazy"');
    expect(component).toContain('class="accessory-layer"');
    expect(component).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('chooses restrained contextual reactions without repeating the current pose', () => {
    expect(pickAmbientMascotVariant('LUMA', 'happy', 12, 0)).not.toBe('happy');
    expect(pickAmbientMascotVariant('FOLIO', 'thinking', 12, .99)).not.toBe('thinking');
    expect(['sleepy', 'thinking', 'idle-front', 'wave']).toContain(
      pickAmbientMascotVariant('LUMA', 'happy', 23, 0),
    );
  });
});
