import {uiText} from '../i18n/ui-locale';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
} from '@angular/core';
import { LocalSyncStatusComponent } from '../components/local-sync-status.component';
import { NgTemplateOutlet } from '@angular/common';

import { ScriptoriaBrandComponent } from '../components/scriptoria-brand.component';
import { ScriptoriaIconComponent } from '../components/scriptoria-icon.component';
import { GestureNavigationService } from '../navigation/gesture-navigation.service';
import { CommandPaletteComponent } from '../navigation/command-palette.component';
import { CommandPaletteService } from '../navigation/command-palette.service';
import { DesktopSidebarComponent } from './desktop-sidebar.component';
import { MobileBottomNavComponent } from './mobile-bottom-nav.component';
import { ShellStateService } from './shell-state.service';
import { isCurrentBrowserLegalUrl, isPublicLegalUrl } from '../layout/public-legal-layout.models';

/**
 * The Scriptoria application shell.
 *
 * Desktop gets a persistent sidebar; phones get a five-item bottom bar and a
 * compact brand header. Writer Mode and the auth flow opt out entirely via
 * `ShellStateService.chrome` — the shell is never "shrunk" onto a smaller
 * viewport, each breakpoint composes its own navigation.
 */
@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    LocalSyncStatusComponent,
    DesktopSidebarComponent,
    MobileBottomNavComponent,
    CommandPaletteComponent,
    ScriptoriaBrandComponent,
    ScriptoriaIconComponent,
  ],
  template: `
    <!-- A projection slot must be declared exactly once. Angular assigns
         projected nodes at compile time, not to whichever @if is active. -->
    <ng-template #routeContent><ng-content /></ng-template>
    @if (isPublicLegal()) {
      <ng-container [ngTemplateOutlet]="routeContent" />
    } @else {
    <div class="shell" [attr.data-chrome]="chrome()">
      <button type="button" class="scr-skip-link" (click)="skipToContent()">{{ tr('Saltar al contenido') }}</button>
      @if (showChrome()) {
        @defer (on immediate) { <app-desktop-sidebar /> }
      }

      <div class="shell-viewport">
        @if (showChrome()) {
          <header class="mobile-topbar" data-scr-view="topbar">
            <button
              type="button"
              class="topbar-menu"
              data-scr-motion="surface"
              aria-controls="scriptoria-sidebar"
              [attr.aria-expanded]="shell.drawerOpen()"
              [attr.aria-label]="tr('Abrir navegación')"
              (click)="shell.toggleDrawer()"
            >
              <app-icon name="menu" size="21" />
            </button>

            <app-scriptoria-brand variant="horizontal" [size]="26" />

            <span class="topbar-spacer"></span>

            <button
              type="button"
              class="topbar-menu is-trailing"
              [attr.aria-label]="tr('Abrir búsqueda de comandos')"
              (click)="commands.show()"
            >
              <app-icon name="search" size="20" />
            </button>
          </header>
        }

        <!-- The back-gesture peel. The transform follows the finger in real
             time; anime.js is deliberately not in this path, because a JS
             tick between the touch event and the paint is exactly what makes
             a drag feel detached from the thumb. -->
        @defer (when shell.projectId()) { <scr-local-sync-status /> }
        <main
          id="scriptoria-main" tabindex="-1"
          class="shell-content"
          [class.has-bottom-nav]="showChrome()"
          [class.is-dragging]="gesture.dragging()"
          [style.--drag]="gesture.progress()"
        >
          <ng-container [ngTemplateOutlet]="routeContent" />
        </main>

        @if (gesture.dragging()) {
          <span class="drag-edge" aria-hidden="true"></span>
        }
      </div>

      @if (showChrome()) {
        @defer (on immediate) {
          <app-mobile-bottom-nav />
        }
      }

      @if (chrome() !== 'bare') {
        @defer (when commands.open(); prefetch on idle) {
          <app-command-palette />
        }
      }
    </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      min-height: 0;
    }

    .shell {
      position: relative;
      isolation: isolate;
      display: flex;
      width: 100%;
      height: 100%;
      min-height: 0;
      /* The global canvas belongs to body/ion-app. Keeping this surface
         transparent lets the ambient sibling sit between that canvas and the
         interface instead of being buried below an opaque shell fill. */
      background: transparent;
    }

    .shell-viewport {
      position: relative;
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }

    .shell-content {
      display: flex;
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden;
    }

    .mobile-topbar { display: none; }

    /* ── Interactive back gesture ─────────────────────────────────── */

    .shell-content.is-dragging {
      /* The page travels a fraction of the drag so the surface underneath is
         revealed rather than pushed — the same parallax the platform uses. */
      transform: translate3d(calc(var(--drag, 0) * 42%), 0, 0);
      border-radius: var(--scr-radius-lg);
      box-shadow: var(--scr-shadow-lg);
      overflow: hidden;
      will-change: transform;
    }

    html[dir='rtl'] .shell-content.is-dragging {
      transform: translate3d(calc(var(--drag, 0) * -42%), 0, 0);
    }

    /* Spring back when the finger lifts without completing. */
    .shell-content:not(.is-dragging) {
      transition: transform var(--scr-duration) var(--scr-ease-enter, var(--scr-ease));
    }

    .drag-edge {
      position: absolute;
      inset: 0 auto 0 0;
      z-index: 1;
      width: 2px;
      background: linear-gradient(180deg, transparent, var(--scr-accent), transparent);
      opacity: calc(var(--drag, 0) * 0.9);
      pointer-events: none;
    }

    /* ── Desktop ─────────────────────────────────────────────────── */
    @media (min-width: 1181px) {
      .shell[data-chrome='full'] { --scr-shell-nav-offset: 0px; }
    }

    /* ── Tablet: drawer sidebar, top bar returns as the menu affordance ── */
    @media (max-width: 1180px) {
      .mobile-topbar {
        position: sticky;
        top: 0;
        z-index: 25;
        display: flex;
        align-items: center;
        gap: var(--scr-space-3);
        height: calc(54px + var(--scr-safe-top));
        padding: var(--scr-safe-top) max(var(--scr-space-4), var(--scr-safe-right)) 0 max(var(--scr-space-4), var(--scr-safe-left));
        border-bottom: 1px solid var(--scr-border-subtle);
        background: color-mix(in srgb, var(--scr-surface-glass-strong) var(--scr-background-chrome-alpha, 100%), transparent);
        backdrop-filter: var(--scr-glass-blur);
      }

      .topbar-menu {
        display: grid;
        place-items: center;
        width: var(--scr-touch-target);
        height: var(--scr-touch-target);
        margin-left: -8px;
        border: 0;
        border-radius: var(--scr-radius-sm);
        background: transparent;
        color: var(--scr-text-secondary);
      }

      .topbar-menu.is-trailing { margin-left: 0; margin-right: -8px; }
      .topbar-menu:hover { background: var(--scr-panel-hover); color: var(--scr-text-primary); }
      .topbar-spacer { flex: 1 1 auto; }
    }

    /* ── Phone: bottom navigation owns primary movement ──────────── */
    @media (max-width: 767px) {
      .shell[data-chrome='full'] {
        /* The ad banner is a native surface over the bottom of the WebView, so
           scrolled content has to clear it as well as the navigation. */
        --scr-shell-nav-offset: calc(
          var(--scr-bottom-nav-height) + var(--scr-safe-bottom) + var(--scr-ad-banner-height, 0px)
        );
      }

      .shell-content.has-bottom-nav {
        /* Ionic content owns the scroll area. Padding this flex item creates
           a competing scroller and can trap swipe gestures on touch devices. */
        padding-bottom: 0;
      }
    }

    @media (min-width: 768px) {
      app-mobile-bottom-nav { display: none; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShellComponent implements AfterViewInit {
  readonly tr = uiText;

  readonly shell = inject(ShellStateService);
  readonly gesture = inject(GestureNavigationService);
  readonly commands = inject(CommandPaletteService);

  private readonly host:ElementRef<HTMLElement> = inject(ElementRef);

  readonly chrome = computed(() => this.shell.chrome());
  readonly showChrome = computed(() => this.chrome() === 'full');
  readonly isPublicLegal = computed(() => isPublicLegalUrl(this.shell.url()) || isCurrentBrowserLegalUrl());

  @HostListener('document:keydown', ['$event'])
  onCommandShortcut(event: KeyboardEvent): void {
    if (this.chrome() === 'bare' || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    this.commands.toggle();
  }

  ngAfterViewInit(): void {
    // Listening on the shell rather than on each page keeps the gesture alive
    // across navigations and means a routed page can never forget to wire it.
    this.gesture.attach(this.host.nativeElement);
  }

  skipToContent():void {
    const content=this.host.nativeElement.querySelector<HTMLElement>('#scriptoria-main');
    const heading=content?.querySelector<HTMLElement>('.ion-page:not(.ion-page-hidden) h1');
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
    else content?.focus({preventScroll:true});
  }
}
