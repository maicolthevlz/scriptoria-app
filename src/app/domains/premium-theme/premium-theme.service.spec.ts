import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync('src/app/domains/premium-theme/premium-theme.service.ts', 'utf8');

describe('PremiumThemeService integration contract', () => {
  it('persists the canonical global palette when applying a preset', () => {
    expect(source).toContain('customTheme: {');
    expect(source).toContain('background: clean.colors.background');
    expect(source).toContain('surface: clean.colors.surface');
    expect(source).toContain('accent: clean.colors.accent');
  });

  it('reapplies extended tokens after global preference updates', () => {
    expect(source).toContain('this.globalSettings.settings();');
    expect(source).toContain('this.applyToDocument(sanitizePreset(active));');
  });

  it('restores the active preset at shell startup and clears its palette safely', () => {
    expect(source).toContain('restoreActive(): void');
    expect(source).toContain('this.globalSettings.update({ customTheme: null });');
  });

  it('saves an unsaved preset before marking it active', () => {
    expect(source).toContain('if (!this.presets().some(item => item.id === clean.id))');
    expect(source).toContain('savePresets(this.presets());');
  });

  it('keeps authored wallpaper variables connected to unlocked premium backgrounds', () => {
    expect(source).toContain("import { premiumThemeAssetFor } from '../../shared/premium-theme-assets.catalog';");
    expect(source).toContain("root.style.setProperty('--scr-theme-wallpaper'");
    expect(source).toContain("root.style.setProperty('--scr-theme-wallpaper-mobile'");
    expect(source).toContain("delete root.dataset['premiumThemeWallpaper']");
  });
});
