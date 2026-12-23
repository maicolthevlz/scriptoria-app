import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  contrastWarnings,
  DEFAULT_PREMIUM_COLORS,
  defaultPreset,
  editableBackground,
  hexForColorInput,
  isHexColor,
  isRgbaColor,
  isValidColor,
  mixHex,
  relativeLuminance,
} from './premium-theme.models';

describe('premium-theme models', () => {
  it('creates a safe default preset without CSS/JS/HTML freedom', () => {
    const preset = defaultPreset('Mi tema nocturno');
    expect(preset.name).toBe('Mi tema nocturno');
    expect(preset.colors).toEqual(DEFAULT_PREMIUM_COLORS);
    expect(preset.font).toBe('serif');
    expect(preset.background).toBeNull();
    expect(preset.particles).toEqual({ enabled: false, intensity: 'medium' });
    expect(preset.sounds).toEqual({ enabled: false, volume: 50 });
  });

  it('validates only safe color tokens', () => {
    expect(isHexColor('#b85c34')).toBe(true);
    expect(isHexColor('red')).toBe(false);
    expect(isHexColor('#fff')).toBe(false);
    expect(isRgbaColor('rgba(240, 232, 220, 0.08)')).toBe(true);
    expect(isRgbaColor('rgba(240, 232, 220, .08)')).toBe(true);
    expect(isRgbaColor('rgba(10, 20, 30, 1)')).toBe(true);
    expect(isRgbaColor('rgba(10, 20, 30, 1.0)')).toBe(true);
    expect(isRgbaColor('rgba(10, 20, 30, 0)')).toBe(true);
    expect(isRgbaColor('rgba(10, 20, 30, 0.5)')).toBe(true);
    expect(isRgbaColor('rgba(1,2,3)')).toBe(false);
    expect(isRgbaColor('rgba(1, 2, 3, 2)')).toBe(false);
    expect(isRgbaColor('rgba(1, 2, 3, 1.5)')).toBe(false);
    expect(isRgbaColor('rgba(1, 2, 3, -0.5)')).toBe(false);
    expect(isRgbaColor('rgba(1, 2, 3,)')).toBe(false);
    expect(isRgbaColor('red')).toBe(false);
    expect(isValidColor('#b85c34')).toBe(true);
    expect(isValidColor('rgba(184, 92, 52, .22)')).toBe(true);
    expect(isValidColor('expression(alert(1))')).toBe(false);
  });

  it('measures WCAG contrast without inventing precision', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 2);
    expect(relativeLuminance('not-a-color')).toBe(0);
  });

  it('warns on insufficient text contrast and stays silent on the default palette', () => {
    expect(contrastWarnings(DEFAULT_PREMIUM_COLORS)).toEqual([]);
    const warnings = contrastWarnings({
      ...DEFAULT_PREMIUM_COLORS,
      textPrimary: '#14120f',
    });
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0].minimum).toBe(4.5);
  });

  it('mixes hex colors for theme derivatives', () => {
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('invalid', '#ffffff', 0.5)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('gives color inputs a safe hex fallback for rgba tokens', () => {
    expect(hexForColorInput('#b85c34')).toBe('#b85c34');
    expect(hexForColorInput('rgba(240, 232, 220, .08)', '#14120f')).toBe('#14120f');
  });

  it('guarantees a non-null editable background without changing stored nulls', () => {
    const preset = defaultPreset('x');
    expect(preset.background).toBeNull();
    const bg = editableBackground(preset);
    expect(bg.type).toBe('solid');
    expect(bg.value).toBe(preset.colors.background);
  });
});
