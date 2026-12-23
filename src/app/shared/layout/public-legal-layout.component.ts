import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { ScriptoriaBrandComponent } from '../components/scriptoria-brand.component';

/**
 * The public frame used by legal documents.
 *
 * This deliberately does not import AppShell, session services, project
 * repositories, or any account-scoped navigation. Legal pages are also linked
 * from store listings and must remain readable before authentication exists.
 */
@Component({
  selector: 'scr-public-legal-layout',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, ScriptoriaBrandComponent],
  template: `
    <div class="public-legal-shell">
      <header class="public-legal-header">
        <a class="brand-link" routerLink="/" [attr.aria-label]="tr('Volver a Scriptoria')">
          <app-scriptoria-brand variant="horizontal" [size]="34" />
        </a>
        <nav [attr.aria-label]="tr('Documentos legales')">
          <a routerLink="/legal/privacidad" routerLinkActive="is-active">{{ tr('Privacidad') }}</a>
          <a routerLink="/legal/condiciones" routerLinkActive="is-active">{{ tr('Condiciones') }}</a>
        </nav>
      </header>

      <main class="public-legal-content">
        <router-outlet />
      </main>

      <footer class="public-legal-footer">
        <a routerLink="/">{{ tr('Volver a Scriptoria') }}</a>
      </footer>
    </div>
  `,
  styles: [`
    :host {
      /* Public reading must stay legible even when the account uses a light
         cosmetic theme. These tokens are scoped to this layout only. */
      --scr-text: #f1e9de;
      --scr-muted: #c8b8a9;
      --scr-accent: #d39165;
      --scr-border: rgba(211, 145, 101, .22);
      --scr-border-strong: rgba(211, 145, 101, .3);
      --scr-divider: rgba(211, 145, 101, .16);
      --scr-surface-soft: rgba(184, 92, 52, .1);
      display: block;
      width: 100%;
      height: 100%;
      min-height: 100%;
      color: #f1e9de;
      background: #171310;
      font-family: var(--scr-font-ui, Manrope, system-ui, sans-serif);
    }

    .public-legal-shell {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 100%;
      overflow: hidden;
      background:
        radial-gradient(circle at 50% -20%, rgba(184, 92, 52, .12), transparent 52%),
        #171310;
    }

    .public-legal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      flex: 0 0 auto;
      width: min(100%, 68rem);
      margin: 0 auto;
      padding: max(1rem, env(safe-area-inset-top)) max(1.25rem, env(safe-area-inset-right)) 1rem max(1.25rem, env(safe-area-inset-left));
      border-bottom: 1px solid rgba(211, 145, 101, .22);
    }

    .brand-link {
      color: inherit;
      text-decoration: none;
    }

    nav {
      display: flex;
      align-items: center;
      gap: .25rem;
    }

    nav a,
    .public-legal-footer a {
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      padding: 0 .75rem;
      border-radius: 999px;
      color: #c8b8a9;
      font-size: .875rem;
      text-decoration: none;
    }

    nav a:hover,
    nav a:focus-visible,
    nav a.is-active,
    .public-legal-footer a:hover,
    .public-legal-footer a:focus-visible {
      color: #f5d2b4;
      background: rgba(184, 92, 52, .16);
      outline: none;
    }

    .public-legal-content {
      position: relative;
      display: block;
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden;
    }

    .public-legal-content > router-outlet {
      /* Angular inserts the document AFTER this marker, not inside it.
         A full-height marker pushes the real document below the clipped slot. */
      display: none;
    }

    .public-legal-footer {
      display: flex;
      justify-content: center;
      flex: 0 0 auto;
      padding: .5rem 1rem max(.5rem, env(safe-area-inset-bottom));
      border-top: 1px solid rgba(211, 145, 101, .16);
    }

    @media (max-width: 620px) {
      .public-legal-header {
        align-items: flex-start;
        flex-direction: column;
        gap: .25rem;
      }

      nav {
        width: 100%;
        overflow-x: auto;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      nav a { transition: none; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicLegalLayoutComponent {
  readonly tr = uiText;
}
