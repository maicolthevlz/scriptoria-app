import {uiText} from '../../shared/i18n/ui-locale';
import { inject, Injectable, effect, signal } from '@angular/core';
import {OfflineMediaUploadQueued} from '../offline/offline.models';
import { EntitlementsService } from '../monetization/entitlements.service';
import { SessionService, logSupabaseError } from '../../core/services';
import { ProfileSettingsRepository } from '../../data/repositories/profile-settings.repository';
import { PushPreferencesRepository } from '../../data/repositories/push-preferences.repository';
import { toPushPreferences } from '../notifications/push-preferences';
import { GamificationService } from '../gamification/gamification.service';
import {
  DEFAULT_GLOBAL_SETTINGS,
  GlobalSettings,
  GlobalSettingsSnapshot,
  ResolvedTheme,
  normalizeGlobalSettings,
  normalizeSettingsSnapshot,
} from './global-settings.models';
import { localeDirection, localeFontStack } from '../../shared/i18n/scriptoria-i18n.models';
import {configureUiLocale, deviceDisplayPreferences} from '../../shared/i18n/ui-locale';
import {Capacitor,registerPlugin} from '@capacitor/core';
const nativeLocale=registerPlugin<{setLocale(options:{locale:string}):Promise<void>}>('ScriptoriaLocale');

type PersistenceState = 'local' | 'loading' | 'saving' | 'synced';

export interface ProfileSettingsIdentity {
  readonly displayName: string;
  readonly avatarUrl: string | null;
}

const STORAGE_PREFIX = 'scriptoria.global-settings.v1';
const REMOTE_PREFERENCE_KEY = 'globalSettings';
const DISPLAY_PREFERENCE_KEY = 'scriptoria.display-locale.v1';
function initialDisplaySettings(): GlobalSettings {
  let display:Pick<GlobalSettings,'interfaceLocale'|'regionLocale'|'timezone'>=deviceDisplayPreferences();
  try {const raw=JSON.parse(localStorage.getItem(DISPLAY_PREFERENCE_KEY)??'null');if(raw&&typeof raw==='object')display=normalizeGlobalSettings({...DEFAULT_GLOBAL_SETTINGS,...display,interfaceLocale:raw.interfaceLocale,regionLocale:raw.regionLocale,timezone:raw.timezone});}catch{/* Device language remains available without storage. */}
  return {...DEFAULT_GLOBAL_SETTINGS,...display};
}

/**
 * Palettes live entirely in `src/theme/tokens.scss`, keyed on
 * `html[data-theme]`. This service only decides *which* theme is active and
 * layers the user's accent choice on top — writing a full palette from
 * JavaScript would set inline custom properties that outrank every themed
 * rule and make the token layer unswappable.
 */

@Injectable({ providedIn: 'root' })
export class GlobalSettingsService {
  readonly settings = signal<GlobalSettings>(initialDisplaySettings());
  readonly persistenceState = signal<PersistenceState>('local');
  readonly persistenceMessage = signal('Guardado en este dispositivo.');
  readonly resolvedTheme = signal<ResolvedTheme>('dark');

  private boundUserId: string | null | undefined;
  private currentSnapshot: GlobalSettingsSnapshot | null = null;
  private bindGeneration = 0;
  private bindPromise: Promise<void> | null = null;
  private saveTimer?: ReturnType<typeof setTimeout>;
  private systemTheme?: MediaQueryList;
  private persistInFlight = false;
  private persistQueued = false;
  /** Para saber si la paleta propia se sigue pagando. */
  private readonly entitlements = inject(EntitlementsService);

  constructor(
    private readonly sessions: SessionService,
    private readonly gamification: GamificationService,
    private readonly profileSettings: ProfileSettingsRepository,
    private readonly pushPreferences: PushPreferencesRepository,
  ) {
    this.configureSystemThemeListener();
    this.applyToDocument();
    effect(() => {
      if (!this.sessions.ready()) return;
      const userId = this.sessions.user()?.id ?? null;
      if (userId !== this.boundUserId) void this.bindUser(userId);
    });
  }

  async initialize(): Promise<void> {
    if (!this.sessions.ready()) await this.sessions.restore();
    await this.bindUser(this.sessions.user()?.id ?? null);
  }

  update(changes: Partial<GlobalSettings>): void {
    const next = normalizeGlobalSettings({ ...this.settings(), ...changes });
    const snapshot: GlobalSettingsSnapshot = { version: 1, updatedAt: new Date().toISOString(), settings: next };
    this.currentSnapshot = snapshot;
    this.settings.set(next);
    if(changes.interfaceLocale!==undefined||changes.regionLocale!==undefined||changes.timezone!==undefined){try{localStorage.setItem(DISPLAY_PREFERENCE_KEY,JSON.stringify({interfaceLocale:next.interfaceLocale,regionLocale:next.regionLocale,timezone:next.timezone}));}catch{/* Session selection still works. */}}
    this.applyToDocument();
    this.writeLocal(this.boundUserId ?? null, snapshot);
    this.persistenceState.set('local');
    this.persistenceMessage.set(this.boundUserId ? 'Cambios guardados localmente; sincronización pendiente.' : 'Guardado en este dispositivo.');
    this.scheduleRemoteSave();
  }

  reset(): void {
    this.update({ ...DEFAULT_GLOBAL_SETTINGS });
  }

  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = undefined;
    }
    await this.persistRemote();
  }

  reapplyToDocument(): void {
    this.applyToDocument();
  }

  private async bindUser(userId: string | null): Promise<void> {
    if (userId === this.boundUserId && this.bindPromise) return this.bindPromise;
    if (userId === this.boundUserId && this.currentSnapshot) return;
    this.boundUserId = userId;
    const generation = ++this.bindGeneration;
    const local = this.readLocal(userId);
    this.currentSnapshot = local;
    this.settings.set(local?.settings ?? initialDisplaySettings());
    this.applyToDocument();
    if (!userId) {
      this.persistenceState.set('local');
      this.persistenceMessage.set(uiText("Guardado en este dispositivo."));
      return;
    }

    this.persistenceState.set('loading');
    this.persistenceMessage.set(uiText("Cargando preferencias…"));
    this.bindPromise = this.loadRemote(userId, generation, local);
    try { await this.bindPromise; } finally { if (generation === this.bindGeneration) this.bindPromise = null; }
  }

  private async loadRemote(userId: string, generation: number, local: GlobalSettingsSnapshot | null): Promise<void> {
    let preferences: Record<string, unknown> | null = null;
    if (generation !== this.bindGeneration) return;
    try {
      preferences = await this.profileSettings.getPreferences(userId);
    } catch (error) {
      logSupabaseError('global-settings.loadRemote', error);
    }
    if (generation !== this.bindGeneration || this.sessions.user()?.id !== userId) return;
    if (!preferences) {
      this.persistenceState.set('local');
      this.persistenceMessage.set(uiText("Preferencias disponibles localmente; se sincronizarán cuando haya conexión."));
      return;
    }

    const remote = normalizeSettingsSnapshot(preferences[REMOTE_PREFERENCE_KEY]) ?? snapshotFromFlatPreferences(preferences);
    const remoteNeedsPresentationMigration = hasLegacyInterfaceMode(preferences);
    const chosen = newestSnapshot(this.currentSnapshot, remote) ?? {
      version: 1 as const,
      updatedAt: new Date().toISOString(),
      settings: initialDisplaySettings(),
    };
    this.currentSnapshot = chosen;
    this.settings.set(chosen.settings);
    this.writeLocal(userId, chosen);
    this.applyToDocument();

    if (!remote || chosen.updatedAt !== remote.updatedAt || remoteNeedsPresentationMigration) {
      await this.persistRemote();
      return;
    }
    this.persistenceState.set('synced');
    this.persistenceMessage.set(uiText("Preferencias sincronizadas con tu cuenta."));
  }

  private scheduleRemoteSave(): void {
    if (!this.boundUserId) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      void this.persistRemote();
    }, 450);
  }

  private async persistRemote(): Promise<void> {
    if (this.persistInFlight) {
      this.persistQueued = true;
      return;
    }
    this.persistInFlight = true;
    try {
      const userId = this.boundUserId;
      const snapshot = this.currentSnapshot;
      if (!userId || !snapshot) return;
      const generation = this.bindGeneration;
      const current = () => generation === this.bindGeneration && this.sessions.user()?.id === userId;
      this.persistenceState.set('saving');
      this.persistenceMessage.set(uiText("Sincronizando preferencias…"));
       let currentPreferences: Record<string, unknown> | null = null;
       try {
         currentPreferences = await this.profileSettings.getPreferences(userId);
       } catch (error) {
         logSupabaseError('global-settings.persistRemote.read', error);
       }
       if (!current()) return;
       if (!currentPreferences) {
        this.persistenceState.set('local');
        this.persistenceMessage.set(uiText("Guardado localmente; no fue posible sincronizar ahora."));
        return;
      }
      const prefs = snapshot.settings;
      const { interfaceMode: _legacyInterfaceMode, ...withoutLegacyPresentation } = currentPreferences;
      const preferences = {
         ...withoutLegacyPresentation,
        interfaceLocale: prefs.interfaceLocale,
        regionLocale: prefs.regionLocale,
        timezone: prefs.timezone,
        theme: prefs.theme.toUpperCase(),
        accentColor: prefs.accentColor,
        textScale: prefs.textSize === 'compact' ? 'SMALL' : prefs.textSize === 'large' ? 'LARGE' : 'MEDIUM',
        reduceMotion: prefs.reduceMotion,
        editorFont: prefs.editorFont.toUpperCase(),
        imageQuality: prefs.imageQuality.toUpperCase(),
        syncEnabled: prefs.automaticSync,
        ambientEffects: prefs.ambientEffects,
        backgroundIntensity: prefs.backgroundIntensity,
        reduceBackgroundEffects: prefs.reduceBackgroundEffects,
        pauseBackgroundAnimation: prefs.pauseBackgroundAnimation,
        staticBackground: prefs.staticBackground,
        soundEffects: prefs.soundEffects,
        soundEffectsVolume: prefs.soundEffectsVolume,
        ambienceEnabled: prefs.ambienceEnabled,
        ambienceSound: prefs.ambienceSound,
        ambienceVolume: prefs.ambienceVolume,
        ambienceFocusOnly: prefs.ambienceFocusOnly,
        ambienceAutoFocus: prefs.ambienceAutoFocus,
        writingGoalDaily: prefs.writingGoalDaily,
        writingGoalWeekly: prefs.writingGoalWeekly,
        showXp: prefs.showXp,
        showAchievements: prefs.showAchievements,
        showStreaks: prefs.showStreaks,
        showRewards: prefs.showRewards,
        gamificationProgress: prefs.gamificationProgress,
        notifyObjectives: prefs.notifyObjectives,
        notifyStreak: prefs.notifyStreak,
        notifyAchievements: prefs.notifyAchievements,
        notifyRewards: prefs.notifyRewards,
        notifySyncErrors: prefs.notifySyncErrors,
        showWordCount: prefs.showWordCount,
        showSessionTimer: prefs.showSessionTimer,
        showGoal: prefs.showGoal,
        highlightCurrentLine: prefs.highlightCurrentLine,
        autosaveEnabled: prefs.autosaveEnabled,
        keepVersions: prefs.keepVersions,
        maxVersions: prefs.maxVersions,
        uiDensity: prefs.uiDensity,
        conflictStrategy: prefs.conflictStrategy,
        globalSettingsUpdatedAt: snapshot.updatedAt,
        [REMOTE_PREFERENCE_KEY]: snapshot,
      };
       try {
         await this.profileSettings.updatePreferences(userId, preferences);
       } catch (error) {
         logSupabaseError('global-settings.persistRemote.write', error);
        if (!current()) return;
        this.persistenceState.set('local');
        this.persistenceMessage.set(uiText("Guardado localmente; no fue posible sincronizar ahora."));
        return;
      }
      if (!current()) return;
      this.persistenceState.set('synced');
      this.persistenceMessage.set(uiText("Preferencias sincronizadas con tu cuenta."));

      // Espejo hacia `notification_preferences`, que es la tabla que
      // `notify-send` consulta antes de llamar a OneSignal. Sin este paso el
      // servidor ve los valores por defecto y envía el push aunque el usuario
      // lo haya desactivado: el aviso llegaría al teléfono y sólo entonces el
      // cliente decidiría no mostrarlo, que es filtrar después de entregar.
      //
      // No bloquea ni revierte el guardado: las preferencias ya están a salvo
      // en el perfil, y un fallo aquí se corrige en el siguiente guardado.
      try {
        await this.pushPreferences.publish(toPushPreferences(prefs));
      } catch (error) {
        logSupabaseError('global-settings.persistRemote.pushMirror', error);
      }
    } finally {
      this.persistInFlight = false;
      if (this.persistQueued) {
        this.persistQueued = false;
        await this.persistRemote();
      }
    }
  }

  private storageKey(userId: string | null): string {
    return `${STORAGE_PREFIX}.${userId ?? 'anonymous'}`;
  }

  private readLocal(userId: string | null): GlobalSettingsSnapshot | null {
    try {
      const raw = JSON.parse(localStorage.getItem(this.storageKey(userId)) ?? 'null');
      const snapshot = normalizeSettingsSnapshot(raw);
      if (snapshot && hasLegacyInterfaceMode(raw)) this.writeLocal(userId, snapshot);
      return snapshot;
    }
    catch { return null; }
  }

  private writeLocal(userId: string | null, snapshot: GlobalSettingsSnapshot): void {
    try { localStorage.setItem(this.storageKey(userId), JSON.stringify(snapshot)); }
    catch { this.persistenceMessage.set(uiText("La preferencia se aplicó, pero este dispositivo no permitió guardarla.")); }
  }

  async getProfile(): Promise<ProfileSettingsIdentity | null> {
    const userId = this.sessions.user()?.id;
    if (!userId) return null;
    try {
      const profile = await this.profileSettings.getProfile(userId);
      return profile ? { displayName: profile.displayName, avatarUrl: profile.avatarUrl } : null;
    } catch (error) {
      logSupabaseError('getProfile', error);
      return null;
    }
  }

  async getProfileDisplayName(): Promise<string | null> {
    return (await this.getProfile())?.displayName || null;
  }

  async updateProfileDisplayName(name: string): Promise<void> {
    const userId = this.sessions.user()?.id;
    if (!userId) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await this.profileSettings.updateDisplayName(userId, trimmed);
      this.gamification.invalidateProgress(userId);
    } catch (error) {
      logSupabaseError('updateProfileDisplayName', error);
    }
  }

  async uploadAvatar(file: File): Promise<string | null> {
    const userId = this.sessions.user()?.id;
    if (!userId) return null;
    try {
      const url = await this.profileSettings.uploadAvatar(userId, file);
      if (url) this.gamification.invalidateProgress(userId);
      return url;
    } catch (error) {
      logSupabaseError('uploadAvatar', error);
      if(error instanceof OfflineMediaUploadQueued)throw error;
      return null;
    }
  }

  async removeAvatar(): Promise<void> {
    const userId = this.sessions.user()?.id;
    if (!userId) return;
    try {
      await this.profileSettings.removeAvatar(userId);
      this.gamification.invalidateProgress(userId);
    } catch (error) {
      logSupabaseError('removeAvatar', error);
    }
  }

  private configureSystemThemeListener(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    this.systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
    this.systemTheme.addEventListener('change', () => {
      if (this.settings().theme === 'system') this.applyToDocument();
    });
  }

  private applyToDocument(): void {
    const localeSettings=this.settings();
    configureUiLocale(localeSettings.interfaceLocale,localeSettings.regionLocale,localeSettings.timezone);
    if (typeof document === 'undefined') return;
    if(Capacitor.getPlatform()==='android')void nativeLocale.setLocale({locale:localeSettings.interfaceLocale}).catch(()=>undefined);
    const root = document.documentElement;
    const value = this.settings();
    const theme = this.resolveTheme(value.theme);
    const dark = theme !== 'light';
    this.resolvedTheme.set(theme);
    delete root.dataset['interfaceMode'];
    root.lang = value.interfaceLocale;
    root.dir = localeDirection(value.interfaceLocale);
    root.dataset['interfaceLocale'] = value.interfaceLocale;
    root.dataset['regionLocale'] = value.regionLocale;
    root.dataset['timezone'] = value.timezone;
    root.dataset['theme'] = theme;
    root.dataset['reduceMotion'] = value.reduceMotion ? 'true' : 'false';
    root.dataset['ambientEnabled'] = value.ambientEffects ? 'true' : 'false';
    root.dataset['backgroundIntensity'] = value.backgroundIntensity;
    root.dataset['backgroundEffectsReduced'] = value.reduceBackgroundEffects ? 'true' : 'false';
    root.dataset['backgroundAnimationPaused'] = value.pauseBackgroundAnimation ? 'true' : 'false';
    root.dataset['backgroundStatic'] = value.staticBackground ? 'true' : 'false';
    // La calidad de imagen ya era una preferencia persistente. Los fondos CSS
    // la reutilizan como presupuesto visual: economy conserva la composición
    // estática, balanced reduce capas y high muestra la escena completa.
    root.dataset['visualQuality'] = value.imageQuality;
    root.dataset['uiDensity'] = value.uiDensity;
    root.dataset['gamificationProgress'] = value.gamificationProgress;
    root.dataset['showXp'] = value.showXp ? 'true' : 'false';
    root.dataset['showAchievements'] = value.showAchievements ? 'true' : 'false';
    root.dataset['showStreaks'] = value.showStreaks ? 'true' : 'false';
    root.dataset['showRewards'] = value.showRewards ? 'true' : 'false';
    // `color-scheme` is declared per theme in tokens.scss. Writing it inline
    // here outranked every block, so equipping a light reward theme left the
    // native controls and scrollbars dark.

    // Accent is the only colour the user owns; everything else is themed CSS.
    const accentIsDefault = value.accentColor === DEFAULT_GLOBAL_SETTINGS.accentColor;
    if (accentIsDefault) {
      for (const name of ACCENT_PROPERTIES) root.style.removeProperty(name);
    } else {
      root.style.setProperty('--scr-accent', value.accentColor);
      root.style.setProperty('--scr-accent-hover', mixHex(value.accentColor, dark ? '#ffffff' : '#000000', 0.14));
      root.style.setProperty('--scr-accent-quiet', mixHex(value.accentColor, dark ? '#ffffff' : '#1e1538', dark ? 0.27 : 0.24));
      root.style.setProperty('--scr-accent-contrast', mixHex(value.accentColor, dark ? '#ffffff' : '#1e1538', dark ? 0.44 : 0.4));
    }

/* ── La paleta propia de quien apoya ──────────────────────────── */
    /*
     * Se aplica **solo mientras la suscripción está viva**. Si caduca, la app
     * vuelve al tema elegido en vez de quedarse con una paleta que ya no se
     * está pagando; dejarla puesta sería regalar lo que se vende.
     *
     * Va después del acento porque lo pisa a propósito: quien se ha montado
     * una paleta entera ya eligió su acento dentro de ella.
     */
    const custom = value.customTheme;
    if (custom && this.entitlements.isSupporter()) {
      root.dataset['customTheme'] = 'true';
      root.style.setProperty('--scr-bg', custom.background);
      root.style.setProperty('--scr-surface', custom.surface);
      root.style.setProperty('--scr-surface-soft', mixHex(custom.surface, custom.background, 0.4));
      root.style.setProperty('--scr-panel-bg', custom.surface);
      root.style.setProperty('--scr-border', mixHex(custom.surface, custom.accent, 0.22));
      root.style.setProperty('--scr-accent', custom.accent);
      root.style.setProperty('--scr-accent-hover', mixHex(custom.accent, '#ffffff', 0.14));
      root.style.setProperty('--scr-accent-quiet', mixHex(custom.accent, custom.background, 0.55));
      root.style.setProperty('--scr-accent-contrast', mixHex(custom.accent, '#ffffff', 0.44));
      root.style.setProperty('--scr-primary', custom.accent);
    } else {
      delete root.dataset['customTheme'];
      for (const name of CUSTOM_THEME_PROPERTIES) root.style.removeProperty(name);
    }

        root.style.setProperty('--scr-editor-font', `${localeFontStack(value.interfaceLocale, 'editor')}, ${editorFontStack(value.editorFont)}`);
    root.style.setProperty('--scr-locale-ui-font', localeFontStack(value.interfaceLocale, 'ui'));
    root.style.setProperty('--scr-locale-editor-font', localeFontStack(value.interfaceLocale, 'editor'));
    root.style.setProperty('--scr-locale-display-font', localeFontStack(value.interfaceLocale, 'editor'));
    root.style.fontSize = value.textSize === 'compact' ? '93.75%' : value.textSize === 'large' ? '112.5%' : '100%';
    ensureRuntimeAccessibilityStyles();
  }

  private resolveTheme(preference: GlobalSettings['theme']): ResolvedTheme {
    if (preference === 'system') return this.systemTheme?.matches === false ? 'light' : 'dark';
    return preference;
  }
}

/** Todo lo que escribe la paleta propia, para poder retirarlo entero. */
const CUSTOM_THEME_PROPERTIES = [
  '--scr-bg',
  '--scr-surface',
  '--scr-surface-soft',
  '--scr-panel-bg',
  '--scr-border',
  '--scr-primary',
] as const;

const ACCENT_PROPERTIES = [
  '--scr-accent',
  '--scr-accent-hover',
  '--scr-accent-quiet',
  '--scr-accent-contrast',
] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function hasLegacyInterfaceMode(value: unknown): boolean {
  const record = asRecord(value);
  const settings = asRecord(record['settings']);
  const remote = asRecord(record[REMOTE_PREFERENCE_KEY]);
  const remoteSettings = asRecord(remote['settings']);
  return 'interfaceMode' in record
    || 'interfaceMode' in settings
    || 'interfaceMode' in remote
    || 'interfaceMode' in remoteSettings;
}

function newestSnapshot(left: GlobalSettingsSnapshot | null, right: GlobalSettingsSnapshot | null): GlobalSettingsSnapshot | null {
  if (!left) return right;
  if (!right) return left;
  return Date.parse(left.updatedAt) >= Date.parse(right.updatedAt) ? left : right;
}

function snapshotFromFlatPreferences(value: Record<string, unknown>): GlobalSettingsSnapshot | null {
  const recognized = ['interfaceLocale', 'regionLocale', 'timezone', 'theme', 'accentColor', 'textScale', 'reduceMotion', 'editorFont', 'imageQuality', 'syncEnabled', 'ambientEffects', 'backgroundIntensity', 'reduceBackgroundEffects', 'pauseBackgroundAnimation', 'staticBackground', 'soundEffects', 'ambienceSound'].some(key => key in value);
  if (!recognized) return null;
  const theme = typeof value['theme'] === 'string' ? value['theme'].toLowerCase() : undefined;
  const textScale = typeof value['textScale'] === 'string' ? value['textScale'].toUpperCase() : '';
  const editorFont = typeof value['editorFont'] === 'string' ? value['editorFont'].toLowerCase() : undefined;
  const imageQuality = typeof value['imageQuality'] === 'string' ? value['imageQuality'].toLowerCase() : undefined;
  const updatedAt = typeof value['globalSettingsUpdatedAt'] === 'string' && Number.isFinite(Date.parse(value['globalSettingsUpdatedAt']))
    ? value['globalSettingsUpdatedAt']
    : '1970-01-01T00:00:00.000Z';
  const display=initialDisplaySettings();
  return {
    version: 1,
    updatedAt,
    settings: normalizeGlobalSettings({
      interfaceLocale: value['interfaceLocale']??display.interfaceLocale,
      regionLocale: value['regionLocale']??display.regionLocale,
      timezone: value['timezone']??display.timezone,
      theme,
      accentColor: value['accentColor'],
      textSize: textScale === 'SMALL' ? 'compact' : textScale === 'LARGE' ? 'large' : 'comfortable',
      reduceMotion: value['reduceMotion'],
      editorFont,
      imageQuality,
      automaticSync: value['syncEnabled'],
      ambientEffects: value['ambientEffects'],
      backgroundIntensity: value['backgroundIntensity'],
      reduceBackgroundEffects: value['reduceBackgroundEffects'],
      pauseBackgroundAnimation: value['pauseBackgroundAnimation'],
      staticBackground: value['staticBackground'],
      soundEffects: value['soundEffects'],
      soundEffectsVolume: value['soundEffectsVolume'],
      ambienceEnabled: value['ambienceEnabled'],
      ambienceSound: value['ambienceSound'],
      ambienceVolume: value['ambienceVolume'],
      ambienceFocusOnly: value['ambienceFocusOnly'],
      ambienceAutoFocus: value['ambienceAutoFocus'],
      writingGoalDaily: value['writingGoalDaily'],
      writingGoalWeekly: value['writingGoalWeekly'],
      showXp: value['showXp'],
      showAchievements: value['showAchievements'],
      showStreaks: value['showStreaks'],
      showRewards: value['showRewards'],
      gamificationProgress: value['gamificationProgress'],
      notifyObjectives: value['notifyObjectives'],
      notifyStreak: value['notifyStreak'],
      notifyAchievements: value['notifyAchievements'],
      notifyRewards: value['notifyRewards'],
      notifySyncErrors: value['notifySyncErrors'],
      showWordCount: value['showWordCount'],
      showSessionTimer: value['showSessionTimer'],
      showGoal: value['showGoal'],
      highlightCurrentLine: value['highlightCurrentLine'],
      autosaveEnabled: value['autosaveEnabled'],
      keepVersions: value['keepVersions'],
      maxVersions: value['maxVersions'],
      uiDensity: value['uiDensity'],
      conflictStrategy: value['conflictStrategy'],
    }),
  };
}

/**
 * Resolves to the token stacks rather than repeating them: this value is written
 * as an inline custom property on <html>, so a hardcoded family here outranks
 * every themed rule. It used to pin Georgia and silently kept Source Serif 4
 * off the manuscript no matter what the token layer said.
 */
/**
 * The face the manuscript is written in.
 *
 * Deliberately independent from the interface font: the Writer's chrome
 * stays in the UI face while the prose can be whatever the author reads
 * most comfortably for hours. Resolving to `--scr-font-writing` (rather
 * than to a family name) is what keeps the door open for a richer
 * writing-face picker later without touching global typography.
 */
function editorFontStack(value: GlobalSettings['editorFont']): string {
  if (value === 'sans') return 'var(--scr-font-ui)';
  if (value === 'mono') return 'var(--scr-font-mono)';
  return 'var(--scr-font-writing)';
}

function mixHex(source: string, target: string, targetWeight: number): string {
  const from = source.slice(1).match(/.{2}/gu)?.map(value => Number.parseInt(value, 16)) ?? [109, 74, 255];
  const to = target.slice(1).match(/.{2}/gu)?.map(value => Number.parseInt(value, 16)) ?? [255, 255, 255];
  const mixed = from.map((value, index) => Math.round(value * (1 - targetWeight) + to[index] * targetWeight));
  return `#${mixed.map(value => value.toString(16).padStart(2, '0')).join('')}`;
}

function ensureRuntimeAccessibilityStyles(): void {
  if (document.getElementById('scriptoria-preference-styles')) return;
  const style = document.createElement('style');
  style.id = 'scriptoria-preference-styles';
  style.textContent = `html[data-reduce-motion="true"] *,html[data-reduce-motion="true"] *::before,html[data-reduce-motion="true"] *::after{scroll-behavior:auto!important;animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}`;
  document.head.appendChild(style);
}
