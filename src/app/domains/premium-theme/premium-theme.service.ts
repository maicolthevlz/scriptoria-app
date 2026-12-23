import { effect, inject, Injectable, signal, computed } from '@angular/core';

import { GlobalSettingsService } from '../settings/global-settings.service';
import { EntitlementsService } from '../monetization/entitlements.service';
import { RewardPersonalizationService } from '../gamification/reward-personalization.service';
import { SessionService } from '../../core/services';
import { SoundService } from '../../shared/sound/sound.service';
import type { PremiumThemeColors, PremiumThemePreset } from './premium-theme.models';
import {
  ALL_PREMIUM_EXTRA_PROPERTIES,
  DEFAULT_PREMIUM_COLORS,
  contrastWarnings,
  defaultPreset,
  editableBackground,
  isHexColor,
  isValidColor,
  loadActivePresetId,
  loadPresets,
  mixHex,
  saveActivePresetId,
  savePresets,
  type ContrastWarning,
} from './premium-theme.models';
import { premiumThemeAssetFor } from '../../shared/premium-theme-assets.catalog';

const PREMIUM_BASE_PROPERTIES = [
  '--scr-bg',
  '--scr-surface',
  '--scr-panel-bg',
  '--scr-accent',
  '--scr-primary',
  '--scr-highlight',
  '--scr-border',
  '--scr-surface-soft',
  '--scr-accent-hover',
  '--scr-accent-quiet',
  '--scr-accent-contrast',
] as const;

const ALL_PREMIUM_PROPERTIES = [
  ...PREMIUM_BASE_PROPERTIES,
  ...ALL_PREMIUM_EXTRA_PROPERTIES,
] as const;

/**
 * Creador de temas Premium.
 *
 * No sustituye el theme engine: escribe las mismas custom properties que ya
 * usa `GlobalSettingsService.applyToDocument` más las de texto/highlight del
 * preset, y delega fuente/sonido/intensidad a `GlobalSettings` (persistencia
 * local + Supabase ya existentes). Fondos desbloqueados y sonidos se consumen
 * en solo lectura; no se equipa nada ni se crea ningún motor nuevo.
 */
@Injectable({ providedIn: 'root' })
export class PremiumThemeService {
  private readonly globalSettings = inject(GlobalSettingsService);
  private readonly entitlements = inject(EntitlementsService);
  private readonly personalization = inject(RewardPersonalizationService);
  private readonly session = inject(SessionService);
  private readonly sound = inject(SoundService);

  readonly presets = signal<PremiumThemePreset[]>([]);
  readonly editing = signal<PremiumThemePreset | null>(null);
  readonly activePresetId = signal<string | null>(loadActivePresetId());
  readonly isPremium = computed(() => this.entitlements.isSupporter());

  readonly activePreset = computed(() => {
    const id = this.activePresetId();
    return id ? this.presets().find(p => p.id === id) ?? null : null;
  });

  readonly anyPreset = computed(() => this.presets().length > 0);

  /** Restaura el preset persistido cuando el shell se crea, sin navegar a
   * esta pantalla. La comprobaciÃ³n de entitlement se repite en el efecto del
   * constructor cuando la sesiÃ³n termina de resolver. */
  restoreActive(): void {
    const active = this.activePreset();
    if (active && this.entitlements.isSupporter()) this.applyToDocument(sanitizePreset(active));
  }

  constructor() {
    this.presets.set(loadPresets());

    const savedId = this.activePresetId();
    if (savedId && !this.presets().some(p => p.id === savedId)) {
      this.activePresetId.set(null);
      saveActivePresetId(null);
    }

    // Al perder Premium se retiran los overrides pero los presets se conservan
    // y los ajustes globales del usuario no se tocan. El `resolved()` evita
    // limpiar el tema activo durante la ventana de verificación al arrancar.
    effect(() => {
      const resolved = this.entitlements.resolved();
      const supporter = this.entitlements.isSupporter();
      // Re-run after any global preference changes. GlobalSettingsService
      // reapplies base tokens when saving preferences, so the extended preset
      // tokens must be restored afterwards.
      this.globalSettings.settings();
      const active = this.activePreset();

      if (resolved && supporter && active) {
        this.applyToDocument(sanitizePreset(active));
      }

      // Retire the active palette when Premium expires. Presets remain saved,
      // but the global custom palette must not survive without entitlement.
      if (resolved && !supporter && this.activePresetId()) {
        this.cleanupDocument();
        // Expiry suspends rendering, never the writer's saved palette or
        // selection. GlobalSettings already gates custom colors by Premium.
        // Only an explicit clear/delete action may erase these preferences.
        this.globalSettings.reapplyToDocument();
      }
    });
  }

  /* ─── CRUD ───────────────────────────────────────────── */

  create(name: string): PremiumThemePreset {
    const preset = defaultPreset(sanitizeName(name));
    preset.userId = this.session.user()?.id ?? undefined;
    this.presets.update(p => [...p, preset]);
    savePresets(this.presets());
    return preset;
  }

  save(preset: PremiumThemePreset): void {
    const clean = sanitizePreset(preset);
    clean.updatedAt = new Date().toISOString();
    this.presets.update(p => p.map(pp => pp.id === clean.id ? clean : pp));
    savePresets(this.presets());
    if (this.editing()?.id === clean.id) this.editing.set(clean);
  }

  delete(id: string): void {
    this.presets.update(p => p.filter(pp => pp.id !== id));
    savePresets(this.presets());
    if (this.activePresetId() === id) {
      this.cleanupDocument();
      this.activePresetId.set(null);
      saveActivePresetId(null);
    }
    if (this.editing()?.id === id) this.editing.set(null);
  }

  duplicate(id: string): PremiumThemePreset | null {
    const original = this.presets().find(p => p.id === id);
    if (!original) return null;
    const copy = JSON.parse(JSON.stringify(original)) as PremiumThemePreset;
    copy.id = crypto.randomUUID();
    copy.name = sanitizeName(`${original.name} (copia)`);
    copy.userId = this.session.user()?.id ?? copy.userId;
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = copy.createdAt;
    this.presets.update(p => [...p, copy]);
    savePresets(this.presets());
    return copy;
  }

  rename(id: string, name: string): void {
    const clean = sanitizeName(name);
    if (!clean) return;
    this.presets.update(p => p.map(pp =>
      pp.id === id ? { ...pp, name: clean, updatedAt: new Date().toISOString() } : pp,
    ));
    savePresets(this.presets());
  }

  /* ─── APPLICATION ────────────────────────────────────── */

  apply(preset: PremiumThemePreset): void {
    if (!this.entitlements.isSupporter()) return;
    if (typeof document === 'undefined') return;

    const clean = sanitizePreset(preset);
    // Applying an unsaved preset must still be recoverable after reload.
    if (!this.presets().some(item => item.id === clean.id)) {
      this.presets.update(items => [...items, clean]);
      savePresets(this.presets());
    }

    this.globalSettings.update({
      editorFont: clean.font,
      soundEffects: clean.sounds.enabled,
      soundEffectsVolume: clean.sounds.volume,
      backgroundIntensity: clean.particles.enabled ? clean.particles.intensity : 'low',
      customTheme: {
        background: clean.colors.background,
        surface: clean.colors.surface,
        accent: clean.colors.accent,
      },
    });

    this.activePresetId.set(clean.id);
    saveActivePresetId(clean.id);
    // update() reapplies the base palette; restore extended preset tokens.
    this.applyToDocument(clean);
  }

  /**
   * Retira el tema premium sin tocar los ajustes globales del usuario:
   * la fuente, el sonido y la intensidad elegidos al aplicar se quedan como
   * cualquier otro cambio de ajustes (no destructivo).
   */
  clear(): void {
    this.globalSettings.update({ customTheme: null });
    this.cleanupDocument();
    this.activePresetId.set(null);
    saveActivePresetId(null);
    this.globalSettings.reapplyToDocument();
  }

  /* ─── EDITING ────────────────────────────────────────── */

  startNew(name?: string): PremiumThemePreset {
    const preset = defaultPreset(sanitizeName(name ?? 'Mi tema') || 'Mi tema');
    preset.userId = this.session.user()?.id ?? undefined;
    editableBackground(preset);
    this.editing.set(preset);
    return preset;
  }

  startEdit(id: string): void {
    const preset = this.presets().find(p => p.id === id);
    if (preset) {
      const copy = JSON.parse(JSON.stringify(preset)) as PremiumThemePreset;
      editableBackground(copy);
      this.editing.set(copy);
    }
  }

  clearEditing(): void {
    this.editing.set(null);
  }

  /* ─── READ-ONLY INTEGRATIONS ─────────────────────────── */

  /**
   * Fondos realmente desbloqueados por el usuario.
   *
   * Lee la biblioteca existente (`definitions` + `unlockedIds`, el mismo par
   * que usa `randomThemePool`): solo recompensas `PROFILE_BACKGROUND`
   * desbloqueadas y con token presente en `BACKGROUND_CATALOG`. Sin
   * biblioteca (sesión cerrada / aún cargando) devuelve vacío. No otorga,
   * equipa ni modifica nada.
   */
  unlockedBackgrounds(): ReadonlyArray<{ token: string; concept: string }> {
    const library = this.personalization.library();
    if (!library) return [];
    const unlocked = this.personalization.unlockedIds();
    const seen = new Set<string>();
    const out: { token: string; concept: string }[] = [];
    for (const definition of library.definitions) {
      if (definition.kind !== 'PROFILE_BACKGROUND' || !unlocked.has(definition.id)) continue;
      const token = typeof definition.config['token'] === 'string' ? definition.config['token'] : '';
      if (!token || seen.has(token)) continue;
      const info = this.personalization.backgroundCatalogInfo(token);
      if (!info) continue;
      seen.add(token);
      out.push({ token, concept: info.concept });
    }
    return out;
  }

  /** Prueba de sonido con gesto explícito; respeta los ajustes globales. */
  previewSound(): void {
    if (!this.entitlements.isSupporter()) return;
    this.sound.play('preview');
  }

  /* ─── CONTRAST VALIDATION ────────────────────────────── */

  validateContrast(colors: PremiumThemeColors): ContrastWarning[] {
    return contrastWarnings(colors);
  }

  /* ─── PRIVATE ────────────────────────────────────────── */

  private applyToDocument(preset: PremiumThemePreset): void {
    const root = document.documentElement;
    const { colors, background } = preset;

    root.style.setProperty('--scr-bg', colors.background);
    root.style.setProperty('--scr-surface', colors.surface);
    root.style.setProperty('--scr-panel-bg', colors.surface);
    root.style.setProperty('--scr-surface-soft', mixHex(colors.surface, colors.background, 0.4));
    root.style.setProperty('--scr-border', colors.border);
    root.style.setProperty('--scr-accent', colors.accent);
    root.style.setProperty('--scr-primary', colors.accent);
    root.style.setProperty('--scr-accent-hover', mixHex(colors.accent, '#ffffff', 0.14));
    root.style.setProperty('--scr-accent-quiet', mixHex(colors.accent, colors.background, 0.55));
    root.style.setProperty('--scr-accent-contrast', mixHex(colors.accent, '#ffffff', 0.44));
    root.style.setProperty('--scr-highlight', colors.highlight);
    root.style.setProperty('--scr-text-primary', colors.textPrimary);
    root.style.setProperty('--scr-text-secondary', colors.textSecondary);

    root.style.removeProperty('--scr-premium-bg-override');
    root.style.removeProperty('--scr-theme-wallpaper');
    root.style.removeProperty('--scr-theme-wallpaper-mobile');
    root.style.removeProperty('--scr-theme-wallpaper-overlay');
    delete root.dataset['premiumBackground'];
    delete root.dataset['premiumThemeWallpaper'];
    if (background?.type === 'solid' && isHexColor(background.value)) {
      root.style.setProperty('--scr-premium-bg-override', background.value);
      root.style.setProperty('--scr-bg', background.value);
    } else if (background?.type === 'gradient' && isSafeGradient(background.value)) {
      root.style.setProperty('--scr-premium-bg-override', background.value);
      root.style.setProperty('--scr-bg', background.value);
    } else if (background?.type === 'unlocked') {
      // Solo tokens desbloqueados *ahora*: una recompensa temporal vencida
      // se omite (sin override) aunque el preset guarde su token.
      const unlocked = new Set(this.unlockedBackgrounds().map(entry => entry.token));
      const surface = unlocked.has(background.value)
        ? this.personalization.backgroundCatalogInfo(background.value)?.surface
        : undefined;
      if (surface) {
        root.style.setProperty('--scr-premium-bg-override', surface);
        root.style.setProperty('--scr-bg', surface);
        root.dataset['premiumBackground'] = background.value;
      }

      // A premium theme may point at one of the authored wallpaper bundles.
      // Keep the palette/background contract intact, but expose the image
      // through the same variables consumed by the global atmosphere layer.
      const wallpaper = premiumThemeAssetFor(background.value);
      if (wallpaper?.wallpaper.available) {
        root.style.setProperty('--scr-theme-wallpaper', `url("${wallpaper.wallpaper.src}")`);
        root.style.setProperty('--scr-theme-wallpaper-mobile', `url("${wallpaper.wallpaper.mobileSrc}")`);
        root.style.setProperty('--scr-theme-wallpaper-overlay', 'rgba(4, 6, 12, .42)');
        root.dataset['premiumThemeWallpaper'] = wallpaper.token;
      }
    }

    root.dataset['premiumTheme'] = 'active';
  }

  private cleanupDocument(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    for (const property of ALL_PREMIUM_PROPERTIES) {
      root.style.removeProperty(property);
    }
    root.style.removeProperty('--scr-premium-bg-override');
    root.style.removeProperty('--scr-theme-wallpaper');
    root.style.removeProperty('--scr-theme-wallpaper-mobile');
    root.style.removeProperty('--scr-theme-wallpaper-overlay');
    delete root.dataset['premiumTheme'];
    delete root.dataset['premiumBackground'];
    delete root.dataset['premiumThemeWallpaper'];
  }
}

function sanitizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, 60);
}

/** Sanea un preset sin CSS/JS/HTML libre: solo tokens validados del modelo. */
function sanitizePreset(preset: PremiumThemePreset): PremiumThemePreset {
  const colors = { ...DEFAULT_PREMIUM_COLORS };
  for (const key of Object.keys(colors) as (keyof PremiumThemeColors)[]) {
    const value = preset.colors?.[key];
    if (typeof value === 'string' && isValidColor(value)) colors[key] = value;
  }
  return {
    ...preset,
    name: sanitizeName(preset.name) || 'Mi tema',
    colors,
    font: preset.font === 'sans' || preset.font === 'mono' ? preset.font : 'serif',
    background: sanitizeBackground(preset.background),
    particles: {
      enabled: preset.particles?.enabled === true,
      intensity: preset.particles?.intensity === 'low' || preset.particles?.intensity === 'high'
        ? preset.particles.intensity
        : 'medium',
    },
    sounds: {
      enabled: preset.sounds?.enabled === true,
      volume: clampVolume(preset.sounds?.volume),
    },
  };
}

function sanitizeBackground(
  background: PremiumThemePreset['background'],
): PremiumThemePreset['background'] {
  if (!background || typeof background !== 'object') return null;
  if (background.type === 'solid') {
    return isHexColor(background.value) ? { type: 'solid', value: background.value } : null;
  }
  if (background.type === 'gradient') {
    return typeof background.value === 'string' && isSafeGradient(background.value)
      ? { type: 'gradient', value: background.value.slice(0, 500) }
      : null;
  }
  if (background.type === 'unlocked') {
    return typeof background.value === 'string' && /^[a-z0-9_]{1,40}$/i.test(background.value)
      ? { type: 'unlocked', value: background.value }
      : null;
  }
  return null;
}

/**
 * Solo degradados con funciones conocidas y sin `url(`/`expression`:
 * evita exfiltración por recursos externos sin convertirse en un parser CSS.
 */
function isSafeGradient(value: string): boolean {
  const v = value.trim();
  return /^(linear|radial|conic)-gradient\(/i.test(v)
    && !/url\s*\(/i.test(v)
    && !/expression\s*\(/i.test(v)
    && /^[\w\s,.%#()/-]+$/.test(v);
}

function clampVolume(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 50;
  return Math.min(100, Math.max(0, Math.round(parsed)));
}
