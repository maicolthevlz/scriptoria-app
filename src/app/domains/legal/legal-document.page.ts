import {localizedDateFormat} from '../../shared/i18n/ui-locale';
import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { LegalDocument } from './legal.models';
import { PRIVACY_POLICY } from './privacy-policy.content';
import { TERMS_OF_SERVICE } from './terms-of-service.content';

/** Documentos alcanzables por ruta. */
export const LEGAL_DOCUMENTS_BY_SLUG: Readonly<Record<string, LegalDocument>> = {
  privacidad: PRIVACY_POLICY,
  privacy: PRIVACY_POLICY,
  condiciones: TERMS_OF_SERVICE,
  terminos: TERMS_OF_SERVICE,
  terms: TERMS_OF_SERVICE,
};

/**
 * Muestra un documento legal dentro de la aplicación.
 *
 * Se renderiza desde datos empaquetados con la app y no desde una URL remota:
 * el usuario debe poder leer a qué se comprometió aunque esté sin conexión, y
 * un documento que sólo vive en un servidor puede cambiar sin que quede rastro
 * de lo que decía cuando lo aceptó.
 */
@Component({
  standalone: true,
  selector: 'scr-legal-document-page',
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="legal-content" #legalScroller tabindex="0" role="region" [attr.aria-label]="document().title">
      <article class="legal-page">
        <header class="legal-header">
          <a class="back-link" routerLink="/">{{ tr('← Volver a Scriptoria') }}</a>
          <h1>{{ document().title }}</h1>
          <p class="legal-meta">
            {{ tr('Versión {p0} · vigente desde {p1}', {p0: (document().version), p1: (effectiveDate())}) }}</p>
        </header>

        @for (paragraph of document().intro; track paragraph) {
          <p class="legal-intro">{{ tr(paragraph) }}</p>
        }

        @for (section of document().sections; track section.heading) {
          <section class="legal-section">
            <h2>{{ section.heading }}</h2>

            @for (block of section.blocks; track $index) {
              @switch (block.kind) {
                @case ('text') {
                  <p>{{ tr(block.value) }}</p>
                }
                @case ('callout') {
                  <p class="legal-callout">{{ tr(block.value) }}</p>
                }
                @case ('list') {
                  <ul>
                    @for (item of block.items; track item) { <li>{{ tr(item) }}</li> }
                  </ul>
                }
                @case ('table') {
                  <div class="legal-table-scroll">
                    <table>
                      <thead>
                        <tr>
                          @for (header of block.headers; track header) { <th>{{ tr(header) }}</th> }
                        </tr>
                      </thead>
                      <tbody>
                        @for (row of block.rows; track $index) {
                          <tr>
                            @for (cell of row; track $index) { <td>{{ tr(cell) }}</td> }
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              }
            }
          </section>
        }

        <nav class="legal-navigation" [attr.aria-label]="tr('Cambiar documento legal')">
          <a routerLink="/legal/privacidad">{{ tr('Política de privacidad') }}</a>
          <a routerLink="/legal/condiciones">{{ tr('Términos y condiciones') }}</a>
        </nav>
      </article>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      min-height: 0;
    }
    .legal-content {
      width: 100%;
      height: 100%;
      overflow: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
    }
    .legal-page {
      min-width: 0;
      overflow-wrap: anywhere;
      max-width: 50rem;
      margin: 0 auto;
      padding: var(--scr-space-6, 1.5rem) var(--scr-space-5, 1.25rem) var(--scr-space-10, 4rem);
      color: var(--scr-text, #F5F5F7);
      font-family: var(--scr-font-ui);
      line-height: var(--scr-leading-relaxed, 1.65);
    }
    .legal-header {
      /* Global app headers use a horizontal toolbar. A document header must
         stack its return link, title and date, especially on narrow phones. */
      display: block;
      width: 100%;
      min-width: 0;
    }
    .back-link {
      display: inline-block;
      margin-bottom: var(--scr-space-4, 1rem);
      color: var(--scr-muted);
      text-decoration: none;
      font-size: var(--scr-text-sm, .875rem);
      /* Objetivo táctil: un enlace de vuelta de 14px de alto es inalcanzable
         con el pulgar. */
      min-height: 44px;
      display: inline-flex;
      align-items: center;
    }
    h1 {
      font-family: var(--scr-font-editorial);
      font-size: var(--scr-text-3xl, 1.875rem);
      line-height: var(--scr-leading-tight, 1.15);
      margin: 0 0 var(--scr-space-2, .5rem);
    }
    .legal-meta {
      color: var(--scr-muted);
      font-size: var(--scr-text-sm, .875rem);
      margin: 0 0 var(--scr-space-6, 1.5rem);
      padding-bottom: 24px;
      border-bottom: 1px solid var(--scr-border-strong);
    }
    .legal-navigation {
      display: flex;
      flex-wrap: wrap;
      gap: .5rem;
      margin-top: 2.5rem;
      padding-top: 1.25rem;
      border-top: 1px solid var(--scr-border-strong, rgba(211, 145, 101, .28));
    }
    .legal-navigation a {
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      padding: 0 .8rem;
      border: 1px solid var(--scr-border, rgba(211, 145, 101, .25));
      border-radius: 999px;
      color: var(--scr-accent, #d39165);
      text-decoration: none;
    }
    .legal-navigation a:hover,
    .legal-navigation a:focus-visible {
      background: color-mix(in srgb, var(--scr-accent, #d39165) 12%, transparent);
      outline: none;
    }
    .legal-intro { color: var(--scr-muted); }
    .legal-section { margin-top: var(--scr-space-8, 2rem); padding-top:20px; border-top:1px solid var(--scr-divider); }
    h2 {
      font-family: var(--scr-font-editorial);
      font-size: var(--scr-text-xl, 1.25rem);
      margin: 0 0 var(--scr-space-3, .75rem);
    }
    p { margin: 0 0 var(--scr-space-4, 1rem); }
    ul { margin: 0 0 var(--scr-space-4, 1rem); padding-left: 1.25rem; }
    li { margin-bottom: var(--scr-space-2, .5rem); }
    .legal-callout {
      padding: var(--scr-space-4, 1rem);
      border-left: 3px solid var(--scr-accent, #7C5CFF);
      background: var(--scr-surface-soft);
      border-radius: var(--scr-radius-md, .5rem);
      font-weight: var(--scr-weight-medium, 500);
    }
    /* La tabla scrollea dentro de su caja: la página nunca debe scrollear en
       horizontal, y en móvil una tabla de tres columnas no cabe. */
    .legal-table-scroll {
      overflow-x: auto;
      margin: 0 0 var(--scr-space-4, 1rem);
      -webkit-overflow-scrolling: touch;
    }
    table { border-collapse: collapse; width: 100%; font-size: var(--scr-text-sm, .875rem); }
    th, td {
      text-align: left;
      padding: var(--scr-space-3, .75rem);
      border-bottom: 1px solid var(--scr-border);
      vertical-align: top;
    }
    th { color: var(--scr-muted); font-weight: var(--scr-weight-semibold, 600); }
  `],
})
export class LegalDocumentPage {
  readonly tr = uiText;

  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('legalScroller');

  /**
   * Permite incrustar la página con un documento concreto. Cuando no se pasa
   * —el caso de la ruta— se resuelve por el segmento de la URL.
   */
  readonly slug = input<string | null>(null);

  readonly document = computed<LegalDocument>(() => {
    const requested = this.slug() ?? this.params().get('slug') ?? '';
    // Un slug desconocido muestra la política en vez de una página en blanco:
    // el usuario llegó buscando información legal y debe encontrar alguna.
    return LEGAL_DOCUMENTS_BY_SLUG[requested] ?? PRIVACY_POLICY;
  });

  readonly effectiveDate = computed(() => formatLegalEffectiveDate(this.document().effectiveDate));

  constructor() {
    // The router reuses this component for /legal/:slug. Refresh the document
    // reactively and start reading at the top, not at the previous scroll offset.
    effect(() => {
      this.document();
      this.scroller()?.nativeElement.scrollTo({ top: 0, left: 0 });
    });
  }
}

/** Legal effective dates are civil dates, not instants in the reader's zone. */
export function formatLegalEffectiveDate(isoDay: string): string {
  return localizedDateFormat({dateStyle:'long',timeZone:'UTC'}).format(new Date(`${isoDay}T00:00:00Z`));
}
