import {AccessibleTablistDirective} from '../../shared/accessibility/tablist.directive';
import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { AuthService, SessionService, humanError } from '../../core/services';
import {ObservabilityConfigService} from '../../core/observability/observability.config';
import {OfflineMediaUploadQueued} from '../offline/offline.models';
import { AuthSecurityService } from '../../core/auth-security.service';
import { RewardPersonalizationService } from '../gamification/reward-personalization.service';
import { ConsentPort } from '../monetization/consent.port';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ProfileAvatarComponent } from '../../shared/components/profile-avatar.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { ACCOUNT_DELETION_PHRASE, AccountMaintenanceService } from './account-maintenance.service';
import {
  BackgroundIntensityPreference,
  ConflictStrategy,
  EditorFontPreference,
  GamificationDisplay,
  GlobalSettings,
  ImageQualityPreference,
  OfflineProjectSummary,
  TextSizePreference,
  ThemePreference,
  UiDensity,
  isHexColor,
} from './global-settings.models';
import { GlobalSettingsService } from './global-settings.service';
import { PrivacyModeService } from './privacy-mode.service';
import { CURRENT_LEGAL_VERSIONS } from '../legal/legal.models';
import {
  DEFAULT_EMAIL_PREFERENCES,
  EmailPreferences,
  EmailPreferencesRepository,
} from '../../data/repositories/email-preferences.repository';
import { PushNotificationsService } from '../notifications/push-notifications.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { AdPolicyService } from '../monetization/ad-policy.service';
import { SoundService } from '../../shared/sound/sound.service';
import { AmbienceService } from '../../shared/sound/ambience.service';
import { AmbiencePanelComponent } from '../../shared/sound/ambience-panel.component';
import { ProgressionAccessService } from '../gamification/progression-access.service';
import { AMBIENCE_RECIPES, normalizeAmbienceKey } from '../../shared/sound/ambience';
import { EntitlementsService } from '../monetization/entitlements.service';
import { ScriptoriaI18nService } from '../../shared/i18n/scriptoria-i18n.service';
import { InterfaceLocale } from '../../shared/i18n/scriptoria-i18n.models';

type SettingsAction = string;
type SettingsTab = 'general' | 'data' | 'experience' | 'account' | 'privacy';

type BooleanKeys<T> = { [K in keyof T]: T[K] extends boolean ? K : never }[keyof T];
type BooleanGlobalSetting = BooleanKeys<GlobalSettings>;

const ALLOWED_AVATAR_TYPES: ReadonlySet<string> = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

@Component({
  standalone: true,
  imports: [AccessibleTablistDirective, LocalizedDatePipe, AmbiencePanelComponent, AdvancedSectionComponent, CommonModule, RouterLink, IonContent, IonSpinner, ScriptoriaIconComponent, ProfileAvatarComponent, VisualAssetComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page settings-page" data-scr-motion-page="settings">
        <header>
          <a routerLink="/home">{{ tr('← Proyectos') }}</a>
          <span class="persistence" [attr.data-state]="preferences.persistenceState()">{{tr(preferences.persistenceMessage())}}</span>
        </header>

        <p class="eyebrow">{{ tr('Tu espacio de escritura') }}</p>
        <h1 data-scr-motion-node="heading">{{ tr('Configuración') }}</h1>
        <p class="intro muted">{{ tr('Ajusta cada aspecto de Scriptoria: apariencia, datos, experiencia y cuenta.') }}</p>
        <p class="error" role="alert" *ngIf="error()">{{tr(error())}}</p>
        <p class="success-banner" role="status" *ngIf="message()">{{tr(message())}}</p>

        <div class="settings-layout">
        <div class="settings-tabs" role="tablist" scrTablist [attr.aria-label]="tr('Categorías de configuración')" data-scr-motion-node="panel">
          @for (tab of tabs; track tab.id) {
            <button type="button" role="tab" [id]="'settings-tab-'+tab.id" aria-controls="settings-panel" [attr.aria-selected]="selectedTab() === tab.id" [class.active]="selectedTab() === tab.id" (click)="selectedTab.set(tab.id)">
              <app-icon [name]="tab.icon" size="15" />
              <span>{{ tab.label }}</span>
            </button>
          }
        </div>

        <div class="settings-content" id="settings-panel" role="tabpanel" [attr.aria-labelledby]="'settings-tab-'+selectedTab()" tabindex="0">
        @if (selectedTab() === 'general') {
          <section class="settings-section">
            <h2>{{ tr('Experiencia de proyectos nuevos') }}</h2>
            <label class="setting-row"><span><strong>{{ tr('¿Cómo quieres empezar?') }}</strong><small>{{ tr('Cada proyecto conserva su propia elección.') }}</small></span>
              <select [value]="preferences.settings().defaultExperienceMode" (change)="preferences.update({defaultExperienceMode: $any($event.target).value})">
                <option value="SIMPLE">{{ tr('Simple — recomendado') }}</option><option value="ADVANCED">{{ tr('Avanzado') }}</option>
              </select>
            </label>
          </section>
          <section class="settings-section">
            <div class="section-heading"><div><h2>{{i18n.t('settings.language.title')}}</h2></div><small>{{ tr('Se aplica al instante') }}</small></div>
            <label class="setting-row">
              <span><strong>{{i18n.t('settings.language.interface')}}</strong><small>{{i18n.t('settings.language.hint')}}</small></span>
              <select [value]="preferences.settings().interfaceLocale" (change)="setInterfaceLocale($event)">
                <option *ngFor="let option of i18n.interfaceLanguageOptions" [value]="option.value" [selected]="option.value === preferences.settings().interfaceLocale">{{option.label}}</option>
              </select>
            </label>
            <label class="setting-row">
              <span><strong>{{i18n.t('settings.language.region')}}</strong><small>{{ tr('Fechas, números y listas se muestran con este formato.') }}</small></span>
              <select [value]="preferences.settings().regionLocale" (change)="setRegionLocale($event)">
                @for (option of i18n.regionalFormatOptions(); track option.value) {
                  <option [value]="option.value" [selected]="option.value === preferences.settings().regionLocale">{{option.label}}</option>
                }
              </select>
            </label>
            <label class="setting-row">
              <span><strong>{{i18n.t('settings.language.timezone')}}</strong><small>{{ tr('Se usa al presentar horas, fechas y actividad.') }}</small></span>
              <select [value]="preferences.settings().timezone" (change)="setTimezone($event)">
                <option *ngIf="!hasListedTimezone()" [value]="preferences.settings().timezone">{{preferences.settings().timezone}}</option>
                <option *ngFor="let zone of timezoneOptions" [value]="zone.value" [selected]="zone.value === preferences.settings().timezone">{{zone.label}}</option>
              </select>
            </label>
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Apariencia') }}</p><h2>{{ tr('Tema y lectura') }}</h2></div><small>{{ tr('Se aplica al instante') }}</small></div>
            <fieldset class="theme-picker">
              <legend>{{ tr('Tema') }}</legend>
              <button type="button" *ngFor="let item of themes" [class.selected]="preferences.settings().theme === item.value" (click)="setTheme(item.value, $event)">
                <span class="theme-swatch" [attr.data-theme]="item.value"></span><strong>{{item.label}}</strong><small>{{item.description}}</small>
              </button>
            </fieldset>

            <!-- Temas temáticos: mismos tokens, misma persistencia y mismo
                 abandono que el resto del catálogo; solo cambian la paleta y
                 la atmósfera asociada al theme activo. -->
            <fieldset class="theme-picker thematic-picker">
              <legend>{{ tr('Temas temáticos') }}</legend>
              <button type="button" *ngFor="let item of thematicThemes" [class.selected]="preferences.settings().theme === item.value" (click)="setTheme(item.value, $event)">
                <span class="theme-swatch" [attr.data-theme]="item.value"></span><strong>{{item.label}}</strong><small>{{item.description}}</small>
                <em class="theme-state">{{ preferences.settings().theme === item.value ? tr('Activo') : tr('Aplicar') }}</em>
              </button>
            </fieldset>

<scr-advanced-section [label]="tr('Personalizar colores')">            <!-- El modo aleatorio no es un tema más, así que no va en el
                 selector: es una tarde en la que Scriptoria elige por ti. -->
            <div class="setting-row random-theme" [class.on]="rewards.randomThemeOn()">
              <div>
                <label>{{ tr('Modo aleatorio') }}</label>
                <small>
                  @if (rewards.randomThemeOn()) {
                    {{ tr('Scriptoria elige tu paleta y la cambia cada hora. {p0}.', {p0: (rewards.randomThemeLeft())}) }}} @else if (randomThemePoolSize() < 2) {
                    {{ tr('Sortear necesita al menos dos paletas desbloqueadas en el cofre. Tienes {p0}.', {p0: (randomThemePoolSize())}) }}} @else {
                    {{ tr('Un anuncio abre 12 horas en las que Scriptoria elige tu paleta y la cambia cada hora. Sortea entre las {p0} que ya tienes.', {p0: (randomThemePoolSize())}) }}}
                </small>
                @if (rewards.randomThemeError(); as problema) {
                  <small class="error-text">{{ problema }}</small>
                }
                @if (randomThemeNotice(); as aviso) {
                  <small class="notice-text">{{ aviso }}</small>
                }
              </div>
              @if (rewards.randomThemeOn()) {
                <button type="button" class="ghost" [disabled]="rewards.randomThemeBusy()" (click)="stopRandomTheme()">
                  {{ rewards.randomThemeBusy() ? tr('Apagando…') : tr('Apagar') }}
                </button>
              } @else {
                <button
                  type="button"
                  class="primary"
                  [disabled]="rewards.randomThemeBusy() || randomThemePoolSize() < 2"
                  (click)="startRandomTheme()"
                >
                  {{ rewards.randomThemeBusy() ? tr('Abriendo…') : tr('Ver anuncio · 12 h') }}
                </button>
              }
            </div>

            <!-- La paleta propia. Solo para quien apoya, y solo mientras
                 apoye: si caduca, la app vuelve a su tema. -->
            @if (entitlements.isSupporter()) {
              <div class="setting-row custom-theme">
                <div>
                  <label>{{ tr('Tu tema') }}</label>
                  <small>

                    {{ tr('Tres colores y la app entera es tuya: el fondo, los paneles y el acento. Se combina con cualquier fondo animado que tengas equipado.') }}
                    {{ tr('El contraste de lectura se ajusta sin cambiar tu paleta guardada.') }}
                  </small>
                </div>
                <div class="custom-theme-controls">
                  <label><span>{{ tr('Fondo') }}</span><input type="color" [value]="customThemeValue('background')" (input)="setCustomTheme('background', $event)" /></label>
                  <label><span>{{ tr('Paneles') }}</span><input type="color" [value]="customThemeValue('surface')" (input)="setCustomTheme('surface', $event)" /></label>
                  <label><span>{{ tr('Acento') }}</span><input type="color" [value]="customThemeValue('accent')" (input)="setCustomTheme('accent', $event)" /></label>
                  @if (preferences.settings().customTheme) {
                    <button type="button" class="ghost" (click)="clearCustomTheme()">{{ tr('Quitar') }}</button>
                  }
                </div>
              </div>
            }

            <div class="setting-row color-row">
              <div><label for="accent">{{ tr('Color de acento') }}</label><small>{{ tr('Guía botones, enlaces y estados activos sin teñir todo el espacio.') }}</small></div>
              <div class="color-control">
                <button type="button" class="color-dot" *ngFor="let color of accentColors" [style.background]="color" [class.active]="preferences.settings().accentColor === color" [attr.aria-label]="tr('Usar color {p0}', {p0: (color)})" (click)="setAccent(color)"></button>
                <input id="accent" type="color" [value]="preferences.settings().accentColor" (input)="setAccentFromEvent($event)" [attr.aria-label]="tr('Color personalizado')">
              </div>
            </div>
</scr-advanced-section>            <label class="setting-row switch-row">
              <span><strong>{{ tr('Reducir animaciones') }}</strong><small>{{ tr('Minimiza transiciones y movimientos en toda la aplicación.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().reduceMotion" (change)="setBoolean('reduceMotion', $event)">
            </label>
<scr-advanced-section [label]="tr('Sonido y ambiente')">            <label class="setting-row switch-row">
              <span>
                <strong>{{ tr('Efectos de sonido') }}</strong>
                <small>{{ tr('Avisos breves para progreso, recompensas y momentos importantes. Nunca para teclear o navegar.') }}</small>
              </span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().soundEffects" (change)="setSound($event)">
            </label>

            @if (preferences.settings().soundEffects) {
              <div class="setting-row slider-row">
                <div><label for="effects-volume">{{ tr('Volumen de efectos') }}</label><small>{{ tr('Independiente del ambiente y del volumen multimedia del dispositivo.') }}</small></div>
                <input id="effects-volume" type="range" min="0" max="100" step="5"
                  [value]="preferences.settings().soundEffectsVolume" (input)="setSoundVolume($event)" />
              </div>
            }

            <div class="setting-row"><div><strong>{{ tr('Música y ambiente') }}</strong><small>{{ tr('Mezcla continua, volúmenes independientes y temporizador. Incluye audio sin conexión.') }}</small></div><app-ambience-panel /></div>
</scr-advanced-section>            <label class="setting-row switch-row">
              <span>
                <strong>{{ tr('Modo privacidad') }}</strong>
                <small>

                  {{ tr('Difumina títulos, portadas y fragmentos del manuscrito para leer en público. Es discreción visual, no seguridad: no bloquea la aplicación ni cifra nada.') }}
                </small>
              </span>
              <input type="checkbox" role="switch" [checked]="privacy.enabled()" (change)="setPrivacy($event)">
            </label>
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Escritura') }}</p><h2>{{ tr('Objetivos y sesiones') }}</h2></div></div>
            <label class="setting-row slider-row">
              <span><strong>{{ tr('Objetivo diario') }}</strong><small>{{ tr('Palabras por día.') }}</small></span>
              <input type="number" min="0" max="10000" step="100" [value]="preferences.settings().writingGoalDaily" (change)="setNumber('writingGoalDaily', $event)">
            </label>
            <label class="setting-row slider-row">
              <span><strong>{{ tr('Objetivo semanal') }}</strong><small>{{ tr('Palabras por semana.') }}</small></span>
              <input type="number" min="0" max="50000" step="500" [value]="preferences.settings().writingGoalWeekly" (change)="setNumber('writingGoalWeekly', $event)">
            </label>
          </section>

          <scr-advanced-section [label]="tr('Comportamiento del editor')"><section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Editor') }}</p><h2>{{ tr('Redacción') }}</h2></div></div>
            <label class="setting-row">
              <span><strong>{{ tr('Fuente del editor') }}</strong><small>{{ tr('Solo cambia el manuscrito; la interfaz conserva su jerarquía.') }}</small></span>
              <select [value]="preferences.settings().editorFont" (change)="setEditorFont($event)">
                <option *ngFor="let opt of fontOptions" [value]="opt.value">{{ opt.label }}</option>
              </select>
            </label>
            <label class="setting-row">
              <span><strong>{{ tr('Calidad de imágenes') }}</strong><small>{{ tr('Controla la resolución de las próximas imágenes que subas.') }}</small></span>
              <select [value]="preferences.settings().imageQuality" (change)="setImageQuality($event)">
                <option *ngFor="let opt of qualityOptions" [value]="opt.value">{{ opt.label }}</option>
              </select>
            </label>
            <label class="setting-row">
              <span><strong>{{ tr('Tamaño de texto') }}</strong><small>{{ tr('Escala de toda la interfaz.') }}</small></span>
              <select [value]="preferences.settings().textSize" (change)="setTextSize($event)"><option value="compact">{{ tr('Compacto') }}</option><option value="comfortable">{{ tr('Cómodo') }}</option><option value="large">{{ tr('Grande') }}</option></select>
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Densidad de interfaz') }}</strong><small>{{ tr('Controla el espaciado vertical entre elementos.') }}</small></span>
              <select class="inline-select" [value]="preferences.settings().uiDensity" (change)="setUiDensity($event)">
                <option *ngFor="let opt of uiDensityOptions" [value]="opt.value">{{ opt.label }}</option>
              </select>
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Mostrar contador de palabras') }}</strong><small>{{ tr('En el editor.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().showWordCount" (change)="setBoolean('showWordCount', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Mostrar tiempo de sesión') }}</strong><small>{{ tr('Duración de la sesión activa en el editor.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().showSessionTimer" (change)="setBoolean('showSessionTimer', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Mostrar objetivo') }}</strong><small>{{ tr('Indicador de progreso en el editor.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().showGoal" (change)="setBoolean('showGoal', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Resaltar línea actual') }}</strong><small>{{ tr('Destaca la línea donde estás escribiendo.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().highlightCurrentLine" (change)="setBoolean('highlightCurrentLine', $event)">
            </label>
          </section></scr-advanced-section>

          <scr-advanced-section [label]="tr('Visualización del progreso')"><section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Gamificación') }}</p><h2>{{ tr('Progreso narrativo') }}</h2></div><small>{{ tr('Solo controla visualización') }}</small></div>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Mostrar XP') }}</strong><small>{{ tr('Puntos de experiencia en el panel.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().showXp" (change)="setBoolean('showXp', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Mostrar logros') }}</strong><small>{{ tr('Notificaciones y lista de logros.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().showAchievements" (change)="setBoolean('showAchievements', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Mostrar rachas') }}</strong><small>{{ tr('Racha diaria y semanal.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().showStreaks" (change)="setBoolean('showStreaks', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Mostrar recompensas') }}</strong><small>{{ tr('Colección y bóveda de recompensas.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().showRewards" (change)="setBoolean('showRewards', $event)">
            </label>
            <label class="setting-row">
              <span><strong>{{ tr('Progreso mientras escribo') }}</strong><small>{{ tr('Cuándo mostrar el progreso de sesión.') }}</small></span>
              <select [value]="preferences.settings().gamificationProgress" (change)="setGamificationProgress($event)">
                <option *ngFor="let opt of gifProgressOptions" [value]="opt.value">{{ opt.label }}</option>
              </select>
            </label>
          </section></scr-advanced-section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Notificaciones') }}</p><h2>{{ tr('Avisos internos') }}</h2></div></div>
            <div class="setting-row notification-device-row">
              <span>
                <strong>{{ tr('Notificaciones del dispositivo') }}</strong>
                <small>{{ tr(push.permissionMessage()) }}</small>
              </span>
              @if (push.permissionStatus() === 'not-determined' || push.permissionStatus() === 'error') {
                <button type="button" class="secondary compact" [disabled]="push.requestingPermission()" (click)="requestPushPermission()">
                  {{ push.requestingPermission() ? tr('Abriendo…') : tr('Activar') }}
                </button>
              } @else if (push.permissionStatus() === 'blocked') {
                <button type="button" class="secondary compact" [disabled]="push.requestingPermission()" (click)="openPushSystemSettings()">
                  {{ push.requestingPermission() ? tr('Abriendo…') : tr('Abrir ajustes') }}
                </button>
              } @else if (push.permissionStatus() === 'granted') {
                <span class="permission-state granted">{{ tr('Activas') }}</span>
              } @else {
                <span class="permission-state">{{ tr('No disponible') }}</span>
              }
            </div>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Objetivos') }}</strong><small>{{ tr('Recordatorio al completar metas diarias/semanales.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().notifyObjectives" (change)="setBoolean('notifyObjectives', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Racha') }}</strong><small>{{ tr('Alerta por racha activa o pérdida de racha.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().notifyStreak" (change)="setBoolean('notifyStreak', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Logros y recompensas') }}</strong><small>{{ tr('Notificaciones de nuevos desbloqueos.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().notifyAchievements" (change)="setBoolean('notifyAchievements', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Errores de sincronización') }}</strong><small>{{ tr('Advertencia cuando falle la sincronización.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().notifySyncErrors" (change)="setBoolean('notifySyncErrors', $event)">
            </label>
            <div class="setting-row">
              <span><strong>{{ tr('No molestar') }}</strong><small>{{ tr('Franja en tu hora local ({p0}) sin avisos. Las alertas de seguridad se envían igualmente.', {p0: (preferences.settings().timezone)}) }}</small></span>
              <div style="display:flex;align-items:center;gap:8px">
                <select [value]="preferences.settings().quietHoursStart ?? ''" (change)="setQuietHour('quietHoursStart', $event)" [attr.aria-label]="tr('Hora de inicio del silencio')">
                  <option value="">{{ tr('Sin franja') }}</option>
                  @for (hour of hours; track hour) { <option [value]="hour">{{ formatHour(hour) }}</option> }
                </select>
                <span aria-hidden="true">→</span>
                <select [value]="preferences.settings().quietHoursEnd ?? ''" (change)="setQuietHour('quietHoursEnd', $event)" [attr.aria-label]="tr('Hora de fin del silencio')">
                  <option value="">{{ tr('Sin franja') }}</option>
                  @for (hour of hours; track hour) { <option [value]="hour">{{ formatHour(hour) }}</option> }
                </select>
              </div>
            </div>
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Legal') }}</p><h2>{{ tr('Privacidad y condiciones') }}</h2></div></div>
            <p class="section-sub">{{ tr('Puedes consultar en cualquier momento qué datos tratamos y por qué. El documento viaja dentro de la aplicación, así que se lee también sin conexión.') }}</p>
            <div class="maintenance-list">
              <article>
                <div><strong>{{ tr('Política de privacidad') }}</strong><small>{{ tr('Versión {p0} · qué datos tratamos, quién más los ve y tus derechos.', {p0: (privacyVersion)}) }}</small></div>
                <a class="text-link" routerLink="/legal/privacidad">{{ tr('Leer') }}</a>
              </article>
              <article>
                <div><strong>{{ tr('Términos y condiciones') }}</strong><small>{{ tr('Versión {p0} · tu obra es tuya, cómo funcionan los planes y qué esperar del servicio.', {p0: (termsVersion)}) }}</small></div>
                <a class="text-link" routerLink="/legal/condiciones">{{ tr('Leer') }}</a>
              </article>
            </div>
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Correo') }}</p><h2>{{ tr('Qué te enviamos por email') }}</h2></div></div>
            <p class="section-sub">{{ tr('Los avisos de seguridad y los relativos a tu cuenta —restablecer contraseña, accesos nuevos— se envían siempre. No se pueden desactivar porque sin ellos podrías perder el acceso a tu cuenta.') }}</p>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Correo de producto') }}</strong><small>{{ tr('Tu export está listo, resumen de respaldo, cambios en tu suscripción.') }}</small></span>
              <input type="checkbox" role="switch" [disabled]="emailBusy()" [checked]="!emailPreferences().productOptedOut" (change)="setProductEmail($event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Novedades de Scriptoria') }}</strong><small>{{ tr('Nuevas funciones y consejos de escritura. Desactivado salvo que lo actives.') }}</small></span>
              <input type="checkbox" role="switch" [disabled]="emailBusy()" [checked]="emailPreferences().marketingOptedIn" (change)="setMarketingEmail($event)">
            </label>
            @if (emailError()) { <p class="section-sub" style="color:var(--scr-danger)">{{ tr(emailError()) }}</p> }
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Accesibilidad') }}</p><h2>{{ tr('Lectura y movimiento') }}</h2></div></div>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Reducir animaciones') }}</strong><small>{{ tr('Minimiza transiciones y movimientos.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().reduceMotion" (change)="setBoolean('reduceMotion', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Efectos ambientales') }}</strong><small>{{ tr('Partículas, estrellas, lluvia y otros efectos visuales en el editor.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().ambientEffects" (change)="setBoolean('ambientEffects', $event)">
            </label>
            <label class="setting-row">
              <span><strong>{{ tr('Tamaño de texto') }}</strong><small>{{ tr('Escala general de la interfaz.') }}</small></span>
              <select [value]="preferences.settings().textSize" (change)="setTextSize($event)"><option value="compact">{{ tr('Compacto') }}</option><option value="comfortable">{{ tr('Cómodo') }}</option><option value="large">{{ tr('Grande') }}</option></select>
            </label>
            <label class="setting-row">
              <span><strong>{{ tr('Densidad de interfaz') }}</strong><small>{{ tr('Espaciado vertical entre elementos.') }}</small></span>
              <select [value]="preferences.settings().uiDensity" (change)="setUiDensity($event)">
                <option *ngFor="let opt of uiDensityOptions" [value]="opt.value">{{ opt.label }}</option>
              </select>
            </label>
          </section>
        }

        @if (selectedTab() === 'data') {
          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Protección') }}</p><h2>{{ tr('Estado de tus obras') }}</h2></div></div>
            <div class="status-card">
              <div class="status-item"><span class="label">{{ tr('Guardado automático') }}</span><span class="value ok">{{ tr('Activo') }}</span></div>
              <div class="status-item"><span class="label">{{ tr('Sincronización') }}</span><span class="value" [class.ok]="maintenanceOnline()" [class.bad]="!maintenanceOnline()">{{ maintenanceOnline() ? tr('Conectado') : tr('Sin conexión') }}</span></div>
              <div class="status-item"><span class="label">{{ tr('Copia local') }}</span><span class="value ok">{{ tr('Disponible') }}</span></div>
              <div class="status-item"><span class="label">{{ tr('Respaldo') }}</span><span class="value ok">{{ tr('Exportable') }}</span></div>
              <div class="status-item"><span class="label">{{ tr('Cambios pendientes') }}</span><span class="value" [class.ok]="pendingCount() === 0" [class.warn]="pendingCount() > 0">{{ pendingCount() }} {{ pendingCount() === 1 ? tr('cambio') : tr('cambios') }}</span></div>
              <div class="status-item"><span class="label">{{ tr('Última sincronización') }}</span><span class="value" style="font-size:.85rem">{{ preferences.persistenceState() === 'synced' ? tr('Sincronizado') : preferences.persistenceState() === 'local' ? tr('Local') : tr('Pendiente') }}</span></div>
            </div>
          </section>

          <scr-advanced-section [label]="tr('Autoguardado y versiones')"><section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Guardado') }}</p><h2>{{ tr('Autoguardado y versiones') }}</h2></div></div>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Autoguardado') }}</strong><small>{{ tr('Guarda automáticamente mientras escribes.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().autosaveEnabled" (change)="setBoolean('autosaveEnabled', $event)">
            </label>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Conservar versiones') }}</strong><small>{{ tr('Mantiene un historial de versiones de cada documento.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().keepVersions" (change)="setBoolean('keepVersions', $event)">
            </label>
            @if (preferences.settings().keepVersions) {
              <label class="setting-row slider-row">
                <span><strong>{{ tr('Límite de versiones') }}</strong><small>{{ tr('Número máximo de versiones por documento.') }}</small></span>
                <input type="number" min="5" max="200" step="5" [value]="preferences.settings().maxVersions" (change)="setNumber('maxVersions', $event)">
              </label>
            }
          </section></scr-advanced-section>

          <scr-advanced-section [label]="tr('Sincronización')"><section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Sincronización') }}</p><h2>{{ tr('Red y datos') }}</h2></div><span class="network" [class.offline]="!maintenanceOnline()">● {{maintenanceOnline() ? tr('Con conexión') : tr('Sin conexión')}}</span></div>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Sincronización automática') }}</strong><small>{{ tr('Envía borradores pendientes al recuperar la conexión.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().automaticSync" (change)="setBoolean('automaticSync', $event)">
            </label>
            <label class="setting-row">
              <span><strong>{{ tr('Resolver conflictos') }}</strong><small>{{ tr('Cómo actuar cuando un cambio local y remoto entran en conflicto.') }}</small></span>
              <select [value]="preferences.settings().conflictStrategy" (change)="setConflictStrategy($event)">
                <option *ngFor="let opt of conflictOptions" [value]="opt.value">{{ opt.label }}</option>
              </select>
            </label>
            <button type="button" class="secondary action-button" [disabled]="busy()" (click)="syncNow()">{{busy() === 'sync' ? tr('Sincronizando…') : tr('Sincronizar ahora')}}</button>
          </section></scr-advanced-section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Respaldo') }}</p><h2>{{ tr('Exportación y recuperación') }}</h2></div></div>
            <p class="section-sub">{{ tr('Exporta tus datos y borradores. El JSON de cuenta no incluye archivos binarios remotos ni datos alojados exclusivamente por proveedores.') }}</p>
            <div class="backup-actions">
              <button type="button" class="secondary compact" [disabled]="busy()" (click)="exportData()">{{busy() === 'export' ? tr('Preparando…') : tr('Exportar datos de cuenta')}}</button>
              <a class="secondary compact action-link" routerLink="/projects" style="display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:8px 14px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);text-decoration:none;font-size:.78rem">{{ tr('Exportar proyecto') }}</a>
            </div>
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Almacenamiento') }}</p><h2>{{ tr('Contenido local') }}</h2></div></div>
            <div class="storage-categories">
              <div class="storage-item"><div class="storage-item-info"><strong>{{ tr('Proyectos offline') }}</strong><small>{{ tr('Copias locales de proyectos') }}</small></div><span style="font-size:.82rem;color:var(--scr-muted)">{{ offlineProjects().length }} {{ offlineProjects().length === 1 ? tr('proyecto') : tr('proyectos') }}</span></div>
              <div class="storage-item"><div class="storage-item-info"><strong>{{ tr('Preferencias y caché') }}</strong><small>{{ tr('Configuración y archivos temporales') }}</small></div><button type="button" class="storage-item-action" [disabled]="busy()" (click)="clearCache()">{{busy() === 'cache' ? '…' : tr('Limpiar caché')}}</button></div>
              <div class="storage-item"><div class="storage-item-info"><strong>{{ tr('Versiones') }}</strong><small>{{ tr('Historial de documentos conservados') }}</small></div><span style="font-size:.82rem;color:var(--scr-muted)">{{ preferences.settings().keepVersions ? tr('Activo') : tr('Inactivo') }}</span></div>
            </div>
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Offline') }}</p><h2>{{ tr('Proyectos sin conexión') }}</h2></div><span class="count">{{offlineProjects().length}}</span></div>
            <div class="loading-row" *ngIf="loadingOffline()"><ion-spinner></ion-spinner><span>{{ tr('Cargando copias locales…') }}</span></div>
            <div class="empty-inline" *ngIf="!loadingOffline() && !offlineProjects().length"><strong>{{ tr('No hay copias offline') }}</strong><small>{{ tr('Los borradores que guardes sin conexión aparecerán aquí.') }}</small></div>
            <article class="offline-project" *ngFor="let project of offlineProjects(); trackBy: trackProject">
              <div><h3>{{project.title}}</h3><p>{{ tr('{p0} {p1} · {p2} por enviar', {p0: (project.records), p1: (project.records === 1 ? tr('borrador') : tr('borradores')), p2: (project.pending + project.local)}) }}<span *ngIf="project.conflicts"> {{ tr('· {p0} en conflicto', {p0: (project.conflicts)}) }}</span></p><small>{{ tr('Editado {p0}', {p0: (project.lastEditedAt | scrDate:'short')}) }}</small></div>
              <div class="project-actions"><a class="text-link" [routerLink]="['/projects', project.projectId, 'offline']">{{ tr('Gestionar') }}</a><button type="button" [disabled]="busy()" (click)="removeOffline(project)">{{busy() === 'offline-' + project.projectId ? tr('Borrando…') : tr('Borrar copia local')}}</button></div>
            </article>
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Importar / Exportar') }}</p><h2>{{ tr('Formatos') }}</h2></div></div>
            <p class="section-sub">{{ tr('Scriptoria puede exportar tus proyectos en varios formatos.') }}</p>
            <div class="maintenance-list">
              <article><div><strong>JSON</strong><small>{{ tr('Respaldo completo del proyecto (metadatos, contenido, relaciones).') }}</small></div><a class="text-link" routerLink="/projects">{{ tr('Ir a proyecto → Exportar') }}</a></article>
              <article><div><strong>Markdown</strong><small>{{ tr('Manuscrito legible y apéndices narrativos.') }}</small></div><a class="text-link" routerLink="/projects">{{ tr('Ir a proyecto → Exportar') }}</a></article>
              <article><div><strong>PDF</strong><small>{{ tr('Documento paginado listo para impresión.') }}</small></div><a class="text-link" routerLink="/projects">{{ tr('Ir a proyecto → Exportar') }}</a></article>
              <article><div><strong>{{ tr('Datos de cuenta') }}</strong><small>{{ tr('JSON de proyectos propios, fichas, documentos y borradores. No incluye binarios remotos.') }}</small></div><button type="button" class="secondary compact" [disabled]="busy()" (click)="exportData()">{{busy() === 'export' ? '…' : tr('Exportar')}}</button></article>
            </div>
          </section>
        }

        @if (selectedTab() === 'experience') {
          <scr-advanced-section [label]="tr('Personalización del tema')"><section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Temas') }}</p><h2>{{ tr('Experiencia visual') }}</h2></div><small>{{ tr('De tu colección') }}</small></div>
            <p class="section-sub">{{ tr('Tema activo:') }} <strong>{{ rewards.equippedThemeName() }}</strong>{{ tr('. Puedes cambiarlo desde tu colección de recompensas.') }}</p>
            <div class="backup-actions">
              <a class="secondary compact action-link" routerLink="/gamification/profile" style="display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:8px 14px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);text-decoration:none;font-size:.78rem">{{ tr('Ir a mi colección') }}</a>
              <a class="secondary compact action-link" routerLink="/tema-premium" style="display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:8px 14px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);text-decoration:none;font-size:.78rem">{{ tr('Crear mi tema Premium') }}</a>
            </div>
            <p class="section-sub">{{ tr('Con Premium puedes crear tu propia apariencia —colores, tipografía, fondo, partículas y sonido— y guardarla en presets. Sin Premium puedes ver la vista previa.') }}</p>
            <label class="setting-row switch-row">
              <span><strong>{{ tr('Efectos ambientales') }}</strong><small>{{ tr('Atmósfera del fondo equipado. Nunca debe cubrir el contenido.') }}</small></span>
              <input type="checkbox" role="switch" [checked]="preferences.settings().ambientEffects" (change)="setBoolean('ambientEffects', $event)">
            </label>
            @if (preferences.settings().ambientEffects) {
              <label class="setting-row">
                <span><strong>{{ tr('Intensidad del fondo') }}</strong><small>{{ tr('Las vistas de lectura aplican además un límite automático.') }}</small></span>
                <select [value]="preferences.settings().backgroundIntensity" (change)="setBackgroundIntensity($event)">
                  <option *ngFor="let option of backgroundIntensityOptions" [value]="option.value">{{ option.label }}</option>
                </select>
              </label>
              <label class="setting-row switch-row">
                <span><strong>{{ tr('Reducir efectos') }}</strong><small>{{ tr('Menos capas, brillo y partículas sin perder el concepto.') }}</small></span>
                <input type="checkbox" role="switch" [checked]="preferences.settings().reduceBackgroundEffects" (change)="setBoolean('reduceBackgroundEffects', $event)">
              </label>
              <label class="setting-row switch-row">
                <span><strong>{{ tr('Pausar animación') }}</strong><small>{{ tr('Mantiene visible el fondo en su fotograma actual.') }}</small></span>
                <input type="checkbox" role="switch" [disabled]="preferences.settings().staticBackground" [checked]="preferences.settings().pauseBackgroundAnimation" (change)="setBoolean('pauseBackgroundAnimation', $event)">
              </label>
              <label class="setting-row switch-row">
              <span><strong>{{ tr('Fondo estático') }}</strong><small>{{ tr('Conserva luces y partículas sin movimiento.') }}</small></span>
                <input type="checkbox" role="switch" [checked]="preferences.settings().staticBackground" (change)="setBoolean('staticBackground', $event)">
              </label>
            }
            <p class="readability-note">{{ tr('En editor, biblioteca, colección, perfil y configuración Scriptoria reduce automáticamente el protagonismo del fondo.') }}</p>
          </section></scr-advanced-section>

          <scr-advanced-section [label]="tr('Equipamiento visual')"><section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Colección') }}</p><h2>{{ tr('Cosméticos equipados') }}</h2></div></div>
            <div class="status-card">
              <div class="status-item"><span class="label">{{ tr('Tema') }}</span><span class="value" style="font-size:.9rem">{{ rewards.equippedThemeName() }}</span></div>
              <div class="status-item"><span class="label">{{ tr('Marco de perfil') }}</span><span class="value" style="font-size:.9rem">{{ rewards.equippedReward('PROFILE_FRAME')?.name ?? tr('Ninguno') }}</span></div>
              <div class="status-item"><span class="label">{{ tr('Fondo de perfil') }}</span><span class="value" style="font-size:.9rem">{{ rewards.equippedReward('PROFILE_BACKGROUND')?.name ?? tr('Ninguno') }}</span></div>
              <div class="status-item"><span class="label">{{ tr('Fuente') }}</span><span class="value" style="font-size:.9rem">{{ rewards.equippedReward('FONT')?.name ?? tr('Predeterminada') }}</span></div>
            </div>
          </section></scr-advanced-section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Sonido') }}</p><h2>{{ tr('Audio') }}</h2></div></div>
            <p class="section-sub">{{ tr('Música instrumental y ambientes sin conexión, con mezcla y temporizador.') }}</p><app-ambience-panel />
          </section>
        }

        @if (selectedTab() === 'account') {
          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Perfil') }}</p><h2>{{ tr('Tu identidad') }}</h2></div></div>
            <div class="profile-card" data-scr-motion-node="card">
              <app-visual-asset class="profile-cosmetics-art" assetKey="profileCosmeticsAtmosphere" />
              <app-profile-avatar
                class="profile-avatar"
                [url]="avatarPreview() ?? avatarUrl()"
                [initials]="displayNameLetter()"
                [size]="80"
                [alt]="tr('Avatar de perfil')"
              />
              <div class="profile-info" style="display:grid;gap:6px;flex:1">
                <label style="display:grid;gap:4px"><strong>{{ tr('Nombre público') }}</strong>
                  <input type="text" style="min-height:46px;padding:10px 12px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);max-width:320px" [value]="displayName()" (change)="saveDisplayName($event)" [placeholder]="tr('Tu nombre de escritor')" />
                </label>
                <div class="profile-actions">
                  <button type="button" class="primary" (click)="triggerAvatarInput()">{{ avatarUrl() ? tr('Cambiar foto') : tr('Subir foto') }}</button>
                  @if (avatarUrl()) {
                    <button type="button" class="danger" [disabled]="avatarSaving()" (click)="removeAvatarAction()">{{ tr('Eliminar foto') }}</button>
                  }
                  @if (avatarFile()) {
                    <button type="button" class="primary" [disabled]="avatarSaving()" (click)="saveAvatar()">{{ avatarSaving() ? tr('Subiendo…') : tr('Guardar foto') }}</button>
                    <button type="button" (click)="cancelAvatarPreview()">{{ tr('Cancelar') }}</button>
                  }
                  <input [attr.aria-label]="tr('Imagen de perfil')" #avatarInput type="file" accept="image/jpeg,image/png,image/webp,image/avif" style="display:none" (change)="onAvatarFileSelected($event)" />
                </div>
                @if (avatarError()) {
                  <small style="color:var(--scr-danger)">{{ tr(avatarError()) }}</small>
                }
                @if(sessions.user();as account){<a [routerLink]="['/projects',account.id,'offline']">{{ tr('Ver cargas de foto pendientes') }}</a>}
              </div>
            </div>
            <div class="setting-row" style="border-top:1px solid var(--scr-border);margin-top:8px">
              <span><strong>{{ tr('Email') }}</strong><small>{{ userEmail() }}</small></span>
            </div>
            <div class="setting-row">
              <span><strong>{{ tr('Apoya Scriptoria') }}</strong><small>{{ tr('Ayuda al desarrollador · sin anuncios y más libertad creativa.') }}</small></span>
              <a class="text-link" routerLink="/apoyo">{{ tr('Ver plan') }}</a>
            </div>
          </section>

          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Seguridad') }}</p><h2>{{ tr('Acceso y sesión') }}</h2></div></div>
            <div class="maintenance-list">
              <article><div><strong>{{ tr('Seguridad de la cuenta') }}</strong><small>{{ tr('Correo verificado, contraseña, autenticador y sesiones.') }}</small></div><a class="text-link" routerLink="/settings/security">{{ tr('Abrir Seguridad') }}</a></article>
              <article><div><strong>{{ tr('Cerrar sesión') }}</strong><small>{{ tr('Sal de tu cuenta en este dispositivo.') }}</small></div><button type="button" class="secondary compact" (click)="logout()">{{ tr('Cerrar sesión') }}</button></article>
            </div>
          </section>

        }
        @if (selectedTab() === 'privacy') {
          <section class="settings-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('Privacidad') }}</p><h2>{{ tr('Privacidad y datos') }}</h2></div></div>
            <label class="sensitive-reauth">{{ tr('Confirma tu contraseña actual para exportar o eliminar datos') }}
              <input type="password" autocomplete="current-password" [value]="sensitivePassword()" (input)="setSensitivePassword($event)" [placeholder]="tr('Contraseña actual')">
              <small>{{ tr('Scriptoria no guarda esta contraseña. Si usas Google o MFA, confirma tu identidad en') }} <a routerLink="/settings/security">{{ tr('Seguridad') }}</a>  {{ tr('antes de continuar.') }}</small>
            </label>
            <div class="maintenance-list">
              <article><div><strong>{{ tr('Política de privacidad') }}</strong><small>{{ tr('Consulta qué datos se utilizan y cómo ejercer tus derechos.') }}</small></div><a class="text-link" routerLink="/legal/privacidad">{{ tr('Leer política') }}</a></article>
              <article><div><strong>{{ tr('Términos y condiciones') }}</strong><small>{{ tr('Condiciones de uso de Scriptoria.') }}</small></div><a class="text-link" routerLink="/legal/condiciones">{{ tr('Leer términos') }}</a></article>
              <label class="setting-row switch-row"><span><strong>{{tr('Diagnóstico opcional')}}</strong><small>{{tr('Comparte métricas técnicas adicionales para mejorar Scriptoria. Puedes desactivarlas; los avisos mínimos de seguridad y fallos de guardado se gestionan por separado. Nunca se envía el manuscrito en estos diagnósticos.')}}</small></span><input type="checkbox" role="switch" [checked]="diagnostics.consent()==='GRANTED'" (change)="diagnostics.setConsent($any($event.target).checked?'GRANTED':'DENIED')"></label>
              @if (adPrivacy.privacyOptionsRequired()) {<article><div><strong>{{ tr('Preferencias de anuncios') }}</strong><small>{{ tr('Revisa o cambia tus elecciones mediante el formulario oficial de Google.') }}</small></div><button type="button" class="secondary compact" [disabled]="busy() || adPrivacy.busy()" (click)="openAdPrivacyOptions()">{{busy() === 'ad-privacy' ? tr('Abriendo…') : tr('Administrar')}}</button></article>}
              <article><div><strong>{{ tr('Publicidad y datos') }}</strong><small>{{ tr('Google AdMob puede utilizar identificadores del dispositivo e interacciones publicitarias según tus elecciones. Para validar recompensas se envía un identificador de cuenta, sin manuscritos. Rechazar la personalización no implica necesariamente dejar de ver anuncios. Supporter con derecho activo no solicita publicidad.') }}</small></div></article>
              @if(adPrivacy.error()){<p role="status">{{tr(adPrivacy.error())}}</p>}
              <article><div><strong>{{ tr('Exportar datos') }}</strong><small>{{ tr('Datos propios y borradores en JSON; sin binarios remotos ni datos exclusivos de proveedores.') }}</small></div><button type="button" class="secondary compact" [disabled]="busy() || (!sensitivePassword() && !authSecurity.hasRecentVerification())" (click)="exportData()">{{busy() === 'export' ? tr('Preparando…') : tr('Exportar')}}</button></article>
              <article><div><strong>{{ tr('Restaurar diseño predeterminado') }}</strong><small>{{ tr('Restablece todas las preferencias visuales y del editor.') }}</small></div><button type="button" class="secondary compact" [disabled]="busy()" (click)="resetPreferences()">{{ tr('Restaurar') }}</button></article>
            </div>
          </section>

          <details class="danger-zone">
            <summary><span><strong>{{ tr('Eliminar cuenta') }}</strong><small style="color:var(--scr-muted);margin-left:8px;font-weight:400">{{ tr('Acción permanente e irreversible') }}</small></span></summary>
            <div class="danger-content">
              <p>{{ tr('Exporta tus datos antes de continuar. Se eliminarán la cuenta y sus proyectos; la limpieza de archivos remotos es asíncrona. Los borradores y archivos offline de esta cuenta también se eliminarán de este dispositivo. Eliminar la cuenta no cancela automáticamente una suscripción en Google Play.') }}</p>
              <label>{{ tr('Escribe') }} <strong>{{deletionPhrase}}</strong>  {{ tr('para confirmar') }}
                <input [value]="deletionText()" (input)="setDeletionText($event)" autocomplete="off" [placeholder]="deletionPhrase">
              </label>
              <button type="button" class="danger-button" [disabled]="!canDelete() || (!sensitivePassword() && !authSecurity.hasRecentVerification()) || busy()" (click)="deleteAccount()">{{busy() === 'delete' ? tr('Eliminando cuenta…') : tr('Eliminar mi cuenta definitivamente')}}</button>
            </div>
          </details>
        }
        </div>
        </div>
      </div>
    </ion-content>
  `,
  styles: [`
    .settings-page{width:min(100%,1120px);padding-bottom:max(70px,env(safe-area-inset-bottom))}.settings-page>header{margin-bottom:24px}.intro{max-width:650px;margin-bottom:26px}.persistence{max-width:56%;text-align:right;color:var(--scr-muted);font-size:var(--scr-type-eyebrow)}.persistence[data-state="synced"]{color:var(--scr-success)}.error{padding:12px 14px;border-radius: var(--scr-radius-md);background:color-mix(in srgb,var(--scr-danger) 12%,var(--scr-surface));color:var(--scr-danger);margin:0 0 16px;font-size:.82rem}.success-banner{padding:12px 14px;border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-success) 10%,var(--scr-surface));color:var(--scr-success);margin:0 0 16px}
    .settings-layout{display:grid;grid-template-columns:164px minmax(0,1fr);gap:32px}.settings-content{min-width:0}.settings-tabs{display:flex;flex-direction:column;align-self:start;position:sticky;top:12px;gap:4px;margin-bottom:24px}.settings-tabs button{display:flex;align-items:center;gap:7px;min-height:42px;padding:10px 16px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-sm);background:transparent;color:var(--scr-text-secondary);white-space:nowrap;font-size:var(--scr-type-small)}.settings-tabs button.active{border-color:transparent;box-shadow:inset 3px 0 var(--scr-accent-quiet);background:var(--scr-surface-selected);color:var(--scr-text-primary)}.settings-tabs button app-icon{color:var(--scr-primary)}
    .settings-section{display:grid;gap:0;margin:0 0 28px;padding:20px 0 0;border:0;border-top:1px solid var(--scr-border-strong);border-radius:0;background:transparent;box-shadow:none}.section-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:0 0 16px}.section-heading .eyebrow{margin:0 0 3px}.section-heading h2{margin:0;font-size:1.25rem}.section-heading>small{color:var(--scr-muted)}.section-sub{color:var(--scr-muted);font-size:.82rem;padding:0 0 12px;margin:0}
    .ambience-row select{min-width:min(320px,60vw);min-height:44px;padding:9px 12px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);font-size:var(--scr-type-micro)}.custom-theme{align-items:center}.custom-theme-controls{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.custom-theme-controls label{display:grid;gap:3px;justify-items:center;font-size:var(--scr-type-micro);color:var(--scr-muted)}.custom-theme-controls input[type=color]{width:44px;height:34px;padding:0;border:1px solid var(--scr-border);border-radius:var(--scr-radius-sm);background:transparent;cursor:pointer}.custom-theme-controls button{min-height:var(--scr-touch-target);padding:8px 14px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-pill);background:transparent;color:var(--scr-muted);font-size:var(--scr-type-micro);cursor:pointer}.random-theme{align-items:center}.random-theme.on{border-radius: var(--scr-radius-lg);padding:12px;background:color-mix(in srgb,var(--scr-accent) 9%,transparent);border:1px solid color-mix(in srgb,var(--scr-accent) 26%,transparent)}.random-theme button{min-height:var(--scr-touch-target);padding:9px 16px;border-radius: var(--scr-radius-pill);border:1px solid var(--scr-border);background:var(--scr-surface-soft);color:var(--ion-text-color);font-size:.8rem;cursor:pointer}.random-theme button.primary{border-color:var(--scr-primary);background:color-mix(in srgb,var(--scr-primary) 14%,transparent)}.random-theme button[disabled]{opacity:.55;cursor:not-allowed}.random-theme .notice-text{color:var(--scr-muted)}
    .theme-picker{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;border:0;padding:0 0 16px;margin:0}.theme-picker legend{grid-column:1/-1;margin-bottom:7px;font-size:.82rem;font-weight: var(--scr-weight-bold)}.theme-picker button{display:grid;grid-template-columns:30px 1fr;gap:2px 9px;min-height:76px;padding:12px;text-align:left;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface-soft);color:var(--ion-text-color)}.theme-picker button.selected{border-color:var(--scr-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--scr-primary) 20%,transparent)}.theme-picker button strong{align-self:end}.theme-picker button small{grid-column:2;color:var(--scr-muted)}.theme-swatch{grid-row:1/3;width:30px;height:44px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-sm);background:#fff}.theme-swatch[data-theme="dark"]{background:#24212b}.theme-swatch[data-theme="system"]{background:linear-gradient(110deg,#fff 49%,#24212b 50%)}.theme-swatch[data-theme="halloween"]{background:linear-gradient(160deg,#0c0812 0%,#180f23 62%,#2a1c3f 100%);position:relative;overflow:hidden}.theme-swatch[data-theme="halloween"]::before{content:'';position:absolute;inset:auto 4px 7px 4px;height:5px;border-radius:50%;background:#a8643e;box-shadow:0 0 10px rgba(168,100,62,.55)}.theme-swatch[data-theme="halloween"]::after{content:'';position:absolute;top:6px;right:7px;width:7px;height:7px;border-radius:50%;background:transparent;border-top:2px solid rgba(196,156,226,.7);transform:rotate(-28deg)}.theme-swatch[data-theme="christmas"]{background:linear-gradient(160deg,#0b1310 0%,#15221c 60%,#253a2f 100%);position:relative;overflow:hidden}.theme-swatch[data-theme="christmas"]::before{content:'';position:absolute;inset:auto 4px 7px 4px;height:5px;border-radius:50%;background:#c9a35e;box-shadow:0 0 10px rgba(201,163,94,.55)}.theme-swatch[data-theme="christmas"]::after{content:'';position:absolute;top:7px;left:6px;right:8px;height:3px;border-radius:99px;background:linear-gradient(90deg,rgba(243,238,230,.85),rgba(167,196,232,.6) 70%,transparent);background-size:6px 3px;background-repeat:no-repeat}
    .theme-picker .theme-state{grid-column:2;font-size:.72rem;font-weight: var(--scr-weight-semibold);color:var(--scr-accent-quiet);font-style:normal}.theme-picker button.selected .theme-state{color:var(--scr-success)}
    .setting-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(145px,220px);align-items:center;gap:20px;padding:17px 0;border-top:1px solid var(--scr-border);margin:0}.setting-row>span,.setting-row>div:first-child{display:grid;gap:4px}.setting-row small,.maintenance-list small,.offline-project small,.status-detail small,.profile-info small{color:var(--scr-muted);font-weight: var(--scr-weight-regular)}.setting-row select{width:100%;min-height:46px;padding:10px 12px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color)}.setting-row input[type="number"]{width:100%;min-height:46px;padding:10px 12px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);box-sizing:border-box}.switch-row{grid-template-columns:minmax(0,1fr) auto}.switch-row input[type="checkbox"]{width:46px;height:26px;min-height:auto;accent-color:var(--scr-primary)}.slider-row{grid-template-columns:minmax(0,1fr) 80px}.slider-row input[type="number"]{text-align:center}
    .settings-content :is(select,input:not([type="checkbox"]),textarea){min-width:0;max-width:100%;box-sizing:border-box}
    .setting-row select:focus,.setting-row input[type="number"]:focus{outline:2px solid var(--scr-primary);outline-offset:2px}
    .readability-note{margin:10px 0 0;padding:10px 12px;border:1px solid color-mix(in srgb,var(--scr-primary) 18%,var(--scr-border));border-radius:var(--scr-radius-md);background:color-mix(in srgb,var(--scr-primary) 5%,transparent);color:var(--scr-muted);font-size:var(--scr-type-nano);line-height:1.5}
    .setting-row .inline-select{width:auto;min-width:100px;margin-left:8px}
    .color-row{grid-template-columns:minmax(0,1fr) auto}.color-control{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.color-dot{width:29px;height:29px;min-height:29px;padding:0;border:2px solid var(--scr-surface);border-radius:50%;box-shadow:0 0 0 1px var(--scr-border);cursor:pointer}.color-dot.active{box-shadow:0 0 0 3px var(--scr-primary)}.color-control input[type="color"]{width:38px;height:38px;min-height:38px;padding:3px;border-radius: var(--scr-radius-md);cursor:pointer}.action-button{margin-top:14px}
    .notification-device-row .secondary{justify-self:end}.permission-state{justify-self:end;color:var(--scr-muted);font-size:.78rem;font-weight: var(--scr-weight-bold)}.permission-state.granted{color:var(--scr-success)}.network{font-size:.75rem;color:var(--scr-success)}.network.offline{color:var(--scr-danger)}.count{display:grid;place-items:center;min-width:32px;height:32px;border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);font-weight: var(--scr-weight-bold);color:var(--scr-primary-dark)}
    .loading-row,.empty-inline{display:flex;align-items:center;gap:10px;padding:16px;border-top:1px solid var(--scr-border);color:var(--scr-muted)}.empty-inline{display:grid;gap:3px}
    .offline-project{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;padding:17px 0;border-top:1px solid var(--scr-border)}.offline-project h3,.offline-project p{margin:0}.offline-project p{margin:4px 0;color:var(--scr-muted);font-size:.82rem}.project-actions{display:grid;justify-items:end;align-content:center;gap:7px}.project-actions button,.text-link{min-height:auto;padding:4px;border:0;background:transparent;color:var(--scr-primary-dark);font-weight: var(--scr-weight-bold);font-size:.78rem}.project-actions button{color:var(--scr-danger)}
    .maintenance-list{display:grid}.maintenance-list article{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:20px;padding:17px 0;border-top:1px solid var(--scr-border)}.maintenance-list article>div{display:grid;gap:4px}.maintenance-list article strong{font-size:.92rem}
    .backup-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.backup-actions button{flex:1;min-width:140px}
    .storage-categories{display:grid;gap:8px;padding:10px 0}.storage-item{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid var(--scr-border)}.storage-item:first-child{border-top:0}.storage-item-info{display:grid;gap:2px}.storage-item-info strong{font-size:.88rem}.storage-item-info small{color:var(--scr-muted);font-size:.75rem}.storage-item-action{font-size:.75rem;padding:6px 10px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-sm);background:transparent;color:var(--scr-primary-dark);cursor:pointer}
    .status-card{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;padding:4px 0 10px}.status-item{display:grid;gap:4px;padding:14px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface-soft)}.status-item .label{font-size:.7rem;text-transform:uppercase;letter-spacing:.06em;color:var(--scr-muted)}.status-item .value{font-size:1.1rem;font-weight: var(--scr-weight-bold)}.status-item .value.ok{color:var(--scr-success)}.status-item .value.warn{color:#eab308}.status-item .value.bad{color:var(--scr-danger)}
    .profile-card{position:relative;isolation:isolate;overflow:hidden;display:flex;align-items:center;gap:20px;padding:16px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background-color:var(--scr-surface-soft);background-image:linear-gradient(105deg,color-mix(in srgb,var(--scr-surface-soft) 92%,transparent) 20%,color-mix(in srgb,var(--scr-surface-soft) 58%,transparent) 100%),var(--scr-profile-background-image,none);background-position:center;background-size:cover}.profile-card>:not(.profile-cosmetics-art){position:relative;z-index:1}.profile-cosmetics-art{z-index:-1;opacity:.13;filter:saturate(.7) contrast(.9);mask-image:linear-gradient(90deg,transparent 0%,black 46%,black 100%)}.profile-avatar{width:80px;height:80px;flex:none;display:inline-flex;place-items:center;overflow:visible;border-radius:50%;background:transparent;color:var(--scr-primary);font-size: 2rem;font-weight: var(--scr-weight-bold)}.profile-avatar img,.profile-avatar app-responsive-image{width:100%;height:100%;object-fit:cover}.profile-actions{display:flex;gap:8px;flex-wrap:wrap}.profile-actions button{min-height:36px;padding:8px 14px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);font-size:.78rem;cursor:pointer}.profile-actions button.primary{border-color:var(--scr-primary);background:color-mix(in srgb,var(--scr-primary) 12%,transparent)}.profile-actions button.danger{color:var(--scr-danger);border-color:color-mix(in srgb,var(--scr-danger) 30%,var(--scr-border))}
    :host-context(html[data-ui-density="compact"]) .setting-row{padding:11px 0}:host-context(html[data-ui-density="compact"]) .settings-section{padding:14px}:host-context(html[data-ui-density="compact"]) .profile-avatar{width:64px;height:64px;font-size: 1.625rem}:host-context(html[data-ui-density="spacious"]) .setting-row{padding:22px 0}:host-context(html[data-ui-density="spacious"]) .settings-section{padding:24px}
    .danger-zone{margin:20px 0;border-color:color-mix(in srgb,var(--scr-danger) 45%,var(--scr-border));background:var(--scr-surface);border-radius:var(--scr-radius-md);padding:20px;border:1px solid}.danger-zone summary{color:var(--scr-danger);cursor:pointer;font-weight: var(--scr-weight-bold)}.danger-content{display:grid;gap:14px;padding-top:16px}.danger-content p{margin:0;color:var(--scr-muted)}.danger-content label strong{color:var(--ion-text-color)}.danger-content input{width:100%;min-height:46px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--scr-danger) 30%,var(--scr-border));border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color);box-sizing:border-box;margin-top:6px}.danger-button{min-height:46px;padding:10px 20px;border:0;border-radius: var(--scr-radius-md);background:var(--scr-danger);color:#fff;font-weight: var(--scr-weight-bold);cursor:pointer}.danger-button:disabled{opacity:.45;cursor:not-allowed}
    .sensitive-reauth{display:grid;gap:6px;padding:0 0 16px;color:var(--ion-text-color);font-weight:var(--scr-weight-bold)}.sensitive-reauth input{width:min(100%,420px);min-height:46px;padding:10px 12px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color)}.sensitive-reauth small{color:var(--scr-muted);font-weight:var(--scr-weight-regular)}
    @media(max-width:650px){.settings-layout{display:block}.settings-tabs{flex-direction:row}.settings-section{margin:0 0 24px;padding:16px 0;border-radius:0}.section-heading{padding-bottom:10px}.section-heading h2{font-size:1.15rem}.theme-picker{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.theme-picker button{grid-template-columns:24px minmax(0,1fr);min-height:66px;padding:9px;gap:2px 7px}.theme-swatch{width:24px;height:38px}.setting-row{grid-template-columns:minmax(0,1fr) minmax(112px,38%);gap:10px;padding:12px 0}.color-row{grid-template-columns:minmax(0,1fr) auto}.switch-row{grid-template-columns:minmax(0,1fr) auto}.slider-row{grid-template-columns:minmax(0,1fr) 70px}.color-control{justify-content:flex-end;flex-wrap:wrap}.offline-project,.maintenance-list article{grid-template-columns:minmax(0,1fr) auto;gap:10px}.project-actions{grid-template-columns:1fr 1fr;justify-items:stretch}.project-actions a,.project-actions button{text-align:center;padding:8px;min-height:var(--scr-touch-target)}.maintenance-list .compact{width:auto}.persistence{max-width:62%}.profile-card{display:grid;grid-template-columns:64px minmax(0,1fr);align-items:start;gap:12px;text-align:left}.profile-avatar{width:60px;height:60px}.profile-actions{grid-column:1/-1}.status-card{grid-template-columns:1fr 1fr;gap:8px}.status-item{padding:10px}.backup-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.backup-actions button{min-width:0}.settings-tabs{overflow-x:auto;scroll-snap-type:x proximity;margin-bottom:12px}.settings-tabs button{min-height:var(--scr-touch-target);font-size:.75rem;padding:8px 12px;scroll-snap-align:start;white-space:nowrap}}
    @media(max-width:400px){.status-card{grid-template-columns:1fr 1fr}.settings-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));overflow:visible}.settings-tabs button{justify-content:center}.setting-row:has(>select){grid-template-columns:minmax(0,1fr);gap:8px}.setting-row select{min-width:0;font-size:var(--scr-type-small);padding-inline:12px}.maintenance-list article{grid-template-columns:minmax(0,1fr) auto}}
    /* Las categorías siguen disponibles durante un ajuste largo. Esto evita
       convertir Configuración en una expedición de scroll, sin ocultar
       opciones ni introducir un segundo panel de navegación. */
    @media(min-width:651px) and (max-width:1023px){.settings-page{width:min(100%,820px)}.settings-tabs{position:sticky;top:0;z-index:3;padding:8px 0;background:linear-gradient(180deg,var(--scr-bg) 72%,transparent);backdrop-filter:var(--scr-glass-blur-soft)}.settings-layout{grid-template-columns:140px minmax(0,1fr);gap:20px}.settings-section{margin:0 0 24px;padding:16px 0;border-radius:0}.setting-row{gap:14px;padding:13px 0}}
    @media(max-width:650px){
      .settings-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));position:static;overflow:visible;padding:8px 0;background:transparent}
      .settings-tabs button{justify-content:center;white-space:normal;min-width:0;overflow-wrap:anywhere}
      .setting-row:has(>select){grid-template-columns:minmax(0,1fr);gap:8px}
      .setting-row select{min-width:0;max-width:100%;font-size:var(--scr-type-small);padding-inline:12px}
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage implements OnInit {
  readonly tr = uiText;

  readonly tabs: readonly { id: SettingsTab; label: string; icon: string }[] = [
    { id: 'general', get label(){return uiText("General");}, icon: 'settings' },
    { id: 'privacy', get label(){return uiText("Privacidad y datos");}, icon: 'shield-check' },
    { id: 'data', get label(){return uiText("Datos");}, icon: 'archive' },
    { id: 'experience', get label(){return uiText("Experiencia");}, icon: 'palette' },
    { id: 'account', get label(){return uiText("Cuenta");}, icon: 'user-round' },
  ];
  readonly themes: readonly { value: ThemePreference; label: string; description: string }[] = [
    { value: 'light', get label(){return uiText("Claro");}, get description(){return uiText("Papel luminoso");} },
    { value: 'dark', get label(){return uiText("Oscuro");}, get description(){return uiText("Estudio nocturno");} },
    { value: 'system', get label(){return uiText("Sistema");}, get description(){return uiText("Sigue tu dispositivo");} },
  ];
  readonly thematicThemes: readonly { value: ThemePreference; label: string; description: string }[] = [
    { value: 'halloween', get label(){return uiText("Halloween");}, get description(){return uiText("Fantasía gótica, violeta, cobre y noche.");} },
    { value: 'christmas', get label(){return uiText("Navidad");}, get description(){return uiText("Invierno, verde bosque, borgoña, oro y nieve.");} },
  ];
  readonly accentColors = ['#b85c34', '#7c5cff', '#8b4a67', '#286d68', '#a35d2d', '#3f63a8'] as const;
  readonly deletionPhrase = ACCOUNT_DELETION_PHRASE;
  readonly offlineProjects = signal<OfflineProjectSummary[]>([]);
  readonly loadingOffline = signal(true);
  readonly busy = signal<SettingsAction | null>(null);
  readonly privacyVersion = CURRENT_LEGAL_VERSIONS.PRIVACY_POLICY;
  readonly termsVersion = CURRENT_LEGAL_VERSIONS.TERMS_OF_SERVICE;
  readonly adPrivacy=inject(ConsentPort);
  readonly hours: readonly number[] = Array.from({ length: 24 }, (_, hour) => hour);
  readonly emailPreferences = signal<EmailPreferences>(DEFAULT_EMAIL_PREFERENCES);
  readonly emailBusy = signal(false);
  readonly emailError = signal('');
  readonly message = signal('');
  readonly error = signal('');
  readonly deletionText = signal('');
  readonly sensitivePassword = signal('');
  readonly authSecurity = inject(AuthSecurityService);
  readonly selectedTab = signal<SettingsTab>('general');
  readonly canDelete = computed(() => this.deletionText() === ACCOUNT_DELETION_PHRASE);
  readonly maintenanceOnline = () => this.maintenance.isOnline();

  readonly displayName = signal('');
  readonly avatarUrl = signal<string | null>(null);
  readonly avatarPreview = signal<string | null>(null);
  readonly avatarFile = signal<File | null>(null);
  readonly avatarSaving = signal(false);
  readonly avatarError = signal('');

  readonly gifProgressOptions: readonly { value: GamificationDisplay; label: string }[] = [
    { value: 'always', get label(){return uiText("Siempre");} },
    { value: 'after_session', get label(){return uiText("Al terminar sesión");} },
    { value: 'never', get label(){return uiText("Nunca");} },
  ];
  readonly uiDensityOptions: readonly { value: UiDensity; label: string }[] = [
    { value: 'compact', get label(){return uiText("Compacta");} },
    { value: 'comfortable', get label(){return uiText("Cómoda");} },
    { value: 'spacious', get label(){return uiText("Amplia");} },
  ];
  readonly conflictOptions: readonly { value: ConflictStrategy; label: string }[] = [
    { value: 'ask', get label(){return uiText("Preguntarme");} },
    { value: 'keep_both', get label(){return uiText("Conservar ambas");} },
  ];
  readonly fontOptions: readonly { value: EditorFontPreference; label: string }[] = [
    { value: 'serif', get label(){return uiText("Serif editorial");} },
    { value: 'sans', get label(){return uiText("Sans moderna");} },
    { value: 'mono', get label(){return uiText("Monoespaciada");} },
  ];
  readonly qualityOptions: readonly { value: ImageQualityPreference; label: string }[] = [
    { value: 'economy', get label(){return uiText("Ahorro · 1280 px");} },
    { value: 'balanced', get label(){return uiText("Equilibrada · 2048 px");} },
    { value: 'high', get label(){return uiText("Alta · 3200 px");} },
  ];
  readonly backgroundIntensityOptions: readonly { value: BackgroundIntensityPreference; label: string }[] = [
    { value: 'low', get label(){return uiText("Baja");} },
    { value: 'medium', get label(){return uiText("Media");} },
    { value: 'high', get label(){return uiText("Alta");} },
  ];
  readonly timezoneOptions = [
    { value: 'America/Bogota', get label(){return uiText("Bogotá (UTC−5)");} },
    { value: 'America/New_York', get label(){return uiText("New York (UTC−5/−4)");} },
    { value: 'America/Sao_Paulo', get label(){return uiText("São Paulo (UTC−3)");} },
    { value: 'Europe/Madrid', get label(){return uiText("Madrid (UTC+1/+2)");} },
    { value: 'Europe/Lisbon', get label(){return uiText("Lisbon (UTC+0/+1)");} },
    { value: 'UTC', label: 'UTC' },
  ] as const;

  constructor(
    readonly diagnostics: ObservabilityConfigService,
    readonly preferences: GlobalSettingsService,
    readonly privacy: PrivacyModeService,
    readonly i18n: ScriptoriaI18nService,
    readonly rewards: RewardPersonalizationService,
    readonly push: PushNotificationsService,
    private readonly consent: ConsentPort,
    private readonly maintenance: AccountMaintenanceService,
    private readonly router: Router,
    readonly sessions: SessionService,
    private readonly auth: AuthService,
    private readonly motion: ScriptoriaMotionService,
    private readonly emailPreferencesRepository: EmailPreferencesRepository,
  ) {}

  /** Privacy Mode is device-local: it never travels to another session. */
  setPrivacy(event: Event): void {
    this.privacy.set((event.target as HTMLInputElement).checked);
  }

  private readonly sound = inject(SoundService);
  readonly entitlements = inject(EntitlementsService);

  /** Al encenderlos suena uno: probar es la única forma de saber si gustan. */
  setSound(event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.preferences.update({ soundEffects: on });
    if (on) this.sound.play('preview');
  }

  setSoundVolume(event: Event): void {
    const volume = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(volume)) return;
    this.preferences.update({ soundEffectsVolume: volume });
    this.sound.play('preview');
  }

  /* ── Ambiente de fondo ────────────────────────────────────────── */

  private readonly ambience = inject(AmbienceService);
  readonly progressionAccess=inject(ProgressionAccessService);
  readonly ambiences = AMBIENCE_RECIPES;

  setAmbienceEnabled(event: Event): void {
    const enabled = (event.target as HTMLInputElement).checked;
    const current = this.preferences.settings();
    if(enabled && !this.progressionAccess.has('AMBIENCE'))return;
    const ambienceSound = enabled && !this.progressionAccess.hasSound(current.ambienceSound==='none' ? 'rain' : current.ambienceSound)
      ? this.ambiences.find(item=>this.progressionAccess.hasSound(item.key))?.key ?? 'none'
      : enabled && current.ambienceSound==='none' ? 'rain' : current.ambienceSound;
    this.preferences.update({ ambienceEnabled: enabled, ambienceSound });
    if (enabled) this.ambience.playAmbient(ambienceSound, current.ambienceVolume);
    else void this.ambience.stop();
  }

  /** Al elegirlo suena una muestra: probarlo aquí evita ir al editor a saber. */
  setAmbience(event: Event): void {
    const key = normalizeAmbienceKey((event.target as HTMLSelectElement).value);
    if(!this.progressionAccess.hasSound(key))return;
    this.preferences.update({
      ambienceSound: key,
      ambienceEnabled: key === 'none' ? false : this.preferences.settings().ambienceEnabled,
    });
    if (key !== 'none') this.ambience.playAmbient(key, this.preferences.settings().ambienceVolume);
    else void this.ambience.stop();
  }

  setAmbienceVolume(event: Event): void {
    const volume = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(volume)) return;
    this.preferences.update({ ambienceVolume: volume });
    this.ambience.playAmbient(this.preferences.settings().ambienceSound, volume);
  }

  setAmbienceAutoFocus(event: Event): void {
    const enabled = (event.target as HTMLInputElement).checked;
    const focusOnly = this.preferences.settings().ambienceFocusOnly;
    this.preferences.update({
      ambienceAutoFocus: enabled,
      // Evita un estado encendido que no pueda sonar en ninguna pantalla.
      ambienceFocusOnly: !enabled && focusOnly ? false : focusOnly,
    });
  }

  setAmbienceGlobal(event: Event): void {
    const global = (event.target as HTMLInputElement).checked;
    const autoFocus = this.preferences.settings().ambienceAutoFocus;
    this.preferences.update({
      ambienceFocusOnly: !global,
      ambienceAutoFocus: !global && !autoFocus ? true : autoFocus,
    });
  }

  /* ── La paleta propia ─────────────────────────────────────────── */

  /** Lo guardado, o un punto de partida legible en vez de negro sobre negro. */
  customThemeValue(slot: 'background' | 'surface' | 'accent'): string {
    const custom = this.preferences.settings().customTheme;
    if (custom) return custom[slot];
    return slot === 'background' ? '#161219' : slot === 'surface' ? '#221d27' : this.preferences.settings().accentColor;
  }

  /**
   * Cambia un color de la paleta propia.
   *
   * Se guardan los tres siempre, aunque solo se toque uno: una paleta a medias
   * dejaría la app con un fondo nuevo y unos paneles del tema anterior.
   */
  setCustomTheme(slot: 'background' | 'surface' | 'accent', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!isHexColor(value)) return;
    this.preferences.update({
      customTheme: {
        background: this.customThemeValue('background'),
        surface: this.customThemeValue('surface'),
        accent: this.customThemeValue('accent'),
        [slot]: value,
      },
    });
  }

  clearCustomTheme(): void {
    this.preferences.update({ customTheme: null });
  }

  /* ── Modo aleatorio de temas ──────────────────────────────────── */

  private readonly ads = inject(AdPolicyService);
  readonly randomThemeNotice = signal('');
  readonly randomThemePoolSize = computed(() => this.rewards.randomThemePool().length);

  /**
   * Un anuncio, doce horas.
   *
   * Si ya hay crédito de un anuncio anterior se abre la ventana directamente:
   * cobrar un anuncio por algo ya pagado sería quedarse con el tiempo de
   * alguien. Si no lo hay, se muestra el anuncio y se espera al callback del
   * servidor — el cliente nunca se concede el crédito a sí mismo.
   */
  async startRandomTheme(): Promise<void> {
    if (this.rewards.randomThemeBusy()) return;
    this.randomThemeNotice.set('');
    this.rewards.randomThemeError.set(null);

    await this.rewards.refreshCosmeticCredits();
    if (this.rewards.cosmeticCredits() > 0 && await this.rewards.startRandomTheme()) {
      this.randomThemeNotice.set(uiText("Modo aleatorio abierto. La paleta cambia cada hora."));
      return;
    }

    this.randomThemeNotice.set(uiText("Abriendo el anuncio…"));
    try {
      const outcome = await this.ads.showRewarded('COSMETIC_UNLOCK');
      if (!outcome.earned) {
        this.randomThemeNotice.set(uiText("El anuncio no se completó o no hay ninguno disponible ahora mismo."));
        return;
      }
    } catch {
      this.randomThemeNotice.set(uiText("No fue posible abrir el anuncio. Puedes intentarlo de nuevo más tarde."));
      return;
    }

    // El crédito lo escribe el callback verificado de Google, que llega con
    // retraso: se reintenta unas cuantas veces antes de rendirse.
    for (let intento = 0; intento < 4; intento++) {
      await this.rewards.refreshCosmeticCredits();
      if (this.rewards.cosmeticCredits() > 0 && await this.rewards.startRandomTheme()) {
        this.randomThemeNotice.set(uiText("Modo aleatorio abierto. La paleta cambia cada hora."));
        return;
      }
      if (intento < 3) await new Promise<void>(resolve => setTimeout(resolve, 1500));
    }
    this.randomThemeNotice.set(uiText("Anuncio completado. El servidor sigue validándolo; vuelve en unos instantes."));
  }

  async stopRandomTheme(): Promise<void> {
    this.randomThemeNotice.set('');
    await this.rewards.stopRandomTheme();
    if (!this.rewards.randomThemeOn()) this.randomThemeNotice.set(uiText("Vuelves a tu tema equipado."));
  }

  ngOnInit(): void {
    void this.progressionAccess.refresh();
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    try {
      await this.maintenance.initialize();
      await this.push.refreshPermission();
      await this.reloadOfflineProjects();
      await this.loadProfile();
      await this.loadEmailPreferences();
    } catch (error) {
      this.showError(error);
      this.loadingOffline.set(false);
    } finally {
      this.motion.refreshActivePage();
    }
  }

  formatHour(hour: number): string {
    return `${String(hour).padStart(2, '0')}:00`;
  }

  setQuietHour(key: 'quietHoursStart' | 'quietHoursEnd', event: Event): void {
    const raw = (event.target as HTMLSelectElement).value;
    // Cadena vacía significa «sin franja». Guardarla como 0 crearía un
    // silencio a medianoche que el usuario no pidió.
    this.preferences.update({ [key]: raw === '' ? null : Number(raw) });
  }

  private async loadEmailPreferences(): Promise<void> {
    try {
      this.emailPreferences.set(await this.emailPreferencesRepository.load());
    } catch {
      // Sin preferencias legibles se muestran los valores por defecto. No es
      // un error que merezca interrumpir el resto de los ajustes, y el
      // servidor aplica los mismos defaults al decidir un envío.
      this.emailPreferences.set(DEFAULT_EMAIL_PREFERENCES);
    }
  }

  setProductEmail(event: Event): void {
    // La casilla dice «quiero recibirlo»; la columna guarda lo contrario.
    void this.updateEmailPreferences({ productOptedOut: !(event.target as HTMLInputElement).checked });
  }

  setMarketingEmail(event: Event): void {
    void this.updateEmailPreferences({ marketingOptedIn: (event.target as HTMLInputElement).checked });
  }

  private async updateEmailPreferences(patch: Partial<EmailPreferences>): Promise<void> {
    const previous = this.emailPreferences();
    const next = { ...previous, ...patch };

    // Optimista, pero con vuelta atrás: dejar la casilla marcada tras un fallo
    // le haría creer al usuario que se dio de baja cuando no fue así.
    this.emailPreferences.set(next);
    this.emailBusy.set(true);
    this.emailError.set('');
    try {
      await this.emailPreferencesRepository.save(next);
    } catch (error) {
      this.emailPreferences.set(previous);
      this.emailError.set(humanError(error));
    } finally {
      this.emailBusy.set(false);
    }
  }

  readonly userEmail = computed(() => this.sessions.user()?.email ?? '');

  // ─── Handlers ──────────────────────────────────────────
  setTheme(theme: ThemePreference, event?: Event): void {
    this.preferences.update({ theme });
    this.motion.themeChanged((event?.currentTarget as HTMLElement | null) ?? null);
  }
  setInterfaceLocale(event: Event): void { this.preferences.update({ interfaceLocale: (event.target as HTMLSelectElement).value as InterfaceLocale }); }
  setRegionLocale(event: Event): void { this.preferences.update({ regionLocale: (event.target as HTMLSelectElement).value }); }
  hasListedTimezone():boolean { return this.timezoneOptions.some(zone=>zone.value===this.preferences.settings().timezone); }
  setTimezone(event: Event): void { this.preferences.update({ timezone: (event.target as HTMLSelectElement).value }); }
  setAccent(color: string): void { this.preferences.update({ accentColor: color }); }
  setAccentFromEvent(event: Event): void { this.setAccent((event.target as HTMLInputElement).value); }
  setTextSize(event: Event): void { this.preferences.update({ textSize: (event.target as HTMLSelectElement).value as TextSizePreference }); }
  setEditorFont(event: Event): void { this.preferences.update({ editorFont: (event.target as HTMLSelectElement).value as EditorFontPreference }); }
  setImageQuality(event: Event): void { this.preferences.update({ imageQuality: (event.target as HTMLSelectElement).value as ImageQualityPreference }); }
  setBackgroundIntensity(event: Event): void { this.preferences.update({ backgroundIntensity: (event.target as HTMLSelectElement).value as BackgroundIntensityPreference }); }
  setUiDensity(event: Event): void { this.preferences.update({ uiDensity: (event.target as HTMLSelectElement).value as UiDensity }); }
  setConflictStrategy(event: Event): void { this.preferences.update({ conflictStrategy: (event.target as HTMLSelectElement).value as ConflictStrategy }); }
  setGamificationProgress(event: Event): void { this.preferences.update({ gamificationProgress: (event.target as HTMLSelectElement).value as GamificationDisplay }); }
  setNumber(key: 'writingGoalDaily' | 'writingGoalWeekly' | 'maxVersions', event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.preferences.update({ [key]: value });
  }
  setBoolean(key: BooleanGlobalSetting, event: Event): void {
    this.preferences.update({ [key]: (event.target as HTMLInputElement).checked });
  }
  async requestPushPermission(): Promise<void> {
    await this.run('push-permission', async () => {
      const granted = await this.push.requestPermission();
      this.message.set(granted ? 'Las notificaciones del dispositivo quedaron activadas.' : this.push.permissionMessage());
    });
  }
  async openPushSystemSettings(): Promise<void> {
    await this.run('push-settings', async () => {
      await this.push.openSystemSettings();
      this.message.set(uiText("Revisa el permiso de notificaciones de Scriptoria en los ajustes del sistema."));
    });
  }
  setDeletionText(event: Event): void { this.deletionText.set((event.target as HTMLInputElement).value); }
  setSensitivePassword(event: Event): void { this.sensitivePassword.set((event.target as HTMLInputElement).value); }

  readonly pendingCount = computed(() => {
    return this.offlineProjects().reduce((sum, p) => sum + p.pending + p.local, 0);
  });

  async syncNow(): Promise<void> {
    await this.run('sync', async () => {
      await this.preferences.flush();
      const result = await this.maintenance.synchronizeOfflineProjects();
      if (result.synced > 0 && result.conflicts === 0) this.sound.play('syncCompleted');
      await this.reloadOfflineProjects();
      const preferenceState = this.preferences.persistenceState() === 'synced' ? 'Preferencias sincronizadas.' : 'Preferencias guardadas localmente; la sincronización remota sigue pendiente.';
      this.message.set(result.projects ? `${result.synced} cambios sincronizados · ${result.conflicts} conflictos · ${result.deferred} pendientes. ${preferenceState}` : `No hay borradores offline pendientes. ${preferenceState}`);
    });
  }

  async removeOffline(project: OfflineProjectSummary): Promise<void> {
    if (!confirm(uiText("¿Borrar la copia local de \"{p0}\"? Los {p1} cambios que no estén sincronizados se perderán.", {p0: (project.title), p1: (project.pending + project.local + project.conflicts)}))) return;
    await this.run(`offline-${project.projectId}`, async () => {
      await this.maintenance.removeOfflineProject(project.projectId);
      await this.reloadOfflineProjects();
      this.message.set(uiText("La copia offline de \"{p0}\" se eliminó de este dispositivo.", {p0: (project.title)}));
    });
  }

  async clearCache(): Promise<void> {
    await this.run('cache', async () => {
      const count = await this.maintenance.clearApplicationCache();
      this.message.set(count ? `Se limpiaron ${count} elementos temporales. Tus borradores offline se conservaron.` : 'La caché ya estaba limpia. Tus borradores offline se conservaron.');
    });
  }

  async exportData(): Promise<void> {
    await this.run('export', async () => {
      if(this.sensitivePassword())await this.authSecurity.reauthenticate(this.sensitivePassword(),'');
      else this.authSecurity.assertRecentVerification();
      const coverage=await this.maintenance.exportAccountData();
      this.sensitivePassword.set('');
      this.message.set(coverage==='DATABASE_CATALOG'?'Tus datos y borradores están exportados. El archivo detalla sus límites.':'Exportación parcial: el servidor usa el catálogo anterior. Revisa sus límites antes de borrar datos.');
    });
  }

  async openAdPrivacyOptions(): Promise<void> {
    await this.run('ad-privacy', async () => {
      await this.ads.hideBanner();
      await this.ads.hideNative();
      await this.consent.showPrivacyOptions();
      this.message.set(uiText("Preferencias actualizadas mediante Google UMP."));
    });
  }

  async resetPreferences(): Promise<void> {
    if (!confirm(uiText("¿Restaurar todas las preferencias visuales y del editor?"))) return;
    this.preferences.reset();
    await this.run('preferences', async () => {
      await this.preferences.flush();
      this.message.set(uiText("El diseño predeterminado quedó restaurado."));
    });
  }

  async deleteAccount(): Promise<void> {
    if (!this.canDelete() || !confirm(uiText("Última confirmación: esta cuenta y todos sus proyectos se eliminarán para siempre. ¿Continuar?"))) return;
    await this.run('delete', async () => {
      if(this.sensitivePassword())await this.authSecurity.reauthenticate(this.sensitivePassword(),'');
      else this.authSecurity.assertRecentVerification();
      this.sensitivePassword.set('');
      const ownerId=this.sessions.user()?.id;
      const result=await this.maintenance.deleteAccount(this.deletionText());
      if(!result.localCleanupComplete)alert(uiText("El servidor confirmó la eliminación de la cuenta, pero no se pudo confirmar toda la limpieza de este dispositivo. Conserva tu exportación y revisa los datos locales pendientes."));
      if(this.sessions.user()&&this.sessions.user()?.id!==ownerId)return;
      await this.router.navigateByUrl('/auth/login', { replaceUrl: true });
    });
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/auth/login', { replaceUrl: true });
  }

  // ─── Profile / Avatar ──────────────────────────────────
  readonly displayNameLetter = computed(() => (this.displayName()?.charAt(0) || 'U').toUpperCase());

  triggerAvatarInput(): void {
    const el = document.querySelector<HTMLInputElement>('input[type="file"][accept*="image"]');
    if (el) el.click();
  }

  onAvatarFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.avatarError.set('');
    if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
      this.avatarError.set(uiText("Formato no soportado. Usa JPEG, PNG, WebP o AVIF."));
      input.value = '';
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      this.avatarError.set(uiText("La imagen supera los 5 MB. Elige una más ligera."));
      input.value = '';
      return;
    }
    this.avatarFile.set(file);
    const reader = new FileReader();
    reader.onload = () => {
      this.avatarPreview.set(reader.result as string);
      this.motion.avatarPreview(document.querySelector<HTMLElement>('[data-scr-motion-avatar]'));
    };
    reader.readAsDataURL(file);
  }

  cancelAvatarPreview(): void {
    this.avatarPreview.set(null);
    this.avatarFile.set(null);
    this.avatarError.set('');
  }

  async saveAvatar(): Promise<void> {
    const file = this.avatarFile();
    if (!file) return;
    this.avatarSaving.set(true);
    this.avatarError.set('');
    try {
      const url = await this.preferences.uploadAvatar(file);
      if (url) {
        this.avatarUrl.set(url);
        this.avatarPreview.set(null);
        this.avatarFile.set(null);
        this.message.set(uiText("Foto de perfil actualizada."));
        this.motion.avatarChanged(document.querySelector<HTMLElement>('[data-scr-motion-avatar]'));
      } else {
        this.avatarError.set(uiText("No fue posible subir la imagen. Intenta de nuevo."));
      }
    } catch (error) {
      if(error instanceof OfflineMediaUploadQueued){this.avatarFile.set(null);this.avatarPreview.set(null);}
      this.avatarError.set(humanError(error));
    } finally {
      this.avatarSaving.set(false);
    }
  }

  async removeAvatarAction(): Promise<void> {
    if (!confirm(uiText("¿Eliminar tu foto de perfil?"))) return;
    this.avatarSaving.set(true);
    try {
      await this.preferences.removeAvatar();
      this.avatarUrl.set(null);
      this.avatarPreview.set(null);
      this.avatarFile.set(null);
      this.message.set(uiText("Foto de perfil eliminada."));
    } catch (error) {
      this.avatarError.set(humanError(error));
    } finally {
      this.avatarSaving.set(false);
    }
  }

  async saveDisplayName(event: Event): Promise<void> {
    const name = (event.target as HTMLInputElement).value.trim();
    if (!name) return;
    await this.preferences.updateProfileDisplayName(name);
    this.displayName.set(name);
    this.message.set(uiText("Nombre actualizado."));
  }

  private async loadProfile(): Promise<void> {
    const profile = await this.preferences.getProfile();
    if (!profile) return;
    this.displayName.set(profile.displayName);
    this.avatarUrl.set(profile.avatarUrl);
  }

  trackProject(_: number, project: OfflineProjectSummary): string { return project.projectId; }

  private async reloadOfflineProjects(): Promise<void> {
    this.loadingOffline.set(true);
    try { this.offlineProjects.set(await this.maintenance.offlineProjects()); }
    finally { this.loadingOffline.set(false); }
  }

  private async run(action: SettingsAction, task: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(action);
    this.error.set('');
    this.message.set('');
    try { await task(); } catch (error) { this.showError(error); } finally { this.busy.set(null); }
  }

  private showError(error: unknown): void { this.error.set(humanError(error)); }
}
