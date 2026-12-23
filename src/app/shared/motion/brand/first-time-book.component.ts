import {uiText} from '../../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';

import { FrameClock } from './runtime/frame-clock';
import {
  BOOK_BOX,
  BOOK_DURATION,
  BOOK_FALLBACK_T,
  BOOK_STAGE,
  bookAt,
  closedBookGeometry,
  dustMotes,
  dustOpacity,
  floatingLetters,
  lightShaft,
  openBookGeometry,
} from './runtime/book';

/**
 * Primera vez: «El libro que se enciende».
 *
 * Toda la geometría vive en `runtime/book`, que es puro y se prueba sin montar
 * nada; aquí solo está lo que necesita el DOM — los degradados, que no caben en
 * un atributo, y el reloj.
 *
 * La pieza está dibujada en el lienzo de móvil del original (9:19,5). El SVG se
 * estira a la pantalla entera con `meet`, así que en una tableta o en la web
 * queda centrada y con sus proporciones en vez de deformarse.
 *
 * Con `prefers-reduced-motion` no se congela el último fotograma sino el de
 * 4,7 s, que es el que eligió el original: a los 6,0 el libro ya se ha ido.
 * Y sin polvo — el polvo solo tiene sentido en movimiento.
 */
@Component({
  selector: 'app-first-time-book',
  standalone: true,
  template: `
    <svg [attr.viewBox]="'0 0 ' + stage.W + ' ' + stage.H" class="book-stage"
         preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <radialGradient id="bk-shadow">
          <stop offset="0%" stop-color="#000" stop-opacity="0.6"/>
          <stop offset="100%" stop-color="#000" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="bk-edge" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#E2D3BC"/>
          <stop offset="100%" stop-color="#9E8A6C"/>
        </linearGradient>
        <linearGradient id="bk-leather" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3A2A32"/>
          <stop offset="100%" stop-color="#150E13"/>
        </linearGradient>
        <linearGradient id="bk-leatherTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#4A3640"/>
          <stop offset="55%" stop-color="#3A2A32"/>
          <stop offset="100%" stop-color="#241A20"/>
        </linearGradient>
        <!-- Las dos páginas se iluminan desde el pliegue hacia fuera, cada una
             hacia su lado: es lo que las curva. -->
        <linearGradient id="bk-pageL" x1="1" y1="0" x2="0" y2="0.4">
          <stop offset="0%" stop-color="#BFAA8C"/>
          <stop offset="18%" stop-color="#E2D3BC"/>
          <stop offset="70%" stop-color="#F4EBDC"/>
          <stop offset="100%" stop-color="#EFE3D0"/>
        </linearGradient>
        <linearGradient id="bk-pageR" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stop-color="#BFAA8C"/>
          <stop offset="18%" stop-color="#E2D3BC"/>
          <stop offset="70%" stop-color="#F4EBDC"/>
          <stop offset="100%" stop-color="#EFE3D0"/>
        </linearGradient>
        <linearGradient id="bk-turn" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFF9EE" stop-opacity="0.96"/>
          <stop offset="55%" stop-color="#F4EBDC" stop-opacity="0.9"/>
          <stop offset="100%" stop-color="#C9B597" stop-opacity="0.85"/>
        </linearGradient>
        <linearGradient id="bk-turnBack" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#D8C7AB" stop-opacity="0.95"/>
          <stop offset="60%" stop-color="#BCA786" stop-opacity="0.92"/>
          <stop offset="100%" stop-color="#9E8A6C" stop-opacity="0.9"/>
        </linearGradient>
        <linearGradient id="bk-curveL" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0%" stop-color="#4A3A28" stop-opacity="0.42"/>
          <stop offset="22%" stop-color="#8E7B5C" stop-opacity="0.14"/>
          <stop offset="58%" stop-color="#FFFDF6" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="#6B5B45" stop-opacity="0.16"/>
        </linearGradient>
        <linearGradient id="bk-curveR" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#4A3A28" stop-opacity="0.42"/>
          <stop offset="22%" stop-color="#8E7B5C" stop-opacity="0.14"/>
          <stop offset="58%" stop-color="#FFFDF6" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="#6B5B45" stop-opacity="0.16"/>
        </linearGradient>
        <linearGradient id="bk-ribbon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#8E2F3A"/>
          <stop offset="55%" stop-color="#B8434F"/>
          <stop offset="100%" stop-color="#6E2129"/>
        </linearGradient>
        <linearGradient id="bk-gutter" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#7A674C" stop-opacity="0"/>
          <stop offset="50%" stop-color="#5C4A34" stop-opacity="0.85"/>
          <stop offset="100%" stop-color="#7A674C" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="bk-shaftW" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="#FFDFA6" stop-opacity="0.5"/>
          <stop offset="100%" stop-color="#FFDFA6" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="bk-shaftV" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="#B89AFF" stop-opacity="0.5"/>
          <stop offset="100%" stop-color="#B89AFF" stop-opacity="0"/>
        </linearGradient>
        <radialGradient id="bk-bloomW">
          <stop offset="0%" stop-color="#FFF3D6" stop-opacity="0.9"/>
          <stop offset="45%" stop-color="#D9A94A" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="#D9A94A" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="bk-bloomV">
          <stop offset="0%" stop-color="#F0E6FF" stop-opacity="0.9"/>
          <stop offset="45%" stop-color="#6D2EFF" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="#6D2EFF" stop-opacity="0"/>
        </radialGradient>
        <filter id="bk-shaftBlur" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="14"/>
        </filter>
        <filter id="bk-lineGlow" x="-40%" y="-80%" width="180%" height="260%">
          <feDropShadow dx="0" dy="0" stdDeviation="13" flood-color="#D9A94A" flood-opacity="0.4"/>
        </filter>
        <clipPath id="bk-clip">
          <rect [attr.x]="pages().clip.x" [attr.y]="pages().clip.y"
                [attr.width]="pages().clip.width" [attr.height]="pages().clip.height"/>
        </clipPath>
      </defs>

      @if (frame(); as f) {
        <g [attr.opacity]="f.presence" [attr.transform]="breathe()">
          <!-- ── el tomo cerrado ──────────────────────────────────── -->
          @if (closed(); as cb) {
            <g [attr.opacity]="f.closed">
              <ellipse [attr.cx]="cb.shadow.cx" [attr.cy]="cb.shadow.cy"
                       [attr.rx]="cb.shadow.rx" [attr.ry]="cb.shadow.ry"
                       [attr.fill]="cb.shadow.fill" [attr.opacity]="cb.shadow.opacity"/>

              <rect [attr.x]="cb.edge.x" [attr.y]="cb.edge.y"
                    [attr.width]="cb.edge.width" [attr.height]="cb.edge.height"
                    [attr.rx]="cb.edge.rx" [attr.fill]="cb.edge.fill"/>
              @for (l of cb.edgeLines; track $index) {
                <line [attr.x1]="l.x1" [attr.y1]="l.y1" [attr.x2]="l.x2" [attr.y2]="l.y2"
                      [attr.stroke]="l.stroke" [attr.stroke-width]="l.strokeWidth"
                      [attr.opacity]="l.opacity"/>
              }

              <rect [attr.x]="cb.cover.x" [attr.y]="cb.cover.y"
                    [attr.width]="cb.cover.width" [attr.height]="cb.cover.height"
                    [attr.rx]="cb.cover.rx" [attr.fill]="cb.cover.fill"/>
              <rect [attr.x]="cb.spine.x" [attr.y]="cb.spine.y"
                    [attr.width]="cb.spine.width" [attr.height]="cb.spine.height"
                    [attr.fill]="cb.spine.fill"/>
              <rect [attr.x]="cb.seam.x" [attr.y]="cb.seam.y"
                    [attr.width]="cb.seam.width" [attr.height]="cb.seam.height"
                    [attr.fill]="cb.seam.fill" [attr.opacity]="cb.seam.opacity"/>
              @for (b of cb.bands; track $index) {
                <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.width" [attr.height]="b.height"
                      [attr.fill]="b.fill" [attr.opacity]="b.opacity"/>
              }

              <rect [attr.x]="cb.frame.x" [attr.y]="cb.frame.y"
                    [attr.width]="cb.frame.width" [attr.height]="cb.frame.height"
                    fill="none" [attr.stroke]="cb.frame.stroke"
                    [attr.stroke-width]="cb.frame.strokeWidth" [attr.opacity]="cb.frame.opacity"/>

              <g [attr.transform]="cb.emblem.transform">
                <path [attr.d]="cb.emblem.d" fill="#D9A94A" [attr.opacity]="cb.emblem.opacity"/>
              </g>
              <path [attr.d]="cb.sheen" fill="#FFF" opacity="0.05"/>
            </g>
          }

          <!-- ── el tomo abierto ──────────────────────────────────── -->
          @if (pages(); as bk) {
            <g [attr.opacity]="f.opened">
              <ellipse [attr.cx]="bk.shadow.cx" [attr.cy]="bk.shadow.cy"
                       [attr.rx]="bk.shadow.rx" [attr.ry]="bk.shadow.ry"
                       [attr.fill]="bk.shadow.fill" [attr.opacity]="bk.shadow.opacity"/>

              @for (p of bk.covers; track $index) {
                <path [attr.d]="p.d" [attr.fill]="p.fill" [attr.stroke]="p.stroke"
                      [attr.stroke-width]="p.strokeWidth" [attr.opacity]="p.opacity"/>
              }

              @for (p of bk.block; track $index) {
                <path [attr.d]="p.d" [attr.fill]="p.fill" [attr.stroke]="p.stroke"
                      [attr.stroke-width]="p.strokeWidth" [attr.stroke-opacity]="p.strokeOpacity"
                      [attr.opacity]="p.opacity"/>
              }

              <g [attr.opacity]="bk.contentOpacity" clip-path="url(#bk-clip)">
                @for (r of bk.rows; track $index) {
                  <path [attr.d]="r.d" fill="none" [attr.stroke]="r.stroke"
                        [attr.stroke-width]="r.strokeWidth" stroke-linecap="round"
                        [attr.opacity]="r.opacity"/>
                }
                <text class="drop-cap" [attr.x]="bk.dropCap.x" [attr.y]="bk.dropCap.y"
                      [attr.font-size]="bk.dropCap.size" fill="#4A3A28" opacity="0.7">A</text>
                <text class="folio" [attr.x]="bk.folio.x" [attr.y]="bk.folio.y"
                      [attr.font-size]="bk.folio.size" fill="#6B5B45" opacity="0.6">1</text>
              </g>

              <path [attr.d]="bk.gutter.d" fill="none" stroke="url(#bk-gutter)"
                    [attr.stroke-width]="bk.gutter.width" [attr.opacity]="bk.gutter.opacity"/>
              @for (p of bk.curves; track $index) {
                <path [attr.d]="p.d" [attr.fill]="p.fill" [attr.opacity]="p.opacity"/>
              }

              <path [attr.d]="bk.ribbon.d" fill="none" stroke="url(#bk-ribbon)"
                    [attr.stroke-width]="bk.ribbon.width" stroke-linecap="butt"
                    [attr.opacity]="bk.ribbon.opacity"/>

              @for (p of bk.turning; track $index) {
                <path [attr.d]="p.d" [attr.fill]="p.fill" [attr.stroke]="p.stroke"
                      [attr.stroke-width]="p.strokeWidth" [attr.stroke-opacity]="p.strokeOpacity"
                      [attr.opacity]="p.opacity"/>
              }
            </g>
          }
        </g>

        <!-- ── la luz del pliegue ─────────────────────────────────── -->
        @if (shaft(); as sh) {
          <g [attr.opacity]="sh.opacity">
            <g filter="url(#bk-shaftBlur)">
              <path [attr.d]="sh.d" [attr.fill]="sh.fill" opacity="0.5"/>
            </g>
            <ellipse [attr.cx]="sh.bloom.cx" [attr.cy]="sh.bloom.cy"
                     [attr.rx]="sh.bloom.rx" [attr.ry]="sh.bloom.ry"
                     [attr.fill]="sh.bloom.fill" [attr.opacity]="sh.bloom.opacity"/>
          </g>
        }

        @if (dust().length) {
          <g [attr.opacity]="dustFade()">
            @for (m of dust(); track $index) {
              <circle [attr.cx]="m.x" [attr.cy]="m.y" [attr.r]="m.r"
                      fill="#FFDFA6" [attr.opacity]="m.opacity"/>
            }
          </g>
        }

        <!-- ── las letras que se despegan ─────────────────────────── -->
        @for (l of letters(); track $index) {
          <g [attr.transform]="l.transform" [attr.opacity]="l.opacity">
            <text class="letter" [attr.font-size]="l.size" [attr.fill]="l.fill"
                  text-anchor="middle" dominant-baseline="central" opacity="0.98">{{ l.char }}</text>
          </g>
        }

        <!-- ── la frase ───────────────────────────────────────────── -->
        <g [attr.opacity]="f.line" [attr.transform]="'translate(0 ' + (1 - f.line) * 10 + ')'"
           filter="url(#bk-lineGlow)">
          <text class="line" [attr.x]="mid" [attr.y]="textY"
                [attr.font-size]="LINE" text-anchor="middle">{{ tr('Toda historia empieza') }}</text>
          <text class="line" [attr.x]="mid" [attr.y]="textY + 20"
                [attr.font-size]="LINE" text-anchor="middle">{{ tr('con una página en blanco.') }}</text>
          <text class="kicker" [attr.x]="mid" [attr.y]="textY + 44"
                [attr.font-size]="KICKER" text-anchor="middle">{{ tr('La tuya empieza aquí') }}</text>
        </g>
      }
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; height: 100%; line-height: 0; }
    .book-stage { width: 100%; height: 100%; display: block; }

    .letter { font-family: var(--scr-font-brand, Georgia, serif); letter-spacing: .02em; }
    .drop-cap { font-family: var(--scr-font-brand, Georgia, serif); }
    .folio { font-family: var(--scr-font-editorial, Georgia, serif); }

    /* Los cuerpos van en el atributo y no aquí: dentro del SVG no son píxeles
       de pantalla sino unidades del lienzo, y el lienzo se escala. Un 10 en
       CSS sería texto ilegible; un 10 aquí es una de setecientas partes de
       alto de pantalla. */
    .line {
      font-family: var(--scr-font-editorial, Georgia, serif);
      letter-spacing: .03em;
      fill: rgba(244, 235, 220, .92);
    }
    .kicker {
      font-family: var(--scr-font-ui, system-ui, sans-serif);
      letter-spacing: .22em;
      text-transform: uppercase;
      fill: rgba(217, 169, 74, .85);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FirstTimeBookComponent {
  readonly tr = uiText;

  private readonly clock = inject(FrameClock);

  /** Quien pide menos movimiento ve el fotograma de 4,7 s, quieto. */
  readonly still = input(false);

  readonly stage = BOOK_STAGE;
  readonly mid = BOOK_STAGE.W / 2;
  readonly textY = BOOK_STAGE.H * 0.685 + 14;
  /** Los cuerpos de la frase, en unidades del lienzo. */
  readonly LINE = 14;
  readonly KICKER = 10;

  /**
   * La variante cálida, que es la del guion.
   *
   * La violeta existe en el original y sigue portada —`lightShaft` y las letras
   * la aceptan—, pero la primera vez que alguien abre Scriptoria la luz es de
   * vela, no de pantalla.
   */
  private readonly warm = true;

  private readonly T = computed(() => this.still() ? BOOK_FALLBACK_T : this.clock.T());

  readonly frame = computed(() => bookAt(this.T()));
  readonly closed = computed(() => closedBookGeometry(BOOK_BOX, this.T()));
  readonly pages = computed(() => {
    const f = this.frame();
    return openBookGeometry(BOOK_BOX, f.open, f.lift);
  });
  readonly shaft = computed(() => lightShaft(BOOK_BOX, this.frame().glow, this.warm));
  /** Sin movimiento no hay polvo: quieto sería una constelación de puntos. */
  readonly dust = computed(() => this.still() ? [] : dustMotes(BOOK_BOX, this.T(), this.frame().glow));
  readonly dustFade = computed(() => dustOpacity(this.frame().glow));
  readonly letters = computed(() => floatingLetters(BOOK_BOX, this.T(), this.warm));

  readonly breathe = computed(() => {
    const { cx, cy } = BOOK_BOX;
    return `translate(${cx} ${cy}) scale(${this.frame().breathe}) translate(${-cx} ${-cy})`;
  });

  constructor() {
    // El reloj es compartido y el árbitro garantiza que solo suena una pieza a
    // la vez, así que arrancarlo aquí no pisa nada. Va en un efecto y no en el
    // cuerpo del constructor porque las entradas todavía no están puestas: en
    // el constructor `still()` siempre valdría `false`.
    effect(() => {
      if (!this.still()) this.clock.start(BOOK_DURATION);
    });
  }
}
