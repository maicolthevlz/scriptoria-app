import {uiText} from './shared/i18n/ui-locale';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  Injector,
  OnInit,
  ViewChild,
  ViewContainerRef,
  effect,
  inject,
  computed,
} from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { NavigationEnd, Router } from '@angular/router';

import { SessionService } from './core/services';
import { AppUpdateBannerComponent } from './core/app-update-banner.component';
import { ClientReadCacheService } from './core/client-read-cache.service';
import { AppShellComponent } from './shared/shell/app-shell.component';
import { ShellStateService } from './shared/shell/shell-state.service';
import { ScriptoriaMotionService } from './shared/motion/scriptoria-motion.service';
import { BrandOverlayComponent } from './shared/motion/brand/brand-overlay.component';
import { BrandOrchestratorService } from './shared/motion/brand/brand-orchestrator.service';
import { isCurrentBrowserLegalUrl, isPublicLegalUrl } from './shared/layout/public-legal-layout.models';
import { RewardPersonalizationService } from './domains/gamification/reward-personalization.service';
import { THEMATIC_THEMES } from './domains/settings/global-settings.models';
import { GlobalSettingsService } from './domains/settings/global-settings.service';
import { PremiumThemeService } from './domains/premium-theme/premium-theme.service';
import { scheduleAfterFirstPaint } from './core/startup-scheduler';

@Component({
  selector: 'app-quick-idea-fab-host',
  standalone: true,
  template: '<div #container></div>',
})
export class QuickIdeaFabHostComponent implements AfterViewInit {
  @ViewChild('container', { read: ViewContainerRef, static: true })
  container!: ViewContainerRef;

  async ngAfterViewInit(): Promise<void> {
    const { QuickIdeaFabComponent } = await import('./domains/ideas/quick-idea-fab.component');
    this.container.createComponent(QuickIdeaFabComponent);
  }
}

/**
 * Keeps the scene renderer and its sizeable catalogue of CSS compositions out
 * of the startup bundle. The chunk is requested only after a real background
 * is equipped; a failed import leaves the normal theme surface intact.
 */
@Component({
  selector: 'app-ambient-layer-host',
  standalone: true,
  template: '<div #container></div>',
})
export class AmbientLayerHostComponent implements AfterViewInit {
  @ViewChild('container', { read: ViewContainerRef, static: true })
  container!: ViewContainerRef;

  private readonly personalization = inject(RewardPersonalizationService);
  private readonly settings = inject(GlobalSettingsService);
  private readonly injector = inject(Injector);
  private loading = false;
  private loaded = false;

  ngAfterViewInit(): void {
    effect(() => {
      /* Atmósfera solo por elección: fondo equipado o un tema temático
         activo (Halloween/Navidad). El calendario ya no monta nada. */
      const theme = this.settings.resolvedTheme();
      if ((!this.personalization.equippedBackgroundInfo()
        && !THEMATIC_THEMES.includes(theme)
      ) || this.loading || this.loaded) return;
      void this.loadRenderer();
    }, { injector: this.injector });
  }

  private async loadRenderer(): Promise<void> {
    this.loading = true;
    try {
      const { AmbientLayerComponent } = await import('./shared/motion/brand/ambient-layer.component');
      this.container.createComponent(AmbientLayerComponent);
      this.loaded = true;
    } catch {
      // Backgrounds are decorative. Never let a missing visual chunk interfere
      // with navigation, editing, or the theme's static surface fallback.
    } finally {
      this.loading = false;
    }
  }
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [IonApp, IonRouterOutlet, AppShellComponent, QuickIdeaFabHostComponent, AmbientLayerHostComponent, BrandOverlayComponent, AppUpdateBannerComponent],
  template: `
    <ion-app>
      @if (!publicLegal()) {
        <!-- La atmósfera del fondo equipado, por detrás de todo. El tema pone la
             paleta; el fondo, lo que se mueve. Se combinan. -->
        <app-ambient-layer-host />
      }

      <app-shell>
        <ion-router-outlet />
      </app-shell>

      <!-- Writer Mode owns the whole viewport: a floating button there lands on
           top of the prose, and the editor already carries its own notes and
           ideas tools in the context panel. -->
      @if (shell.projectId() && shell.chrome() !== 'immersive') {
        <app-quick-idea-fab-host />
      }

      <!-- Las animaciones de marca van por encima de todo y no capturan nada:
           la capa lleva pointer-events none salvo su botón Omitir. Se puede
           seguir usando la app debajo mientras pasan. -->
      @if (!publicLegal() && !shell.url().startsWith('/__visual/')) {
        @defer (on immediate) {
          <app-brand-overlay />
        }
      }

      <!-- La versión nueva se ofrece; no se impone. Recargar bajo las manos de
           quien está escribiendo es perderle texto. -->
      @if (!publicLegal()) {
        @defer (on idle) { <app-update-banner /> }
      }
    </ion-app>
  `,
  styles: [`
    :host,
    ion-app,
    app-shell {
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
    }

    ion-app {
      position: relative;
      isolation: isolate;
      --ion-background-color: transparent;
      background: transparent;
    }

    app-ambient-layer-host { display: block; }

    /* The atmosphere is a fixed sibling at stack level zero. The shell must
       explicitly sit above it, while its own surfaces remain translucent. */
    app-shell {
      position: relative;
      z-index: 1;
    }

    /* Ionic ships ion-router-outlet as position:absolute, which blockifies the
       custom element for free. The shell needs it in flow instead, and a
       custom element with no display of its own falls back to inline — where
       width/height are ignored and every routed page collapses to 0×0. The
       explicit display:block is what keeps the app visible. */
    ion-router-outlet {
      display: block;
      position: relative;
      width: 100%;
      height: 100%;
      contain: none;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent implements OnInit {
  readonly tr = uiText;

  readonly shell = inject(ShellStateService);
  /** Legal documents are a public surface and must not boot account chrome. */
  readonly publicLegal = computed(() => isPublicLegalUrl(this.shell.url()) || isCurrentBrowserLegalUrl());

  private readonly session = inject(SessionService);
  private readonly readCache = inject(ClientReadCacheService);
  private readonly injector = inject(Injector);
  private readonly motion = inject(ScriptoriaMotionService);
  private readonly brand = inject(BrandOrchestratorService);
  private readonly premiumTheme = inject(PremiumThemeService);
  private readonly personalization = inject(RewardPersonalizationService);
  private readonly router = inject(Router);
  private identityLoaded = false;
  private appInitialized = false;
  private cacheUserId: string | null | undefined;
  private cancelIdentityLoad?: () => void;

  constructor() {
    // El preset activo es local y debe restaurarse aunque el usuario no visite
    // la pantalla de configuraciÃ³n Premium durante este arranque.
    if (!this.publicLegal()) this.premiumTheme.restoreActive();
    this.router.events.subscribe(event => {
      if (!(event instanceof NavigationEnd)) return;
      if (!this.publicLegal()) this.initializePrivateApp();
      if (this.publicLegal() || !hasQueuedInterstitial()) return;
      scheduleAfterFirstPaint(() => void this.tryShowQueuedInterstitial(event.urlAfterRedirects));
    });

    // The sidebar's library strip and identity panel are account-scoped: load
    // them once a session exists, drop them the moment it ends.
    effect(() => {
      if (this.session.ready() && !this.session.user() && this.shell.chrome() !== 'bare' && !this.publicLegal()) {
        void this.router.navigateByUrl('/auth/login', {replaceUrl:true});
      }
      if(this.session.mfaRequired()&&this.shell.chrome()!=='bare'&&!this.publicLegal()) {
        void this.router.navigateByUrl('/auth/mfa',{replaceUrl:true});
      }
    });

    effect(() => {
      if (this.publicLegal()) return;
      if (!this.session.ready()) return;
      const userId = this.session.user()?.id ?? null;
      if (userId !== this.cacheUserId) {
        this.cancelIdentityLoad?.();
        this.cacheUserId = userId;
        this.identityLoaded = false;
        this.readCache.clear();
      }
      if (!this.session.isAuthenticated()) {
        this.identityLoaded = false;
        this.shell.recentProjects.set([]);
        this.shell.recentProjectsLoaded.set(false);
        return;
      }
      if (this.identityLoaded) return;
      this.identityLoaded = true;
      this.cancelIdentityLoad = scheduleAfterFirstPaint(() => {
        void this.shell.ensureRecentProjects(true);
        void this.loadIdentity();
      });
    });

    // Abrir una obra es empezar a vigilarla. Aquí y no en cada página: las
    // obras se tocan desde cuarenta pantallas distintas y el motor tiene que
    // seguir subiendo aunque el escritor pase del editor a los personajes.
    effect(() => {
      if (this.publicLegal()) return;
      const projectId = this.shell.projectId();
      if (!projectId || !this.session.isAuthenticated()) return;
      void this.watchProject(projectId);
    });
  }

  /**
   * Pone la obra bajo el motor de sincronización.
   *
   * Se carga bajo demanda: quien no abre ninguna obra —la pantalla de entrada,
   * el catálogo— no paga el arranque de la cola.
   */
  private async watchProject(projectId: string): Promise<void> {
    const { SyncEngineService } = await import('./domains/offline/sync-engine.service');
    await this.injector.get(SyncEngineService).watch(projectId);
  }

  ngOnInit(): void {
    // Packaged locally on Android; do not add the theme audit to the startup
    // bundle or make editor initialization depend on this optional chunk.
    void import('./shared/accessibility/theme-accessibility.service').then(({ThemeAccessibilityService})=>
      this.injector.get(ThemeAccessibilityService).initialize()).catch(()=>undefined);
    this.initializePrivateApp();
  }

  private initializePrivateApp(): void {
    if (this.publicLegal() || this.appInitialized) return;
    this.appInitialized = true;
    this.motion.initialize();
    scheduleAfterFirstPaint(() => {
      void this.recordStartupReady();
      void this.initializeBackgroundServices();
      // Después del primer pintado, no antes: la bienvenida va *encima* de la
      // app, así que la app tiene que estar ahí. Arrancarla en el `ngOnInit`
      // la pondría sobre una pantalla en blanco.
      this.brand.openApp();
    });
  }

  private async initializeBackgroundServices(): Promise<void> {
    // Import and start persistence independently of optional provider chunks.
    void import('./domains/offline/sync-engine.service').then(({ SyncEngineService }) =>
      this.injector.get(SyncEngineService).start()).catch(() => {
        console.warn('[offline.start] Almacenamiento local no disponible; no se confirma sincronización.');
      });
    const [{ AccountMaintenanceService }, { GlobalSettingsService }, { OfflineSyncService }, { PushNotificationsService }, { KeyboardInsetService }] = await Promise.all([
      import('./domains/settings/account-maintenance.service'),
      import('./domains/settings/global-settings.service'),
      import('./domains/offline/offline-sync.service'),
      import('./domains/notifications/push-notifications.service'),
      import('./shared/layout/keyboard-inset.service'),
    ]);
    // Cheap and synchronous; it only attaches two visualViewport listeners.
    this.injector.get(KeyboardInsetService).initialize();
    const offlineSync = this.injector.get(OfflineSyncService);
    // Independently start recovery of yesterday's durable work. Even a hanging
    // notification SDK must not prevent this trigger.
    void offlineSync.initialize().then(() => offlineSync.syncEverything()).catch(() => {
      console.warn('[offline.start] No se pudo iniciar la sincronización; las copias locales se conservan.');
    });
    // Push or personalization failure must not prevent retrying durable work.
    await Promise.allSettled([
      this.injector.get(AccountMaintenanceService).initialize(),
      this.injector.get(PushNotificationsService).initialize(),
      this.personalization.initialize(),
    ]);
    this.injector.get(GlobalSettingsService).reapplyToDocument();

    /*
     * Lo que quedó sin subir de ayer sube al abrir, sin que nadie lo pida.
     *
     * El motor solo vigila las obras que se abren en esta sesión, y el aviso
     * de «volvió la red» no llega nunca si la app arranca ya con conexión.
     * Sin esto, quien escribió en un avión y al día siguiente abrió otra obra
     * distinta seguía con su capítulo esperando en el aparato.
     */
    // Triggered independently above, not behind secondary provider promises.
  }

  private async loadIdentity(): Promise<void> {
    const { GamificationService } = await import('./domains/gamification/gamification.service');
    const gamification = this.injector.get(GamificationService);
    await Promise.all([
      gamification.loadDashboard(),
      gamification.loadProfileIdentity(),
    ]);
  }

  private async tryShowQueuedInterstitial(url: string): Promise<void> {
    const { AdPolicyService } = await import('./domains/monetization/ad-policy.service');
    await this.injector.get(AdPolicyService).showQueuedInterstitial(url);
  }

  private async recordStartupReady(): Promise<void> {
    const { PerformanceTelemetryService } = await import('./core/performance-telemetry.service');
    this.injector.get(PerformanceTelemetryService).record({
      metric: 'APP_STARTUP_READY',
      context: 'OTHER',
      durationMs: typeof performance === 'undefined' ? undefined : performance.now(),
    });
  }
}

function hasQueuedInterstitial(): boolean {
  try {
    return sessionStorage.getItem('scriptoria.ads.queued-interstitial.v1') !== null;
  } catch {
    return false;
  }
}
