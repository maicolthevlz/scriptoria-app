import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, NavigationStart, NavigationEnd } from '@angular/router';
import {Capacitor} from '@capacitor/core';
import {NativeAdHost} from './native-ad-host';
import {browsingAdRoute} from './ad-surface-policy';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { AdPolicyService } from './ad-policy.service';
import { AdPlacement } from './entitlements.models';
import { EntitlementsService } from './entitlements.service';
import { shouldShowAdSlot } from './ad-slot.visibility';

/**
 * Un espacio de financiación.
 *
 * Con `ADS_FREE` el componente **no renderiza absolutamente nada** — ni el
 * hueco, ni el borde, ni el margen — para que el supporter vea una aplicación
 * genuinamente limpia y no una silueta vacía donde antes había publicidad.
 *
 * Mientras no exista el SDK de mediación, y también cuando la red no rellene,
 * muestra una casa propia: explica que Scriptoria es gratis gracias a esto y
 * ofrece la alternativa. Nunca imita una tarjeta de proyecto, y va rotulado
 * como espacio de financiación para que no pueda confundirse con contenido.
 */
@Component({
  selector: 'app-ad-slot',
  standalone: true,
  imports: [RouterLink, ScriptoriaIconComponent],
  template: `
    @if (visible()) {
      <aside class="ad-slot" [attr.aria-label]="tr('Publicidad')">
        <p class="ad-label">
          <app-icon name="sparkles" size="12" />

          {{ tr('Publicidad') }}
        </p>

        @if (nativeSlot()) {
          <div #nativeHost class="native-host" [attr.aria-label]="tr('Publicidad')"></div>
        } @else if (bannerLoaded()) {
          <p class="ad-copy">{{ tr('Anuncio visible en la parte inferior de la pantalla.') }}</p>
        } @else {
        <p class="ad-copy">

          {{ tr('Scriptoria es gratis gracias a este espacio. Puedes quitarlo apoyando el desarrollo.') }}
        </p>
        }

        <a class="ad-action" routerLink="/apoyo">

          {{ tr('Ayuda al desarrollador') }}
          <app-icon name="arrow-right" size="14" />
        </a>
      </aside>
    }
  `,
  styles: [`
    :host { display: block; }
    .native-host { height: 440px; width: 100%; contain: layout; }

    /* Deliberadamente distinto de una tarjeta de proyecto: fondo hundido, sin
       portada, sin elevación al pasar el ratón. No debe poder confundirse con
       contenido del usuario. */
    .ad-slot {
      min-height: 140px;
      display: grid;
      gap: var(--scr-space-2);
      padding: var(--scr-space-4) var(--scr-space-5);
      border: 1px dashed var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-panel-inset);
    }

    .ad-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .ad-copy {
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
      line-height: var(--scr-leading-normal);
    }

    .ad-action {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--scr-gold);
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-semibold);
      text-decoration: none;
      justify-self: start;
    }

    .ad-action:hover { color: var(--scr-gold); text-decoration: underline; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdSlotComponent {
  readonly tr = uiText;

  private readonly entitlements = inject(EntitlementsService);
  private readonly ads = inject(AdPolicyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router=inject(Router);
  private readonly element=inject<ElementRef<HTMLElement>>(ElementRef);
  readonly nativeHost=viewChild<ElementRef<HTMLElement>>('nativeHost');
  readonly nativeSlot=signal(false);
  private readonly nativeLoaded=signal(false);
  private readonly active=signal(true);
  private readonly ownerPath='/'+inject(ActivatedRoute).snapshot.pathFromRoot.flatMap(route=>route.url.map(segment=>segment.path)).join('/');
  private revision=0;

  readonly placement = input.required<AdPlacement>();
  /**
   * Cuántos elementos reales hay antes de este espacio. La biblioteca no debe
   * enseñar un anuncio a alguien que todavía no tiene obras que mirar.
   */
  readonly afterItems = input(0);
  readonly minItems = input(0);
  readonly bannerLoaded = signal(false);
  private readonly bannerRequested = signal(false);

  readonly visible = computed(() =>
    this.active()&&shouldShowAdSlot(this.entitlements.mayRequestAds(), this.afterItems(), this.minItems()),
  );

  private readonly requestPlacement = effect(() => {
    if (!this.visible()) {
      this.revision++;
      this.bannerRequested.set(false);
      this.bannerLoaded.set(false);
      this.nativeSlot.set(false);this.nativeLoaded.set(false);
      void this.ads.hideBanner();
      void this.ads.hideNative();
      return;
    }
    if (this.bannerRequested()) return;
    this.bannerRequested.set(true);
    void this.loadBannerPlacement();
  });

  constructor() {
    const page=this.element.nativeElement.closest('.ion-page');
    const update=()=>this.active.set(!this.element.nativeElement.closest('.ion-page-hidden')&&browsingAdRoute(this.router.url)&&this.router.url.split(/[?#]/u)[0]===this.ownerPath);
    const observer=new MutationObserver(update);
    if(page)observer.observe(page,{attributes:true,attributeFilter:['class']});
    const navigation=this.router.events.subscribe(event=>{
      if(event instanceof NavigationStart){this.active.set(false);this.revision++;void this.ads.hideNative();void this.ads.hideBanner();}
      if(event instanceof NavigationEnd)update();
    });
    const interrupt=()=>{
      if(!this.active())return;
      if(document.visibilityState==='hidden'||document.querySelector('[aria-modal="true"],dialog[open],ion-alert,input:focus,textarea:focus,[contenteditable="true"]:focus')){
        this.active.set(false);this.revision++;void this.ads.hideNative();void this.ads.hideBanner();
      }
    };
    const interruptionEvents=['focusin','visibilitychange','ionModalWillPresent','ionAlertWillPresent','toggle'];
    for(const event of interruptionEvents)document.addEventListener(event,interrupt,true);
    update();
    this.destroyRef.onDestroy(() => {observer.disconnect();navigation.unsubscribe();for(const event of interruptionEvents)document.removeEventListener(event,interrupt,true);this.revision++;void this.ads.hideBanner();void this.ads.hideNative();});
    effect(onCleanup=>{
      const host=this.nativeHost();
      if(!host||!this.nativeLoaded()||!this.visible())return;
      const geometry=new NativeAdHost(host.nativeElement,frame=>this.ads.positionNative(frame));
      onCleanup(()=>geometry.dispose());
    });
  }

  private async loadBannerPlacement(): Promise<void> {
    if (!this.visible()) return;
    const revision=++this.revision;

    try {
      if(Capacitor.getPlatform()==='android'&&['HOME_NATIVE','LIBRARY_NATIVE'].includes(this.placement())){
        const loaded=await this.ads.loadNative(this.placement());
        if(revision!==this.revision||!this.visible())return;
        if(loaded){this.nativeSlot.set(true);this.nativeLoaded.set(true);return;}
      }
      const loaded=await this.ads.showBanner(this.placement());
      if(revision===this.revision&&this.visible())this.bannerLoaded.set(loaded);
    } catch {
      this.bannerLoaded.set(false);
    }
  }
}
