import {uiText} from '../../shared/i18n/ui-locale';
import type { EditorFontPreference } from '../settings/global-settings.models';

export interface PremiumThemeColors {
  background: string;
  surface: string;
  accent: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  highlight: string;
}

export interface PremiumThemeBackground {
  type: 'solid' | 'gradient' | 'unlocked';
  value: string;
}

export interface PremiumThemeParticles {
  enabled: boolean;
  intensity: 'low' | 'medium' | 'high';
}

export interface PremiumThemeSounds {
  enabled: boolean;
  volume: number;
}

export interface PremiumThemePreset {
  id: string;
  name: string;
  userId?: string;
  colors: PremiumThemeColors;
  font: EditorFontPreference;
  background: PremiumThemeBackground | null;
  particles: PremiumThemeParticles;
  sounds: PremiumThemeSounds;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_PREMIUM_COLORS: PremiumThemeColors = {
  background: '#14120f',
  surface: '#1c1915',
  accent: '#b85c34',
  textPrimary: '#ede7dd',
  textSecondary: '#b3a998',
  border: 'rgba(240, 232, 220, .08)',
  highlight: 'rgba(184, 92, 52, .22)',
};

export const PREMIUM_THEME_PROPERTIES = [
  '--scr-text-primary',
  '--scr-text-secondary',
  '--scr-highlight',
  '--scr-premium-border',
  '--scr-premium-bg',
  '--scr-premium-surface',
  '--scr-premium-accent',
] as const;

export function defaultPreset(name: string): PremiumThemePreset {
  return {
    id: crypto.randomUUID(),
    name,
    colors: { ...DEFAULT_PREMIUM_COLORS },
    font: 'serif',
    background: null,
    particles: { enabled: false, intensity: 'medium' },
    sounds: { enabled: false, volume: 50 },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

export function isRgbaColor(value: string): boolean {
  return /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*(?:0(?:\.\d+)?|\.\d+|1(?:\.0+)?)\s*\)$/i.test(value);
}

export function isValidColor(value: string): boolean {
  return isHexColor(value) || isRgbaColor(value);
}

export const INTENSITY_OPTIONS: readonly { value: 'low' | 'medium' | 'high'; label: string }[] = [
  { value: 'low', get label(){return uiText("Baja");} },
  { value: 'medium', get label(){return uiText("Media");} },
  { value: 'high', get label(){return uiText("Alta");} },
];

export const FONT_OPTIONS: readonly { value: EditorFontPreference; label: string }[] = [
  { value: 'serif', get label(){return uiText("Serif editorial");} },
  { value: 'sans', get label(){return uiText("Sans moderna");} },
  { value: 'mono', get label(){return uiText("Monoespaciada");} },
];

const STORAGE_KEY = 'scriptoria.premium-theme-presets.v1';
const ACTIVE_PRESET_KEY = 'scriptoria.premium-theme-active.v1';

export function loadPresets(): PremiumThemePreset[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((p: unknown): p is PremiumThemePreset => {
      if (!p || typeof p !== 'object') return false;
      const preset = p as Record<string, unknown>;
      return typeof preset['id'] === 'string' && typeof preset['name'] === 'string';
    });
  } catch {
    return [];
  }
}

export function savePresets(presets: PremiumThemePreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
  }
}

export function loadActivePresetId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PRESET_KEY);
  } catch {
    return null;
  }
}

export function saveActivePresetId(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(ACTIVE_PRESET_KEY);
    else localStorage.setItem(ACTIVE_PRESET_KEY, id);
  } catch {
  }
}

export const PREMIUM_TEXT_PROPERTIES = [
  '--scr-text-primary',
  '--scr-text-secondary',
] as const;

export const PREMIUM_DECORATION_PROPERTIES = [
  '--scr-premium-border',
  '--scr-premium-highlight',
] as const;

export const ALL_PREMIUM_EXTRA_PROPERTIES = [
  ...PREMIUM_TEXT_PROPERTIES,
  ...PREMIUM_DECORATION_PROPERTIES,
] as const;

export interface ContrastWarning {
  type: 'text-primary' | 'text-secondary';
  ratio: number;
  minimum: number;
  message: string;
}

/** Luminancia relativa WCAG para un hex `#rrggbb`. Cualquier otra cosa → negro. */
export function relativeLuminance(hex: string): number {
  const rgb = isHexColor(hex)
    ? hex.slice(1).match(/.{2}/g)?.map(v => Number.parseInt(v, 16)) ?? [0, 0, 0]
    : [0, 0, 0];
  const [r, g, b] = rgb.map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** Ratio de contraste WCAG entre dos hex. No inventa precisión: 2 decimales fuera. */
export function contrastRatio(first: string, second: string): number {
  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second));
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second));
  return (lighter + 0.05) / (darker + 0.05);
}

/** Mezcla dos hex; misma aritmética que el theme engine para derivados coherentes. */
export function mixHex(source: string, target: string, targetWeight: number): string {
  const fallback = [109, 74, 255];
  const from = isHexColor(source)
    ? source.slice(1).match(/.{2}/g)?.map(v => Number.parseInt(v, 16)) ?? fallback
    : fallback;
  const to = isHexColor(target)
    ? target.slice(1).match(/.{2}/g)?.map(v => Number.parseInt(v, 16)) ?? [255, 255, 255]
    : [255, 255, 255];
  const mixed = from.map((value, index) =>
    Math.round(value * (1 - targetWeight) + (to[index] ?? 255) * targetWeight));
  return `#${mixed.map(value => value.toString(16).padStart(2, '0')).join('')}`;
}

/** Valor seguro para `<input type="color">`, que solo acepta `#rrggbb`. */
export function hexForColorInput(value: string, fallback = '#000000'): string {
  return isHexColor(value) ? value : fallback;
}

/** Validación mínima de accesibilidad: texto principal sobre fondo y superficies. */
export function contrastWarnings(colors: PremiumThemeColors): ContrastWarning[] {
  const warnings: ContrastWarning[] = [];
  if (isHexColor(colors.textPrimary) && isHexColor(colors.background)) {
    const ratio = contrastRatio(colors.textPrimary, colors.background);
    if (ratio < 4.5) {
      warnings.push({
        type: 'text-primary',
        ratio: Math.round(ratio * 100) / 100,
        minimum: 4.5,
        message: `El texto principal sobre el fondo tiene contraste insuficiente (${ratio.toFixed(2)}). Mínimo 4.5.`,
      });
    }
  }
  if (isHexColor(colors.textPrimary) && isHexColor(colors.surface)) {
    const ratio = contrastRatio(colors.textPrimary, colors.surface);
    if (ratio < 4.5) {
      warnings.push({
        type: 'text-secondary',
        ratio: Math.round(ratio * 100) / 100,
        minimum: 4.5,
        message: `El texto sobre superficies tiene contraste insuficiente (${ratio.toFixed(2)}). Mínimo 4.5.`,
      });
    }
  }
  return warnings;
}

/**
 * Garantiza un fondo editable no nulo para el formulario.
 * No cambia el contrato: el preset guardado puede seguir con `background: null`
 * (sin override); esto es solo para no enlazar `ngModel` contra `null`.
 */
export function editableBackground(preset: PremiumThemePreset): PremiumThemeBackground {
  if (!preset.background) {
    preset.background = { type: 'solid', value: preset.colors.background };
  }
  return preset.background;
}