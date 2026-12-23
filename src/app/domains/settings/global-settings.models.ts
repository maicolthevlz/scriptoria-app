import { AmbienceKey, normalizeAmbienceKey } from '../../shared/sound/ambience';
import { AudioMixPreferences, EMPTY_AUDIO_MIX, normalizeAudioMix } from '../../shared/sound/audio-mix';
import {
  DEFAULT_INTERFACE_LOCALE,
  DEFAULT_REGION_LOCALE,
  DEFAULT_TIMEZONE,
  InterfaceLocale,
  normalizeInterfaceLocale,
  normalizeRegionLocale,
  normalizeTimeZone,
} from '../../shared/i18n/scriptoria-i18n.models';

/**
 * `halloween` y `christmas` son temas temáticos REALES de la misma capa:
 * persistencia, resolución y selector idénticos a light/dark/violet. Se eligen
 * manualmente en Temas → Temas temáticos y se abandona eligiendo cualquier
 * otro tema; nada los activa por fecha ni esconde flags.
 */
export type ThemePreference = 'light' | 'dark' | 'violet' | 'halloween' | 'christmas' | 'system';
export type ResolvedTheme = 'light' | 'dark' | 'violet' | 'halloween' | 'christmas';

/** Registro de temas temáticos para la UI y el montaje de atmósfera. */
export const THEMATIC_THEMES: readonly ResolvedTheme[] = ['halloween', 'christmas'];
export type TextSizePreference = 'compact' | 'comfortable' | 'large';
export type EditorFontPreference = 'serif' | 'sans' | 'mono';
export type ImageQualityPreference = 'economy' | 'balanced' | 'high';
export type BackgroundIntensityPreference = 'low' | 'medium' | 'high';
export type GamificationDisplay = 'always' | 'after_session' | 'never';
export type UiDensity = 'compact' | 'comfortable' | 'spacious';
export type ConflictStrategy = 'ask' | 'keep_both';

export interface GlobalSettings {
  audioMix: AudioMixPreferences;
  /** Used only to seed new projects; never overrides a project preference. */
  defaultExperienceMode: import('../../core/project-experience.models').ProjectExperienceMode;
  /** Display language only. Project manuscripts use their own writingLocale. */
  interfaceLocale: InterfaceLocale;
  /** Locale used for dates, numbers, lists, and relative time. */
  regionLocale: string;
  timezone: string;
  theme: ThemePreference;
  accentColor: string;
  textSize: TextSizePreference;
  reduceMotion: boolean;
  editorFont: EditorFontPreference;
  imageQuality: ImageQualityPreference;
  automaticSync: boolean;
  ambientEffects: boolean;
  /** Presupuesto visual independiente de la calidad de imágenes. */
  backgroundIntensity: BackgroundIntensityPreference;
  /** Reduce contraste, detalle y amplitud sin apagar por completo el fondo. */
  reduceBackgroundEffects: boolean;
  /** Conserva la escena en su fotograma actual. */
  pauseBackgroundAnimation: boolean;
  /** Conserva luces y partículas estáticas del fondo equipado, sin desplazamiento. */
  staticBackground: boolean;
  /** Avisos sonoros. Apagados de serie: una app de escritura no pita sola. */
  soundEffects: boolean;
  /** Volumen independiente de los efectos, de 0 a 100. */
  soundEffectsVolume: number;
  /** Interruptor maestro del ambiente. Nunca se activa en el primer inicio. */
  ambienceEnabled: boolean;
  /** Qué ambiente de fondo suena mientras se escribe. */
  ambienceSound: AmbienceKey;
  /** Su volumen, de 0 a 100. Es fondo: nunca llega al del sistema. */
  ambienceVolume: number;
  /**
   * Si el ambiente se reserva al modo foco.
   *
   * Encendido de serie: una aplicación que empieza a llover en cuanto la
   * abres es una aplicación que se apaga.
   */
  ambienceFocusOnly: boolean;
  /** Si entrar en Focus Mode debe iniciar el ambiente seleccionado. */
  ambienceAutoFocus: boolean;
  /**
   * La paleta propia de quien apoya el proyecto.
   *
   * Tres colores y no treinta: fondo, superficie y acento son los que cambian
   * la app de verdad. Dar el control de cada token produciría paletas
   * ilegibles y soporte imposible.
   */
  customTheme: CustomThemePalette | null;
  writingGoalDaily: number;
  writingGoalWeekly: number;
  showXp: boolean;
  showAchievements: boolean;
  showStreaks: boolean;
  showRewards: boolean;
  gamificationProgress: GamificationDisplay;
  notifyObjectives: boolean;
  notifyStreak: boolean;
  notifyAchievements: boolean;
  notifyRewards: boolean;
  notifySyncErrors: boolean;
  /** Franja de silencio para el push, en hora local (0-23). `null` = ninguna. */
  quietHoursStart: number | null;
  quietHoursEnd: number | null;
  showWordCount: boolean;
  showSessionTimer: boolean;
  showGoal: boolean;
  highlightCurrentLine: boolean;
  autosaveEnabled: boolean;
  keepVersions: boolean;
  maxVersions: number;
  uiDensity: UiDensity;
  conflictStrategy: ConflictStrategy;
}

export interface GlobalSettingsSnapshot {
  version: 1;
  updatedAt: string;
  settings: GlobalSettings;
}

export interface OfflineProjectSummary {
  projectId: string;
  title: string;
  records: number;
  local: number;
  pending: number;
  synced: number;
  conflicts: number;
  lastEditedAt: string;
}

export const DEFAULT_GLOBAL_SETTINGS: Readonly<GlobalSettings> = {
  audioMix: EMPTY_AUDIO_MIX,
  defaultExperienceMode: 'SIMPLE',
  interfaceLocale: DEFAULT_INTERFACE_LOCALE,
  regionLocale: DEFAULT_REGION_LOCALE,
  timezone: DEFAULT_TIMEZONE,
  // Scriptoria has one official presentation. Theme and density remain
  // personal preferences without splitting the product into separate modes.
  theme: 'dark',
  accentColor: '#b85c34',
  textSize: 'comfortable',
  reduceMotion: false,
  editorFont: 'serif',
  imageQuality: 'balanced',
  automaticSync: true,
  ambientEffects: true,
  backgroundIntensity: 'medium',
  reduceBackgroundEffects: false,
  pauseBackgroundAnimation: false,
  staticBackground: false,
  soundEffects: false,
  soundEffectsVolume: 65,
  ambienceEnabled: false,
  ambienceSound: 'none',
  ambienceVolume: 45,
  ambienceFocusOnly: true,
  ambienceAutoFocus: true,
  customTheme: null,
  writingGoalDaily: 500,
  writingGoalWeekly: 3000,
  showXp: true,
  showAchievements: true,
  showStreaks: true,
  showRewards: true,
  gamificationProgress: 'always',
  notifyObjectives: true,
  notifyStreak: true,
  notifyAchievements: true,
  notifyRewards: true,
  notifySyncErrors: true,
  quietHoursStart: null,
  quietHoursEnd: null,
  showWordCount: true,
  showSessionTimer: true,
  showGoal: true,
  highlightCurrentLine: true,
  autosaveEnabled: true,
  keepVersions: true,
  maxVersions: 50,
  uiDensity: 'comfortable',
  conflictStrategy: 'ask',
};

const THEMES = new Set<ThemePreference>(['light', 'dark', 'violet', 'halloween', 'christmas', 'system']);
const TEXT_SIZES = new Set<TextSizePreference>(['compact', 'comfortable', 'large']);
const EDITOR_FONTS = new Set<EditorFontPreference>(['serif', 'sans', 'mono']);
const IMAGE_QUALITIES = new Set<ImageQualityPreference>(['economy', 'balanced', 'high']);
const BACKGROUND_INTENSITIES = new Set<BackgroundIntensityPreference>(['low', 'medium', 'high']);
const GAMIFICATION_DISPLAYS = new Set<GamificationDisplay>(['always', 'after_session', 'never']);
const UI_DENSITIES = new Set<UiDensity>(['compact', 'comfortable', 'spacious']);
const CONFLICT_STRATEGIES = new Set<ConflictStrategy>(['ask', 'keep_both']);

export interface CustomThemePalette {
  /** El lienzo: lo que se ve detrás de todo. */
  readonly background: string;
  /** Paneles, tarjetas y campos. */
  readonly surface: string;
  /** Botones, enlaces y estados activos. */
  readonly accent: string;
}

/**
 * Una paleta propia, o nada.
 *
 * Los tres colores tienen que ser hexadecimales válidos: basta con que uno
 * esté corrupto para que la app se pinte a medias, y media paleta rota es
 * peor que ninguna.
 */
export function normalizeCustomTheme(value: unknown): CustomThemePalette | null {
  if (!isRecord(value)) return null;
  const background = value['background'];
  const surface = value['surface'];
  const accent = value['accent'];
  if (!isHexColor(background) || !isHexColor(surface) || !isHexColor(accent)) return null;
  return {
    background: background.toLowerCase(),
    surface: surface.toLowerCase(),
    accent: accent.toLowerCase(),
  };
}

/** Un porcentaje válido. Cualquier otra cosa vuelve al valor de serie. */
function normalizeVolume(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100
    ? Math.round(parsed)
    : fallback;
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[\da-f]{6}$/iu.test(value);
}

/**
 * El violeta que era el valor por defecto de la app hasta la paleta editorial.
 *
 * Quien lo tiene guardado casi nunca lo eligió: se persistió solo, por ser el
 * defecto del día en que se guardaron los ajustes. Y mientras siga guardado,
 * `applyToDocument` escribe `--scr-accent` inline sobre `<html>`, que gana a
 * `tokens.scss` *y también* a `html[data-reward-theme='…']`. Es decir: no solo
 * dejaría la app en violeta, sino que impediría que Café de Medianoche o Marea
 * de Tinta cambien su acento al equiparse.
 *
 * Se trata como «no elegido» y se devuelve al defecto actual. Quien de verdad
 * quiera violeta lo tiene a un toque en el selector de acento, donde sigue
 * ofreciéndose.
 */
const LEGACY_DEFAULT_ACCENT = '#7c5cff';

function normalizeAccentColor(value: unknown): string {
  if (!isHexColor(value)) return DEFAULT_GLOBAL_SETTINGS.accentColor;
  const accent = value.toLowerCase();
  return accent === LEGACY_DEFAULT_ACCENT ? DEFAULT_GLOBAL_SETTINGS.accentColor : accent;
}

export function normalizeGlobalSettings(value: unknown): GlobalSettings {
  const candidate = isRecord(value) ? value : {};
  return {
    audioMix: normalizeAudioMix(candidate['audioMix'] ?? (normalizeAmbienceKey(candidate['ambienceSound']) !== 'none'
      ? { ambient: { [normalizeAmbienceKey(candidate['ambienceSound'])]: normalizeVolume(candidate['ambienceVolume'], 45) } }
      : undefined)),
    defaultExperienceMode: candidate['defaultExperienceMode'] === 'ADVANCED' ? 'ADVANCED' : 'SIMPLE',
    interfaceLocale: normalizeInterfaceLocale(candidate['interfaceLocale']),
    regionLocale: normalizeRegionLocale(candidate['regionLocale']),
    timezone: normalizeTimeZone(candidate['timezone']),
    theme: THEMES.has(candidate['theme'] as ThemePreference) ? candidate['theme'] as ThemePreference : DEFAULT_GLOBAL_SETTINGS.theme,
    accentColor: normalizeAccentColor(candidate['accentColor']),
    textSize: TEXT_SIZES.has(candidate['textSize'] as TextSizePreference) ? candidate['textSize'] as TextSizePreference : DEFAULT_GLOBAL_SETTINGS.textSize,
    reduceMotion: typeof candidate['reduceMotion'] === 'boolean' ? candidate['reduceMotion'] : DEFAULT_GLOBAL_SETTINGS.reduceMotion,
    editorFont: EDITOR_FONTS.has(candidate['editorFont'] as EditorFontPreference) ? candidate['editorFont'] as EditorFontPreference : DEFAULT_GLOBAL_SETTINGS.editorFont,
    imageQuality: IMAGE_QUALITIES.has(candidate['imageQuality'] as ImageQualityPreference) ? candidate['imageQuality'] as ImageQualityPreference : DEFAULT_GLOBAL_SETTINGS.imageQuality,
    automaticSync: typeof candidate['automaticSync'] === 'boolean' ? candidate['automaticSync'] : DEFAULT_GLOBAL_SETTINGS.automaticSync,
    ambientEffects: typeof candidate['ambientEffects'] === 'boolean' ? candidate['ambientEffects'] : DEFAULT_GLOBAL_SETTINGS.ambientEffects,
    backgroundIntensity: BACKGROUND_INTENSITIES.has(candidate['backgroundIntensity'] as BackgroundIntensityPreference)
      ? candidate['backgroundIntensity'] as BackgroundIntensityPreference
      : DEFAULT_GLOBAL_SETTINGS.backgroundIntensity,
    reduceBackgroundEffects: typeof candidate['reduceBackgroundEffects'] === 'boolean' ? candidate['reduceBackgroundEffects'] : DEFAULT_GLOBAL_SETTINGS.reduceBackgroundEffects,
    pauseBackgroundAnimation: typeof candidate['pauseBackgroundAnimation'] === 'boolean' ? candidate['pauseBackgroundAnimation'] : DEFAULT_GLOBAL_SETTINGS.pauseBackgroundAnimation,
    staticBackground: typeof candidate['staticBackground'] === 'boolean' ? candidate['staticBackground'] : DEFAULT_GLOBAL_SETTINGS.staticBackground,
    soundEffects: typeof candidate['soundEffects'] === 'boolean' ? candidate['soundEffects'] : DEFAULT_GLOBAL_SETTINGS.soundEffects,
    soundEffectsVolume: normalizeVolume(candidate['soundEffectsVolume'], DEFAULT_GLOBAL_SETTINGS.soundEffectsVolume),
    ambienceEnabled: typeof candidate['ambienceEnabled'] === 'boolean'
      ? candidate['ambienceEnabled']
      : normalizeAmbienceKey(candidate['ambienceSound']) !== 'none',
    ambienceSound: normalizeAmbienceKey(candidate['ambienceSound']),
    ambienceVolume: normalizeVolume(candidate['ambienceVolume'], DEFAULT_GLOBAL_SETTINGS.ambienceVolume),
    ambienceFocusOnly: typeof candidate['ambienceFocusOnly'] === 'boolean' ? candidate['ambienceFocusOnly'] : DEFAULT_GLOBAL_SETTINGS.ambienceFocusOnly,
    ambienceAutoFocus: typeof candidate['ambienceAutoFocus'] === 'boolean' ? candidate['ambienceAutoFocus'] : DEFAULT_GLOBAL_SETTINGS.ambienceAutoFocus,
    customTheme: normalizeCustomTheme(candidate['customTheme']),
    writingGoalDaily: typeof candidate['writingGoalDaily'] === 'number' && candidate['writingGoalDaily'] >= 0 ? candidate['writingGoalDaily'] : DEFAULT_GLOBAL_SETTINGS.writingGoalDaily,
    writingGoalWeekly: typeof candidate['writingGoalWeekly'] === 'number' && candidate['writingGoalWeekly'] >= 0 ? candidate['writingGoalWeekly'] : DEFAULT_GLOBAL_SETTINGS.writingGoalWeekly,
    showXp: typeof candidate['showXp'] === 'boolean' ? candidate['showXp'] : DEFAULT_GLOBAL_SETTINGS.showXp,
    showAchievements: typeof candidate['showAchievements'] === 'boolean' ? candidate['showAchievements'] : DEFAULT_GLOBAL_SETTINGS.showAchievements,
    showStreaks: typeof candidate['showStreaks'] === 'boolean' ? candidate['showStreaks'] : DEFAULT_GLOBAL_SETTINGS.showStreaks,
    showRewards: typeof candidate['showRewards'] === 'boolean' ? candidate['showRewards'] : DEFAULT_GLOBAL_SETTINGS.showRewards,
    gamificationProgress: GAMIFICATION_DISPLAYS.has(candidate['gamificationProgress'] as GamificationDisplay) ? candidate['gamificationProgress'] as GamificationDisplay : DEFAULT_GLOBAL_SETTINGS.gamificationProgress,
    notifyObjectives: typeof candidate['notifyObjectives'] === 'boolean' ? candidate['notifyObjectives'] : DEFAULT_GLOBAL_SETTINGS.notifyObjectives,
    notifyStreak: typeof candidate['notifyStreak'] === 'boolean' ? candidate['notifyStreak'] : DEFAULT_GLOBAL_SETTINGS.notifyStreak,
    notifyAchievements: typeof candidate['notifyAchievements'] === 'boolean' ? candidate['notifyAchievements'] : DEFAULT_GLOBAL_SETTINGS.notifyAchievements,
    notifyRewards: typeof candidate['notifyRewards'] === 'boolean' ? candidate['notifyRewards'] : DEFAULT_GLOBAL_SETTINGS.notifyRewards,
    notifySyncErrors: typeof candidate['notifySyncErrors'] === 'boolean' ? candidate['notifySyncErrors'] : DEFAULT_GLOBAL_SETTINGS.notifySyncErrors,
    quietHoursStart: normalizeQuietHour(candidate['quietHoursStart']),
    quietHoursEnd: normalizeQuietHour(candidate['quietHoursEnd']),
    showWordCount: typeof candidate['showWordCount'] === 'boolean' ? candidate['showWordCount'] : DEFAULT_GLOBAL_SETTINGS.showWordCount,
    showSessionTimer: typeof candidate['showSessionTimer'] === 'boolean' ? candidate['showSessionTimer'] : DEFAULT_GLOBAL_SETTINGS.showSessionTimer,
    showGoal: typeof candidate['showGoal'] === 'boolean' ? candidate['showGoal'] : DEFAULT_GLOBAL_SETTINGS.showGoal,
    highlightCurrentLine: typeof candidate['highlightCurrentLine'] === 'boolean' ? candidate['highlightCurrentLine'] : DEFAULT_GLOBAL_SETTINGS.highlightCurrentLine,
    autosaveEnabled: typeof candidate['autosaveEnabled'] === 'boolean' ? candidate['autosaveEnabled'] : DEFAULT_GLOBAL_SETTINGS.autosaveEnabled,
    keepVersions: typeof candidate['keepVersions'] === 'boolean' ? candidate['keepVersions'] : DEFAULT_GLOBAL_SETTINGS.keepVersions,
    maxVersions: typeof candidate['maxVersions'] === 'number' && candidate['maxVersions'] >= 1 ? candidate['maxVersions'] : DEFAULT_GLOBAL_SETTINGS.maxVersions,
    uiDensity: UI_DENSITIES.has(candidate['uiDensity'] as UiDensity) ? candidate['uiDensity'] as UiDensity : DEFAULT_GLOBAL_SETTINGS.uiDensity,
    conflictStrategy: CONFLICT_STRATEGIES.has(candidate['conflictStrategy'] as ConflictStrategy) ? candidate['conflictStrategy'] as ConflictStrategy : DEFAULT_GLOBAL_SETTINGS.conflictStrategy,
  };
}

export function normalizeSettingsSnapshot(value: unknown): GlobalSettingsSnapshot | null {
  if (!isRecord(value) || value['version'] !== 1 || typeof value['updatedAt'] !== 'string' || !Number.isFinite(Date.parse(value['updatedAt']))) return null;
  return { version: 1, updatedAt: value['updatedAt'], settings: normalizeGlobalSettings(value['settings']) };
}

export function imageCompressionForQuality(quality: ImageQualityPreference): { maxWidth: number; maxHeight: number; quality: number } {
  if (quality === 'economy') return { maxWidth: 1280, maxHeight: 1280, quality: 0.68 };
  if (quality === 'high') return { maxWidth: 3200, maxHeight: 3200, quality: 0.92 };
  return { maxWidth: 2048, maxHeight: 2048, quality: 0.82 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Una hora de franja válida, o `null`.
 *
 * Cualquier otra cosa —un texto, un decimal, un 25— se lee como «sin franja»
 * en vez de recortarse: recortar un valor corrupto a 23 crearía un silencio
 * que el usuario nunca pidió.
 */
function normalizeQuietHour(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 23 ? parsed : null;
}
