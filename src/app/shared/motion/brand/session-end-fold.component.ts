import {uiText} from '../../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';

import { FrameClock } from './runtime/frame-clock';
import { MARK_PATH } from './runtime/motion-runtime';
import {
  FOLD_DURATION,
  FOLD_FALLBACK_T,
  FOLD_STAGE,
  PAGE,
  foldAt,
  foldGeometry,
  foxingSpots,
  manuscript,
  paperFibers,
  ribbonGeometry,
} from './runtime/fold';

/**
 * Fin de sesión: «La página se dobla en la esquina».
 *
 * La geometría vive en `runtime/fold`; aquí están los degradados, la fibra del
 * papel —que es un `feTurbulence`, no una textura— y el reloj.
 *
 * Dos cosas del original que **no** se portan, y por qué:
 *
 * - La barra del editor con el título y las palabras: era la maqueta de
 *   Scriptoria dentro de la demo. Aquí Scriptoria está de verdad debajo.
 * - El oscurecimiento final, que en la demo apagaba esa maqueta. Esta capa se
 *   pinta sobre el escritorio real y no puede apagarlo: se puede seguir
 *   escribiendo mientras la hoja se dobla.
 */
@Component({
  selector: 'app-session-end-fold',
  standalone: true,
  template: `
    <svg [attr.viewBox]="'0 0 ' + stage.W + ' ' + stage.H" class="fold-stage"
         preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <clipPath id="fd-clip">
          <rect [attr.x]="page.x" [attr.y]="page.y" [attr.width]="page.w"
                [attr.height]="page.h" [attr.rx]="page.r"/>
        </clipPath>
        @if (fold(); as g) {
          <clipPath id="fd-hole">
            <path [attr.d]="g.hole"/>
          </clipPath>
        }
        <!-- La fibra del papel: ruido fractal recortado dentro de la hoja. Es
             lo que impide que se lea como una tarjeta de color crema. -->
        <filter id="fd-fiber" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="4" seed="7" result="n"/>
          <feColorMatrix in="n" type="matrix"
                         values="0 0 0 0 0.62  0 0 0 0 0.55  0 0 0 0 0.42  0 0 0 0.09 0"/>
          <feComposite in2="SourceGraphic" operator="in"/>
        </filter>
        <filter id="fd-soft" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="5"/>
        </filter>
        <linearGradient id="fd-paper" x1="0" y1="0" x2="0.7" y2="1">
          <stop offset="0%" stop-color="#FFFAF0"/>
          <stop offset="55%" stop-color="#F6EFE1"/>
          <stop offset="100%" stop-color="#EADFC9"/>
        </linearGradient>
        <!-- El papel no es plano: luz por una esquina, sombra por la contraria. -->
        <linearGradient id="fd-vig" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.16"/>
          <stop offset="45%" stop-color="#FFFFFF" stop-opacity="0"/>
          <stop offset="100%" stop-color="#8E7B5C" stop-opacity="0.16"/>
        </linearGradient>
        <linearGradient id="fd-back" x1="1" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="#FFFCF4"/>
          <stop offset="45%" stop-color="#E3D6BC"/>
          <stop offset="100%" stop-color="#C2B092"/>
        </linearGradient>
        <linearGradient id="fd-hole-fill" x1="1" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="#D6C7AC"/>
          <stop offset="100%" stop-color="#9E8E72"/>
        </linearGradient>
        <linearGradient id="fd-ribbon" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#6E2129"/>
          <stop offset="60%" stop-color="#8E2F3A"/>
          <stop offset="100%" stop-color="#B8434F"/>
        </linearGradient>
      </defs>

      @if (frame(); as f) {
        <g [attr.opacity]="f.pageIn" [attr.transform]="f.transform">
          <!-- ── la hoja ──────────────────────────────────────────── -->
          <rect [attr.x]="page.x + 6" [attr.y]="page.y + 10" [attr.width]="page.w"
                [attr.height]="page.h" [attr.rx]="page.r" fill="#000" opacity="0.35"
                filter="url(#fd-soft)"/>
          <rect [attr.x]="page.x" [attr.y]="page.y" [attr.width]="page.w"
                [attr.height]="page.h" [attr.rx]="page.r" fill="url(#fd-paper)"/>
          <rect [attr.x]="page.x" [attr.y]="page.y" [attr.width]="page.w"
                [attr.height]="page.h" [attr.rx]="page.r" fill="#F6EFE1"
                filter="url(#fd-fiber)" opacity="0.35"/>
          <rect [attr.x]="page.x" [attr.y]="page.y" [attr.width]="page.w"
                [attr.height]="page.h" [attr.rx]="page.r" fill="url(#fd-vig)"/>

          @for (spot of foxing; track $index) {
            <ellipse [attr.cx]="spot.cx" [attr.cy]="spot.cy" [attr.rx]="spot.rx"
                     [attr.ry]="spot.ry" fill="#B79A6A" opacity="0.07" filter="url(#fd-soft)"/>
          }

          <rect [attr.x]="page.x" [attr.y]="page.y" [attr.width]="page.w"
                [attr.height]="page.h" [attr.rx]="page.r" fill="none"
                stroke="#B9A98C" stroke-width="0.8" opacity="0.55"/>

          <!-- ── cabecera y folio ─────────────────────────────────── -->
          <text class="chapter" [attr.x]="midPage" [attr.y]="page.y + page.h * 0.075"
                [attr.font-size]="page.h * 0.026" text-anchor="middle"
                fill="#7A6B55" opacity="0.72">{{ tr('CAPÍTULO IV') }}</text>
          <text class="subtitle" [attr.x]="midPage" [attr.y]="page.y + page.h * 0.1"
                [attr.font-size]="page.h * 0.019" text-anchor="middle"
                fill="#7A6B55" opacity="0.5">{{ tr('La puerta del fondo') }}</text>
          <line [attr.x1]="page.x + page.w * 0.42" [attr.y1]="page.y + page.h * 0.115"
                [attr.x2]="page.x + page.w * 0.58" [attr.y2]="page.y + page.h * 0.115"
                stroke="#D9A94A" stroke-width="0.7" opacity="0.45"/>
          <text class="folio" [attr.x]="midPage" [attr.y]="page.y + page.h - page.h * 0.03"
                [attr.font-size]="page.h * 0.02" text-anchor="middle"
                fill="#7A6B55" opacity="0.45">47</text>

          <!-- El margen guiado, en rojo de cuaderno. -->
          <line [attr.x1]="page.x + page.w * 0.115" [attr.y1]="page.y + page.h * 0.145"
                [attr.x2]="page.x + page.w * 0.115" [attr.y2]="page.y + page.h - page.h * 0.06"
                stroke="#C0553F" stroke-width="0.5" opacity="0.16"/>

          <!-- ── el manuscrito ────────────────────────────────────── -->
          @if (text(); as m) {
            <g clip-path="url(#fd-clip)">
              <text class="drop-cap" [attr.x]="m.dropCap.x" [attr.y]="m.dropCap.y"
                    [attr.font-size]="m.dropCap.size" fill="#D9A94A" opacity="0.85">E</text>
              <rect [attr.x]="m.dropCapFrame.x" [attr.y]="m.dropCapFrame.y"
                    [attr.width]="m.dropCapFrame.width" [attr.height]="m.dropCapFrame.height"
                    fill="none" stroke="#D9A94A" stroke-width="0.5" opacity="0.28"/>

              @for (line of m.lines; track $index) {
                <text class="prose" [attr.x]="line.x" [attr.y]="line.y"
                      [attr.font-size]="m.fontSize"
                      [attr.textLength]="line.textLength"
                      [attr.lengthAdjust]="line.textLength ? 'spacingAndGlyphs' : null"
                      fill="#4A3E30" [attr.opacity]="line.opacity">{{ line.text }}</text>
              }

              @if (m.caret; as caret) {
                <rect [attr.x]="caret.x" [attr.y]="caret.y" [attr.width]="caret.width"
                      [attr.height]="caret.height" fill="#4A3E30" [attr.opacity]="caret.opacity"/>
              }
            </g>
          }

          <!-- ── el doblez ────────────────────────────────────────── -->
          @if (fold(); as g) {
            <path [attr.d]="g.contact" fill="#6B5B45" opacity="0.3" filter="url(#fd-soft)"/>

            <path [attr.d]="g.hole" fill="url(#fd-hole-fill)"/>
            <g clip-path="url(#fd-hole)">
              @for (l of g.nextLines; track $index) {
                <line [attr.x1]="l.x1" [attr.y1]="l.y1" [attr.x2]="l.x2" [attr.y2]="l.y2"
                      stroke="#7A6B55" stroke-width="0.7" opacity="0.18"/>
              }
            </g>
            <path [attr.d]="g.hole" fill="none" stroke="#B9A98C" stroke-width="0.6" opacity="0.6"/>

            <path [attr.d]="g.flap" fill="#000" opacity="0.3" filter="url(#fd-soft)"
                  [attr.transform]="g.flapShadow"/>
            <path [attr.d]="g.flap" fill="url(#fd-back)"/>
            <path [attr.d]="g.flap" filter="url(#fd-fiber)" opacity="0.45"/>

            @for (l of g.grain; track $index) {
              <line [attr.x1]="l.x1" [attr.y1]="l.y1" [attr.x2]="l.x2" [attr.y2]="l.y2"
                    stroke="#C2B092" stroke-width="0.45" opacity="0.3"/>
            }
            @for (c of g.creases; track $index) {
              <path [attr.d]="c" fill="none" stroke="#A08D6E" stroke-width="0.5" opacity="0.2"/>
            }

            <!-- El pliegue: sombra debajo y brillo especular encima. Sin el
                 brillo la esquina se dobla pero no se marca. -->
            <line [attr.x1]="g.crease.x1" [attr.y1]="g.crease.y1"
                  [attr.x2]="g.crease.x2" [attr.y2]="g.crease.y2"
                  stroke="#B9A98C" stroke-width="1.4" opacity="0.7"/>
            <line [attr.x1]="g.crease.x1" [attr.y1]="g.crease.y1"
                  [attr.x2]="g.crease.x2" [attr.y2]="g.crease.y2"
                  stroke="#FFFDF6" stroke-width="0.7" opacity="0.55"/>
            @for (c of g.corners; track $index) {
              <circle [attr.cx]="c.cx" [attr.cy]="c.cy" r="0.9" fill="#B9A98C" opacity="0.6"/>
            }

            @if (ribbon(); as r) {
              <g [attr.opacity]="f.ribbon">
                <path [attr.d]="r.band" stroke="url(#fd-ribbon)" stroke-width="9" stroke-linecap="butt"/>
                <path [attr.d]="r.tail" fill="#6E2129" opacity="0.9"/>
                <circle [attr.cx]="r.stud.cx" [attr.cy]="r.stud.cy" r="2.6" fill="#D9A94A" opacity="0.9"/>
              </g>
            }
          }

          @for (m of fibers(); track $index) {
            <circle [attr.cx]="m.x" [attr.cy]="m.y" [attr.r]="m.r"
                    fill="#D6C7AC" [attr.opacity]="m.opacity"/>
          }
        </g>

        <!-- ── guardado ─────────────────────────────────────────────── -->
        <g [attr.opacity]="f.label" [attr.transform]="'translate(0 ' + (1 - f.label) * 8 + ')'">
          <rect [attr.x]="chip.x" [attr.y]="chip.y" [attr.width]="chip.w" [attr.height]="chip.h"
                [attr.rx]="chip.h / 2" fill="rgba(20,16,24,.6)"
                stroke="rgba(217,169,74,.28)" stroke-width="1"/>
          <g [attr.transform]="'translate(' + (chip.x + 24) + ' ' + (chip.y + chip.h / 2) + ') scale(.11)'">
            <path [attr.d]="mark" fill="#D9A94A"/>
          </g>
          <text class="chip-text" [attr.x]="chip.x + 38" [attr.y]="chip.y + chip.h / 2 + 4"
                [attr.font-size]="13" fill="rgba(246,239,225,.9)">{{ tr('Guardado y marcado') }}</text>
          <text class="kicker" [attr.x]="mid" [attr.y]="chip.y + chip.h + 19"
                [attr.font-size]="10" text-anchor="middle"
                fill="rgba(217,169,74,.7)">{{ tr('Retomas aquí mañana') }}</text>
        </g>
      }
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; height: 100%; line-height: 0; }
    .fold-stage { width: 100%; height: 100%; display: block; }

    /* Los cuerpos van en atributos: dentro del SVG son unidades del lienzo,
       no píxeles de pantalla, y el lienzo se escala con la ventana. */
    .chapter { font-family: var(--scr-font-brand, Georgia, serif); letter-spacing: .28em; }
    .subtitle { font-family: var(--scr-font-editorial, Georgia, serif); font-style: italic; letter-spacing: .06em; }
    .folio, .prose { font-family: var(--scr-font-editorial, Georgia, serif); }
    .drop-cap { font-family: var(--scr-font-brand, Georgia, serif); }
    .chip-text { font-family: var(--scr-font-editorial, Georgia, serif); }
    .kicker {
      font-family: var(--scr-font-ui, system-ui, sans-serif);
      letter-spacing: .22em;
      text-transform: uppercase;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionEndFoldComponent {
  readonly tr = uiText;

  private readonly clock = inject(FrameClock);

  /** Quien pide menos movimiento ve el fotograma de 2,5 s, quieto. */
  readonly still = input(false);

  readonly stage = FOLD_STAGE;
  readonly page = PAGE;
  readonly mark = MARK_PATH;
  readonly mid = FOLD_STAGE.W / 2;
  readonly midPage = PAGE.x + PAGE.w * 0.5;
  readonly foxing = foxingSpots(PAGE);

  /** La etiqueta de guardado, justo debajo de la hoja. */
  readonly chip = {
    x: (FOLD_STAGE.W - 176) / 2,
    y: PAGE.y + PAGE.h + 26,
    w: 176,
    h: 34,
  };

  private readonly T = computed(() => this.still() ? FOLD_FALLBACK_T : this.clock.T());

  readonly frame = computed(() => foldAt(this.T()));
  readonly text = computed(() => manuscript(PAGE, this.T(), this.frame().caret));
  readonly fold = computed(() => foldGeometry(PAGE, this.frame().fold));
  readonly ribbon = computed(() => {
    const g = this.fold();
    return g ? ribbonGeometry(PAGE, g) : null;
  });
  /** El polvo solo tiene sentido en movimiento. */
  readonly fibers = computed(() => this.still() ? [] : paperFibers(PAGE, this.T()));

  constructor() {
    // En un efecto y no en el constructor: las entradas todavía no están
    // puestas y `still()` valdría siempre `false`.
    effect(() => {
      if (!this.still()) this.clock.start(FOLD_DURATION);
    });
  }
}
