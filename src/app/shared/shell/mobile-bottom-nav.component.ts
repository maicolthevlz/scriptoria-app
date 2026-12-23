import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ThemeAwareIconComponent } from '../components/theme-aware-icon.component';
import { MOBILE_TABS, TINTA_STORE_DESTINATION } from './shell-navigation';
import { ShellStateService } from './shell-state.service';

@Component({
  selector: 'app-mobile-bottom-nav',
  standalone: true,
  imports: [RouterLink, ThemeAwareIconComponent],
  template: `
    <nav class="bottom-nav" data-scr-view="bottom-nav" [attr.aria-label]="tr('Navegación principal')">
      @for (tab of tabs(); track tab.key) {
        <a
          class="tab"
          data-scr-motion="tab"
          [class.is-active]="shell.activeKey() === tab.key"
          [routerLink]="tab.route"
          [queryParams]="tab.queryParams ?? null"
          [attr.aria-current]="shell.activeKey() === tab.key ? 'page' : null"
        >
          <app-theme-icon [name]="tab.icon" size="22" />
          <span>{{ tab.label }}</span>
        </a>
      }
    </nav>
  `,
  styles: [`
    :host { display: contents; }

    .bottom-nav {
      position: fixed;
      /* Sits above the native ad banner when one is showing. The banner is
         painted outside the WebView, so nothing else can push this up. */
      inset: auto 0 var(--scr-ad-banner-height, 0px);
      z-index: 60;
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      height: calc(var(--scr-bottom-nav-height) + var(--scr-safe-bottom));
      padding: 0 max(var(--scr-space-2), var(--scr-safe-right)) var(--scr-safe-bottom) max(var(--scr-space-2), var(--scr-safe-left));
      border-top: 1px solid var(--scr-border-subtle);
      background: color-mix(in srgb, var(--scr-surface-glass-strong) var(--scr-background-chrome-alpha, 100%), transparent);
      backdrop-filter: var(--scr-glass-blur);
    }

    .tab {
      position: relative;
      display: grid;
      place-items: center;
      align-content: center;
      gap: 3px;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-medium);
      letter-spacing: .01em;
      -webkit-tap-highlight-color: transparent;
      transition:
        color var(--scr-duration-fast) var(--scr-ease-standard),
        transform var(--scr-duration-fast) var(--scr-ease-enter);
    }

    /* Touch target stays 48px+ even though the label sits tight to the icon. */
    .tab::before {
      content: '';
      position: absolute;
      width: 64px;
      height: 100%;
      min-height: var(--scr-touch-target);
    }

    .tab::after {
      content: '';
      position: absolute;
      top: 0;
      width: 32px;
      height: 2px;
      border-radius: var(--scr-radius-pill);
      background: var(--scr-accent);
      opacity: 0;
      transform: scaleX(.45);
      transition:
        opacity var(--scr-duration-fast) var(--scr-ease-standard),
        transform var(--scr-duration) var(--scr-ease-enter);
    }

    /* Pestaña activa: luz cobre que sube desde el borde, como la lámpara del escritorio. */
    .tab.is-active {
      color: var(--scr-accent-contrast);
      background:
        radial-gradient(80% 90% at 50% 0%, color-mix(in srgb, var(--scr-accent) 26%, transparent), transparent 70%),
        var(--scr-surface-selected);
    }

    .tab.is-active app-theme-icon {
      filter: drop-shadow(0 0 7px color-mix(in srgb, var(--scr-accent) 75%, transparent));
      transform: translateY(calc(var(--scr-distance-1) * -1));
    }

    .tab.is-active::after { opacity: 1; transform: scaleX(1); }

    .tab:focus-visible { outline-offset: -3px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileBottomNavComponent {
  readonly tr = uiText;

  readonly shell = inject(ShellStateService);
  readonly tabs = computed(() => this.shell.activeKey() === 'store' || this.shell.activeKey() === 'rewards'
    ? [MOBILE_TABS[0], MOBILE_TABS[1], MOBILE_TABS[2], TINTA_STORE_DESTINATION, MOBILE_TABS[4]] : MOBILE_TABS);
}
