import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import {
  CraftIssue,
  CraftPage,
  ReadingDirection,
  Spread,
  pageRhythm,
  panelWordCount,
  reviewPage,
  reviewTurn,
  spreads,
} from './manga-craft';

interface BoardPage {
  readonly page: CraftPage;
  readonly rhythm: string;
  readonly words: number;
  readonly issues: readonly CraftIssue[];
  /** Alturas relativas de cada viñeta, para dibujar la mancha de la página. */
  readonly blocks: readonly number[];
}

interface BoardSpread {
  readonly index: number;
  readonly pages: readonly BoardPage[];
  readonly turn: CraftIssue | null;
  /** La doble está completa y después viene un giro de hoja. */
  readonly turnsHere: boolean;
}

/**
 * La mesa de luz: el capítulo tal y como se va a leer.
 *
 * Hasta ahora el estudio manga era un archivador —entras a una carpeta, ves
 * una lista, entras a otra— y eso no es cómo trabaja nadie que dibuje. En
 * cómic la unidad no es la viñeta, es la **doble página**: la 2 y la 3 se ven
 * a la vez, son un solo campo visual. Y entre la 3 y la 4 hay un giro físico,
 * que es la única herramienta que tiene este medio y la prosa no.
 *
 * Aquí las páginas se enfrentan como en el papel, la mancha de cada una deja
 * ver de un vistazo si respira o va apretada, y el giro se señala donde cae.
 * No dibuja el cómic: dibuja su **ritmo**, que es lo que se decide al guionizar.
 */
@Component({
  selector: 'app-manga-spread-board',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    @if (board().length) {
      <div class="board" [class.rtl]="direction() === 'RTL'">
        @for (spread of board(); track spread.index) {
          <section class="spread" [attr.aria-label]="spreadLabel(spread)">
            <div class="sheets">
              @for (item of spread.pages; track item.page.id) {
                <button
                  type="button"
                  class="sheet"
                  [class.flagged]="item.issues.length > 0"
                  [class.empty]="item.page.panels.length === 0"
                  (click)="open.emit(item.page.id)"
                >
                  <span class="folio">{{ item.page.pageNumber }}</span>

                  <span class="mancha" aria-hidden="true">
                    @for (block of item.blocks; track $index) {
                      <span class="panel" [style.flex-grow]="block"></span>
                    }
                  </span>

                  <span class="foot">
                    <span class="rhythm">{{ item.rhythm }}</span>
                    @if (item.words) {
                      <span class="words">{{ tr('{p0} pal.', {p0: (item.words)}) }}</span>
                    }
                  </span>

                  @if (item.issues.length) {
                    <span class="flag" [attr.title]="item.issues[0].message">
                      <app-icon name="alert" size="12" />
                    </span>
                  }
                </button>
              }
            </div>

            @if (spread.turnsHere) {
              <p class="turn" [class.weak]="!!spread.turn">
                <app-icon name="chevron-right" size="12" />
                @if (spread.turn) {
                  {{ spread.turn.message }}
                } @else {
                  
                  {{ tr('Paso de página') }}
                }
              </p>
            }
          </section>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: block; }

    .board {
      display: flex;
      flex-direction: column;
      gap: var(--scr-space-4);
    }

    /* spreads() ya ordena la pareja según la lectura. El board conserva ese
       orden y no vuelve a invertirlo con CSS, porque eso cambiaría el lomo de
       las dobles RTL por segunda vez. */
    .sheets {
      display: flex;
      justify-content: center;
      gap: 2px;
      direction: ltr;
    }

    .sheet {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--scr-space-1);
      flex: 0 1 188px;
      aspect-ratio: 1 / 1.8;
      padding: var(--scr-space-2);
      border: 2px solid #d7d0c7;
      border-radius: 2px;
      background: #e9e4dc;
      color: #171411;
      box-shadow: 0 1px 0 rgba(255, 255, 255, .42);
      text-align: left;
    }

    /* Una página suelta no debe estirarse a ocupar la doble entera: se vería
       como una splash que nadie ha dibujado. */
    .sheets:has(.sheet:only-child) { justify-content: center; }

    .folio {
      font-size: var(--scr-type-nano);
      color: #635a53;
      font-variant-numeric: tabular-nums;
    }

    /* La mancha: cada viñeta es un bloque, y su reparto deja ver de un vistazo
       si la página respira o va apretada. */
    .mancha {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex: 1 1 auto;
      min-height: 0;
    }

    .panel {
      flex-basis: 0;
      min-height: 3px;
      border-radius: 1px;
      background: #292522;
      border: 1px solid #171411;
    }

    .empty .mancha {
      border: 1px dashed #81766c;
      border-radius: 2px;
    }

    .foot {
      display: flex;
      justify-content: space-between;
      gap: var(--scr-space-1);
      font-size: var(--scr-type-nano);
      color: #635a53;
    }

    .rhythm { text-transform: lowercase; }
    .words { font-variant-numeric: tabular-nums; }

    /* Sin rojo: una página cargada de texto no es un error, es una decisión
       que conviene ver. El aviso se señala, no se grita. */
    .flagged { border-color: var(--scr-accent); }

    .board:not(.rtl) .sheet { background: #edf0e8; }
    .board:not(.rtl) .panel:nth-child(3n + 1) { background: #3b6b7d; }
    .board:not(.rtl) .panel:nth-child(3n + 2) { background: #a76542; }

    .flag {
      position: absolute;
      top: var(--scr-space-1);
      right: var(--scr-space-1);
      color: var(--scr-accent);
      line-height: 0;
    }

    .turn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: var(--scr-space-1);
      margin: var(--scr-space-2) 0 0;
      font-size: var(--scr-type-nano);
      color: var(--scr-text-muted);
      text-transform: uppercase;
      letter-spacing: .08em;
    }

    /* Un giro sin gancho se dice en voz normal, no en mayúsculas de alarma. */
    .turn.weak {
      color: var(--scr-accent);
      text-transform: none;
      letter-spacing: 0;
    }

    @media (max-width: 460px) {
      .sheet { flex-basis: 108px; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MangaSpreadBoardComponent {
  readonly tr = uiText;

  readonly pages = input.required<readonly CraftPage[]>();
  readonly direction = input<ReadingDirection>('LTR');

  readonly open = output<string>();

  readonly board = computed<BoardSpread[]>(() =>
    spreads(this.pages(), this.direction()).map(spread => ({
      index: spread.index,
      pages: spread.pages.map(page => this.describe(page)),
      turn: reviewTurn(spread),
      turnsHere: spread.turnsAfter !== null,
    })),
  );

  spreadLabel(spread: BoardSpread): string {
    const folios = spread.pages.map(item => item.page.pageNumber).join(' y ');
    return spread.pages.length > 1 ? `Páginas ${folios}` : `Página ${folios}`;
  }

  private describe(page: CraftPage): BoardPage {
    return {
      page,
      rhythm: pageRhythm(page.panels.length),
      words: page.panels.reduce((total, panel) => total + panelWordCount(panel), 0),
      issues: reviewPage(page),
      // Una viñeta con mucho texto ocupa más sitio en la página real, así que
      // la mancha la dibuja más alta. Es la única pista de tamaño que se puede
      // dar sin saber la maqueta, y basta para ver dónde se acumula el peso.
      blocks: page.panels.map(panel => 1 + Math.min(panelWordCount(panel) / 12, 3)),
    };
  }
}
