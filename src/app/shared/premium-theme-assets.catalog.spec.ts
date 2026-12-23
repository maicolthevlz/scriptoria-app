import { describe, expect, it } from 'vitest';

import {
  PREMIUM_NAV_ICON_KEYS,
  PREMIUM_THEME_ASSETS,
  PREMIUM_THEME_TOKENS,
  premiumThemeAssetFor,
  premiumThemeIconSource,
} from './premium-theme-assets.catalog';

describe('catálogo de recursos Premium', () => {
  it('declara los cuatro temas y diez destinos de navegación', () => {
    expect(PREMIUM_THEME_TOKENS).toHaveLength(4);
    expect(PREMIUM_NAV_ICON_KEYS).toHaveLength(10);
    for (const token of PREMIUM_THEME_TOKENS) {
      const assets = PREMIUM_THEME_ASSETS[token];
      expect(assets.wallpaper.src).toContain(`/themes/premium/${token}/`);
      expect(Object.keys(assets.icons.sources)).toHaveLength(10);
      expect(assets.status).toBe('ready');
      expect(assets.wallpaper.available).toBe(true);
      expect(assets.icons.available).toBe(true);
    }
  });

  it('resuelve recursos publicados y conserva el fallback para tokens inválidos', () => {
    expect(premiumThemeAssetFor('not-a-theme')).toBeNull();
    expect(premiumThemeIconSource('aurora_vellum', 'home')).toBe(
      '/assets/scriptoria/themes/premium/aurora_vellum/icons/home.png',
    );
    expect(premiumThemeAssetFor('eclipse_codex')?.wallpaper.available).toBe(true);
  });

  it('publica una variante móvil para cada wallpaper y mantiene rutas internas', () => {
    for (const token of PREMIUM_THEME_TOKENS) {
      const wallpaper = PREMIUM_THEME_ASSETS[token].wallpaper;
      expect(wallpaper.mobileSrc).toContain(`/themes/premium/${token}/wallpaper-mobile.webp`);
      expect(wallpaper.src.startsWith('/assets/')).toBe(true);
      expect(wallpaper.mobileSrc.startsWith('/assets/')).toBe(true);
    }
  });
});
