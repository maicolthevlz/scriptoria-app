import {uiText} from '../../shared/i18n/ui-locale';
import { computed, effect, Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import {
  type NotificationClickEvent,
  type NotificationWillDisplayEvent,
} from '@onesignal/capacitor-plugin';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { SessionService } from '../../core/services';
import { GlobalSettings } from '../settings/global-settings.models';
import { GlobalSettingsService } from '../settings/global-settings.service';
import { PushIdentityCoordinator } from './push-identity';

export type PushPermissionStatus =
  | 'unsupported'
  | 'not-configured'
  | 'checking'
  | 'not-determined'
  | 'granted'
  | 'blocked'
  | 'error';

export type ScriptoriaPushType =
  | 'daily_challenge'
  | 'streak'
  | 'objectives'
  | 'writing_intelligence_ready'
  | 'reward'
  | 'backup'
  | 'account';

export interface PushNavigation {
  readonly type: ScriptoriaPushType;
  readonly url: string;
}

export interface ForegroundPush {
  readonly title: string | null;
  readonly body: string;
  readonly type: ScriptoriaPushType | null;
}

/**
 * Native push boundary for Scriptoria.
 *
 * The app remains fully usable in a browser, offline, or before an actual
 * OneSignal App ID is supplied. We deliberately never request permission from
 * startup; Settings is the contextual opt-in entry point.
 */
@Injectable({ providedIn: 'root' })
export class PushNotificationsService {
  readonly permissionStatus = signal<PushPermissionStatus>('checking');
  readonly permissionMessage = computed(() => permissionMessageFor(this.permissionStatus()));
  readonly requestingPermission = signal(false);
  readonly lastForegroundPush = signal<ForegroundPush | null>(null);

  private initialized = false;
  private initializing: Promise<void> | null = null;
  private sdk: typeof import('@onesignal/capacitor-plugin').default | null = null;
  private get oneSignal(): typeof import('@onesignal/capacitor-plugin').default {
    if (!this.sdk) throw new Error('push_not_initialized');
    return this.sdk;
  }
  private readonly identity = new PushIdentityCoordinator({
    login: userId => this.oneSignal.login(userId), logout: () => this.oneSignal.logout(),
    optOut: () => this.oneSignal.User.pushSubscription.optOut(),
    optIn: () => this.oneSignal.User.pushSubscription.optIn(),
    hasPermission: () => this.oneSignal.Notifications.hasPermission(),
  });
  private pendingNavigation: PushNavigation | null = null;
  private listenerRegistered = false;
  private navigationAccountId: string | null | undefined;

  constructor(
    private readonly router: Router,
    private readonly sessions: SessionService,
    private readonly preferences: GlobalSettingsService,
  ) {
    effect(() => {
      if (!this.sessions.ready()) return;
      const userId = this.sessions.user()?.id ?? null;
      if (this.navigationAccountId !== undefined && this.navigationAccountId !== userId) {
        this.pendingNavigation = null;
        this.lastForegroundPush.set(null);
      }
      this.navigationAccountId = userId;
      this.preferences.settings();
      void this.syncIdentity(userId);
      if (userId) void this.navigatePending();
    });
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    if (this.initializing) return this.initializing;
    this.initializing = this.initializeOnce().finally(() => {
      this.initializing = null;
    });
    return this.initializing;
  }

  async refreshPermission(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
      return;
    }

    try {
      this.permissionStatus.set('checking');
      const granted = await this.oneSignal.Notifications.hasPermission();
      if (granted) {
        this.permissionStatus.set('granted');
        return;
      }
      const canRequest = await this.oneSignal.Notifications.canRequestPermission();
      this.permissionStatus.set(canRequest ? 'not-determined' : 'blocked');
    } catch {
      this.permissionStatus.set('error');
    }
  }

  /** Requests native permission only after an explicit Settings action. */
  async requestPermission(): Promise<boolean> {
    await this.initialize();
    if (!this.initialized) return false;

    this.requestingPermission.set(true);
    try {
      const canRequest = await this.oneSignal.Notifications.canRequestPermission();
      // When Android has already blocked the prompt, the official SDK opens
      // system notification settings instead of presenting a dead control.
      const granted = await this.oneSignal.Notifications.requestPermission(!canRequest);
      await this.refreshPermission();
      await this.syncIdentity(this.sessions.user()?.id ?? null);
      return granted;
    } catch {
      this.permissionStatus.set('error');
      return false;
    } finally {
      this.requestingPermission.set(false);
    }
  }

  /** Opens the native notification settings through OneSignal's fallback flow. */
  async openSystemSettings(): Promise<void> {
    await this.initialize();
    if (!this.initialized) return;

    this.requestingPermission.set(true);
    try {
      await this.oneSignal.Notifications.requestPermission(true);
      await this.refreshPermission();
    } catch {
      this.permissionStatus.set('error');
    } finally {
      this.requestingPermission.set(false);
    }
  }

  private async initializeOnce(): Promise<void> {
    if (!isNativeMobile()) {
      this.permissionStatus.set('unsupported');
      return;
    }

    const appId = environment.oneSignal?.appId?.trim() ?? '';
    if (!isOneSignalAppId(appId)) {
      this.permissionStatus.set('not-configured');
      return;
    }

    try {
      this.sdk = (await import('@onesignal/capacitor-plugin')).default;
      await this.oneSignal.initialize(appId);
      this.initialized = true;
      this.registerListeners();
      void App.addListener('appStateChange', state => {
        if (state.isActive) void this.refreshPermission();
      }).catch(() => undefined);
      await this.refreshPermission();
      await this.syncIdentity(this.sessions.user()?.id ?? null);
      await this.navigatePending();
    } catch {
      // Push availability must never make authentication or offline writing fail.
      this.permissionStatus.set('error');
    }
  }

  private registerListeners(): void {
    if (this.listenerRegistered) return;
    this.listenerRegistered = true;

    this.oneSignal.Notifications.addEventListener('click', event => {
      void this.handleNotificationClick(event);
    });
    this.oneSignal.Notifications.addEventListener('foregroundWillDisplay', event => {
      this.handleForegroundNotification(event);
    });
    this.oneSignal.Notifications.addEventListener('permissionChange', granted => {
      this.permissionStatus.set(granted ? 'granted' : 'blocked');
    });
  }

  /**
   * Desvincula esta cuenta del proveedor de push.
   *
   * Lo usa el borrado de cuenta: OneSignal guarda el UUID del usuario como
   * `external_id`, y borrar la fila de Supabase no se lo comunica. Sin esta
   * llamada, el identificador seguiría allí asociado al dispositivo.
   *
   * No lanza: si falla, el borrado debe continuar igualmente. Quedarse sin
   * poder eliminar la cuenta porque un proveedor de avisos no responde sería
   * peor que un identificador residual que caduca solo.
   */
  async unlink(): Promise<void> {
    this.pendingNavigation = null;
    this.lastForegroundPush.set(null);
    await this.syncIdentity(null);
  }

  private async syncIdentity(userId: string | null): Promise<void> {
    if (!this.initialized) return;
    const settings = this.preferences.settings();
    try {
      await this.identity.sync(userId, settings.notifyObjectives || settings.notifyStreak
        || settings.notifyRewards || settings.notifyAchievements || settings.notifySyncErrors);
    } catch {
      // Supabase remains the source of truth. The next session change/restart
      // retries the native identity link without blocking the user.
    }
  }

  private async handleNotificationClick(event: NotificationClickEvent): Promise<void> {
    const navigation = resolvePushNavigation(event.notification.additionalData);
    if (!navigation) return;
    this.pendingNavigation = navigation;
    await this.navigatePending();
  }

  private handleForegroundNotification(event: NotificationWillDisplayEvent): void {
    const notification = event.getNotification();
    const navigation = resolvePushNavigation(notification.additionalData);
    this.lastForegroundPush.set({
      title: notification.title ?? null,
      body: notification.body,
      type: navigation?.type ?? null,
    });

    if (navigation && !isPushEnabled(navigation.type, this.preferences.settings())) {
      event.preventDefault(true);
      return;
    }
    notification.display();
  }

  private async navigatePending(): Promise<void> {
    const navigation = this.pendingNavigation;
    if (!navigation || !this.sessions.isAuthenticated()) return;
    this.pendingNavigation = null;
    await this.router.navigateByUrl(navigation.url);
  }
}

export function resolvePushNavigation(value: unknown): PushNavigation | null {
  const data = asRecord(value);
  const rawType = data['type'] ?? data['notification_type'];
  if (typeof rawType !== 'string') return null;

  const type = normalizePushType(rawType);
  if (!type) return null;

  if (type === 'writing_intelligence_ready') {
    const projectId = firstString(data, 'projectId', 'project_id');
    const documentId = firstString(data, 'documentId', 'document_id');
    if (isUuid(projectId) && isUuid(documentId)) {
      return { type, url: `/projects/${projectId}/documents/${documentId}` };
    }
    if (isUuid(projectId)) return { type, url: `/projects/${projectId}/review` };
    return { type, url: '/home' };
  }

  const urlByType: Readonly<Record<Exclude<ScriptoriaPushType, 'writing_intelligence_ready'>, string>> = {
    daily_challenge: '/gamification/goals',
    streak: '/gamification/streaks',
    objectives: '/gamification/goals',
    reward: '/recompensas',
    backup: '/settings',
    account: '/settings',
  };
  return { type, url: urlByType[type] };
}

function normalizePushType(value: string): ScriptoriaPushType | null {
  const normalized = value.trim().toLowerCase().replace(/[ -]+/g, '_');
  if (normalized === 'writing_intelligence') return 'writing_intelligence_ready';
  return isScriptoriaPushType(normalized) ? normalized : null;
}

function isScriptoriaPushType(value: string): value is ScriptoriaPushType {
  return [
    'daily_challenge',
    'streak',
    'objectives',
    'writing_intelligence_ready',
    'reward',
    'backup',
    'account',
  ].includes(value);
}

function isPushEnabled(type: ScriptoriaPushType, settings: GlobalSettings): boolean {
  switch (type) {
    case 'daily_challenge':
    case 'objectives':
      return settings.notifyObjectives;
    case 'streak':
      return settings.notifyStreak;
    case 'reward':
      return settings.notifyRewards && settings.notifyAchievements;
    case 'writing_intelligence_ready':
    case 'backup':
    case 'account':
      return settings.notifySyncErrors;
  }
}

function permissionMessageFor(status: PushPermissionStatus): string {
  switch (status) {
    case 'granted': return uiText("Permitidas en este dispositivo.");
    case 'not-determined': return uiText("Puedes decidir si quieres recibir avisos en este dispositivo.");
    case 'blocked': return uiText("Están bloqueadas para Scriptoria. Puedes habilitarlas desde los ajustes del sistema.");
    case 'unsupported': return uiText("Las notificaciones nativas se gestionan desde la aplicación Android o iOS.");
    case 'not-configured': return uiText("El canal de notificaciones todavía no está configurado para esta compilación.");
    case 'checking': return uiText("Comprobando el permiso del dispositivo…");
    case 'error': return uiText("No fue posible consultar el permiso ahora. Puedes volver a intentarlo.");
  }
}

function isNativeMobile(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  const platform = Capacitor.getPlatform();
  return platform === 'android' || platform === 'ios';
}

function isOneSignalAppId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function firstString(data: Record<string, unknown>, ...keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function isUuid(value: string | null): value is string {
  return value !== null && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
