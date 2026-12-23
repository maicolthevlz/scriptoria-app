import {uiText} from '../../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';

import { FrameClock } from './runtime/frame-clock';
import {
  INTRO_DURATION,
  INTRO_FALLBACK_T,
  INTRO_STAGE,
  flashAt,
  introAt,
  mascotAt,
  motes,
  nebula,
  nebulaOpacity,
  quillGeometry,
  sparkles,
  starField,
  starPath,
  trail,
} from './runtime/intro';

/**
 * Bienvenida: «La chispa que se vuelve pluma».
 *
 * La geometría vive en `runtime/intro`; aquí están los degradados, los dos
 * filtros —el resplandor y el difuminado— y el reloj.
 *
 * La estela se pinta tres veces sobre los mismos tramos: violeta ancho y
 * difuminado, lavanda medio, blanco fino. Es lo que da un núcleo caliente
 * dentro del resplandor en vez de una raya de color.
 *
 * Con `prefers-reduced-motion` se enseña el fotograma de 5,3 s **sin fondo**:
 * ni estrellas, ni nebulosa, ni polvo. Un campo de estrellas quieto no es una
 * imagen de un cielo, es ruido; el original apaga las tres capas en su
 * fallback y aquí también.
 */
@Component({
  selector: 'app-welcome-intro',
  standalone: true,
  template: `
    <svg [attr.viewBox]="'0 0 ' + stage.W + ' ' + stage.H" class="intro-stage"
         preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <!-- El resplandor: el propio dibujo difuminado por debajo de sí mismo.
             Es lo que hace que la estela y el gato emitan luz en vez de estar
             pintados de un color claro. -->
        <filter id="in-bloom" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="7" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <filter id="in-soft" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="14"/>
        </filter>
        <filter id="in-lineGlow" x="-40%" y="-80%" width="180%" height="260%">
          <feDropShadow dx="0" dy="0" stdDeviation="12" flood-color="#B89AFF" flood-opacity="0.55"/>
        </filter>
        <radialGradient id="in-halo">
          <stop offset="0%" stop-color="#B89AFF" stop-opacity="0.9"/>
          <stop offset="42%" stop-color="#6D2EFF" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#6D2EFF" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="in-eye">
          <stop offset="0%" stop-color="#D4AF37" stop-opacity="0.85"/>
          <stop offset="100%" stop-color="#D4AF37" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="in-iris">
          <stop offset="0%" stop-color="#FFE9A8"/>
          <stop offset="60%" stop-color="#D4AF37"/>
          <stop offset="100%" stop-color="#8a6a12"/>
        </radialGradient>
        <radialGradient id="in-flash">
          <stop offset="0%" stop-color="#fff" stop-opacity="0.98"/>
          <stop offset="32%" stop-color="#B89AFF" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#6D2EFF" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="in-neb-v">
          <stop offset="0%" stop-color="#6D2EFF" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#6D2EFF" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="in-neb-c">
          <stop offset="0%" stop-color="#8FD8FF" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#8FD8FF" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="in-neb-r">
          <stop offset="0%" stop-color="#FFB9E6" stop-opacity="0.12"/>
          <stop offset="100%" stop-color="#FFB9E6" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="in-flare" x1="0" y1="0.5" x2="1" y2="0.5">
          <stop offset="0%" stop-color="#B89AFF" stop-opacity="0"/>
          <stop offset="50%" stop-color="#E9DFFF" stop-opacity="0.9"/>
          <stop offset="100%" stop-color="#B89AFF" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="in-vane" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stop-color="#6D2EFF" stop-opacity="0.1"/>
          <stop offset="100%" stop-color="#B89AFF" stop-opacity="0.75"/>
        </linearGradient>
        <linearGradient id="in-body" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stop-color="#3B2B63" stop-opacity="0.95"/>
          <stop offset="60%" stop-color="#241A3C" stop-opacity="0.85"/>
          <stop offset="100%" stop-color="#120C22" stop-opacity="0.7"/>
        </linearGradient>
      </defs>

      @if (frame(); as f) {
        <!-- ── el cielo ─────────────────────────────────────────────── -->
        @if (!still()) {
          <g [attr.opacity]="nebulaFade()" filter="url(#in-soft)">
            @for (cloud of clouds(); track $index) {
              <ellipse [attr.cx]="cloud.cx" [attr.cy]="cloud.cy"
                       [attr.rx]="cloud.rx" [attr.ry]="cloud.ry"
                       [attr.fill]="cloud.fill" [attr.opacity]="cloud.opacity"/>
            }
          </g>

          <g [attr.opacity]="f.cosmicFade">
            @for (s of stars(); track $index) {
              <circle [attr.cx]="s.cx" [attr.cy]="s.cy" [attr.r]="s.r"
                      fill="#F5F5F7" [attr.opacity]="s.opacity"/>
            }
          </g>

          @for (m of dust(); track $index) {
            <g [attr.opacity]="m.opacity">
              <circle [attr.cx]="m.cx" [attr.cy]="m.cy" [attr.r]="m.r * 4"
                      fill="url(#in-halo)" opacity="0.35"/>
              <circle [attr.cx]="m.cx" [attr.cy]="m.cy" [attr.r]="m.r" fill="#E9DFFF"/>
            </g>
          }
        }

        <!-- ── la estela ────────────────────────────────────────────── -->
        @if (tail().length) {
          <g [attr.opacity]="f.trailFade">
            <g filter="url(#in-bloom)">
              @for (s of tail(); track $index) {
                <line [attr.x1]="s.x1" [attr.y1]="s.y1" [attr.x2]="s.x2" [attr.y2]="s.y2"
                      stroke="#6D2EFF" [attr.stroke-width]="2 + s.taper * 20"
                      stroke-linecap="round" [attr.opacity]="0.1 + s.taper * 0.16"/>
              }
            </g>
            @for (s of tail(); track $index) {
              <line [attr.x1]="s.x1" [attr.y1]="s.y1" [attr.x2]="s.x2" [attr.y2]="s.y2"
                    stroke="#B89AFF" [attr.stroke-width]="0.8 + s.taper * 7"
                    stroke-linecap="round" [attr.opacity]="0.12 + s.taper * 0.4"/>
            }
            @for (s of tail(); track $index) {
              <line [attr.x1]="s.x1" [attr.y1]="s.y1" [attr.x2]="s.x2" [attr.y2]="s.y2"
                    stroke="#F5F5F7" [attr.stroke-width]="0.4 + s.taper * 2.2"
                    stroke-linecap="round" [attr.opacity]="0.2 + s.taper * 0.75"/>
            }
          </g>
        }

        @for (sp of sparks(); track $index) {
          <path [attr.d]="sp.d" [attr.transform]="sp.transform"
                [attr.fill]="sp.fill" [attr.opacity]="sp.opacity"/>
        }

        <!-- ── el gato ──────────────────────────────────────────────── -->
        @if (cat(); as c) {
          <g [attr.opacity]="c.opacity" [attr.transform]="c.transform">
            <g filter="url(#in-soft)">
              <path [attr.d]="c.silhouette" fill="url(#in-body)" [attr.opacity]="0.55 * c.lit"/>
            </g>
            <path [attr.d]="c.silhouette" fill="url(#in-body)" [attr.opacity]="0.34 * c.lit"/>
            <path [attr.d]="c.silhouette" fill="none" stroke="#B89AFF" stroke-width="0.9"
                  [attr.opacity]="0.22 * c.lit"/>
            @for (w of c.whiskers; track $index) {
              <path [attr.d]="w" fill="none" stroke="#E9DFFF" stroke-width="0.7"
                    [attr.opacity]="0.3 * c.lit"/>
            }

            <g filter="url(#in-bloom)">
              @for (e of c.edges; track $index) {
                <line [attr.x1]="e.x1" [attr.y1]="e.y1" [attr.x2]="e.x2" [attr.y2]="e.y2"
                      stroke="#B89AFF" [attr.stroke-width]="1 + c.pulse * 1.4"
                      stroke-linecap="round" [attr.opacity]="(0.4 + c.pulse * 0.5) * c.lit"/>
              }
              <path [attr.d]="c.tail" fill="none" stroke="#B89AFF"
                    [attr.stroke-width]="1.2 + c.pulse" stroke-linecap="round"
                    [attr.opacity]="(0.42 + c.pulse * 0.45) * c.lit"
                    pathLength="1" stroke-dasharray="1 1"
                    [attr.stroke-dashoffset]="c.tailDashOffset"/>
            </g>

            @for (n of c.nodes; track $index) {
              <!-- Los dos destellos van sobre el nodo. En el original el
                   primero se dibuja sin transformar y acaba amontonado en la
                   esquina del lienzo; el segundo, idéntico salvo el color, sí
                   lleva su traslación. -->
              <g [attr.opacity]="n.k">
                <circle [attr.cx]="n.cx" [attr.cy]="n.cy" [attr.r]="n.r * 5"
                        fill="url(#in-halo)" [attr.opacity]="n.halo"/>
                <g [attr.transform]="'translate(' + n.cx + ' ' + n.cy + ')'">
                  <path [attr.d]="n.star" fill="#E9DFFF" [attr.opacity]="0.5 * n.twinkle"/>
                  <path [attr.d]="n.star" fill="#F5F5F7" [attr.opacity]="0.55 * n.twinkle"/>
                </g>
                <circle [attr.cx]="n.cx" [attr.cy]="n.cy" [attr.r]="n.r" fill="#F5F5F7"/>
              </g>
            }

            @for (eye of c.eyes; track $index) {
              <g [attr.opacity]="eye.opacity">
                <circle [attr.cx]="eye.cx" [attr.cy]="eye.cy" [attr.r]="eye.haloR"
                        fill="url(#in-eye)" [attr.opacity]="eye.halo"/>
                <g [attr.transform]="'translate(' + eye.cx + ' ' + eye.cy + ') scale(1 ' + eye.blink + ')'">
                  <ellipse rx="4.2" ry="5.6" fill="url(#in-iris)"/>
                  <ellipse rx="1.3" ry="4.4" fill="#2a1a00" opacity="0.75"/>
                  <circle cx="-1.4" cy="-1.8" r="1.1" fill="#fff" opacity="0.9"/>
                </g>
              </g>
            }
          </g>
        }

        <!-- ── el cometa ────────────────────────────────────────────── -->
        @if (comet(); as c) {
          <g [attr.transform]="'translate(' + c.x + ' ' + c.y + ')'" [attr.opacity]="c.opacity">
            <!-- El destello alargado se orienta con la tangente de la curva:
                 el cometa mira hacia donde va. -->
            <g [attr.transform]="'rotate(' + c.angle + ')'">
              <ellipse [attr.rx]="70 * c.scale" [attr.ry]="7 * c.scale"
                       fill="url(#in-flare)" opacity="0.5"/>
            </g>
            <circle [attr.r]="40 * c.scale" fill="url(#in-halo)" opacity="0.6"/>
            <g filter="url(#in-bloom)">
              <path [attr.d]="c.glow" fill="#B89AFF" opacity="0.4"
                    [attr.transform]="'rotate(' + c.rot * 0.4 + ')'"/>
            </g>
            <path [attr.d]="c.mid" fill="#E9DFFF" opacity="0.65"
                  [attr.transform]="'rotate(' + c.rot + ')'"/>
            <path [attr.d]="c.core" fill="#F5F5F7"
                  [attr.transform]="'rotate(' + c.rot + ')'"/>
            <circle [attr.r]="3 * c.scale" fill="#fff"/>
          </g>
        }

        <!-- ── la pluma ─────────────────────────────────────────────── -->
        @if (f.quill; as q) {
          @if (quill(); as g) {
            <g [attr.transform]="'translate(' + q.x + ' ' + q.y + ') rotate(' + q.rot + ') scale(' + q.scale + ')'"
               [attr.opacity]="q.opacity">
              <g filter="url(#in-bloom)">
                <circle cx="14" cy="-36" r="52" fill="url(#in-halo)" opacity="0.45"/>
              </g>
              <path [attr.d]="g.vane" fill="url(#in-vane)" [attr.opacity]="g.vaneOpacity"/>
              @for (b of g.barbs; track $index) {
                <path [attr.d]="b.d" fill="none" [attr.stroke]="b.stroke"
                      stroke-width="0.85" stroke-linecap="round" [attr.opacity]="b.opacity"/>
              }
              <!-- El raquis se escribe: pathLength=1 normaliza la curva y el
                   desfase del trazo es lo que queda por escribir. -->
              <path [attr.d]="g.shaft" fill="none" stroke="#B89AFF" stroke-width="4.4"
                    opacity="0.3" pathLength="1" stroke-dasharray="1 1"
                    [attr.stroke-dashoffset]="g.dashOffset"/>
              <path [attr.d]="g.shaft" fill="none" stroke="#F5F5F7" stroke-width="2.1"
                    stroke-linecap="round" opacity="0.95" pathLength="1" stroke-dasharray="1 1"
                    [attr.stroke-dashoffset]="g.dashOffset"/>
              <path d="M 0 0 L 3 -8" stroke="#D4AF37" stroke-width="2.6" stroke-linecap="round"
                    [attr.opacity]="0.9 * g.nibOpacity"/>
              <circle cx="0" cy="0" r="2.6" fill="#D4AF37" [attr.opacity]="0.95 * g.nibOpacity"/>
              <circle cx="0" cy="0" r="9" fill="url(#in-eye)" [attr.opacity]="0.7 * g.nibOpacity"/>
            </g>
          }
        }

        <!-- ── el destello de la entrega ────────────────────────────── -->
        @if (flash(); as fl) {
          <g [attr.opacity]="fl.opacity">
            <circle [attr.cx]="fl.cx" [attr.cy]="fl.cy" [attr.r]="fl.r * 0.5" fill="url(#in-flash)"/>
            <circle [attr.cx]="fl.cx" [attr.cy]="fl.cy" [attr.r]="fl.r" fill="none"
                    stroke="#E9DFFF" [attr.stroke-width]="2.4 * fl.opacity" opacity="0.6"/>
            <circle [attr.cx]="fl.cx" [attr.cy]="fl.cy" [attr.r]="fl.r * 0.66" fill="none"
                    stroke="#8FD8FF" [attr.stroke-width]="1.2 * fl.opacity" opacity="0.4"/>
            <g [attr.opacity]="fl.opacity * 0.7">
              @for (ray of fl.rays; track $index) {
                <line [attr.x1]="ray.x1" [attr.y1]="ray.y1" [attr.x2]="ray.x2" [attr.y2]="ray.y2"
                      stroke="#F5F5F7" stroke-width="1.4" stroke-linecap="round" opacity="0.5"/>
              }
            </g>
          </g>
        }

        <!-- ── la frase ─────────────────────────────────────────────── -->
        <g [attr.opacity]="f.line">
          <g [attr.transform]="'translate(0 ' + (1 - f.line) * 10 + ')'" filter="url(#in-lineGlow)">
            <text class="headline" [attr.x]="mid" [attr.y]="textY" [attr.font-size]="HEAD"
                  text-anchor="middle">{{ tr('TU HISTORIA EMPIEZA') }}</text>
          </g>
          <text class="kicker" [attr.x]="mid" [attr.y]="textY + 23" [attr.font-size]="KICKER"
                text-anchor="middle">{{ tr('Tus ideas. Tu mundo. Tu historia.') }}</text>
        </g>
      }
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; height: 100%; line-height: 0; }
    .intro-stage { width: 100%; height: 100%; display: block; }

    /* Los cuerpos van en atributos: dentro del SVG son unidades del lienzo,
       no píxeles de pantalla. */
    .headline {
      font-family: var(--scr-font-brand, Georgia, serif);
      letter-spacing: .2em;
      fill: #F5F5F7;
    }
    .kicker {
      font-family: var(--scr-font-editorial, Georgia, serif);
      letter-spacing: .06em;
      fill: rgba(212, 175, 55, .85);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WelcomeIntroComponent {
  readonly tr = uiText;

  private readonly clock = inject(FrameClock);

  /** Quien pide menos movimiento ve el fotograma de 5,3 s, y sin cielo. */
  readonly still = input(false);

  readonly stage = INTRO_STAGE;
  readonly mid = INTRO_STAGE.W / 2;
  readonly textY = INTRO_STAGE.H * 0.78 + 19;
  readonly HEAD = 19;
  readonly KICKER = 13;

  private readonly T = computed(() => this.still() ? INTRO_FALLBACK_T : this.clock.T());

  readonly frame = computed(() => introAt(this.T()));
  readonly clouds = computed(() => nebula(this.T()));
  readonly nebulaFade = computed(() => nebulaOpacity(this.frame().cosmicFade));
  readonly stars = computed(() => starField(this.T()));
  readonly dust = computed(() => motes(this.T()));
  readonly tail = computed(() => {
    const f = this.frame();
    return trail(f.p, f.trailFade);
  });
  readonly sparks = computed(() => sparkles(this.frame().p));
  readonly cat = computed(() => mascotAt(this.T()));
  readonly flash = computed(() => flashAt(this.T()));

  /** Las tres estrellas del cometa, cada una con su cintura. */
  readonly comet = computed(() => {
    const c = this.frame().comet;
    if (!c) return null;
    return {
      ...c,
      glow: starPath(26 * c.scale, 0.09),
      mid: starPath(15 * c.scale),
      core: starPath(8.5 * c.scale),
    };
  });

  readonly quill = computed(() => {
    const q = this.frame().quill;
    return q ? quillGeometry(q.drawn) : null;
  });

  constructor() {
    // En un efecto y no en el constructor: las entradas todavía no están
    // puestas y `still()` valdría siempre `false`.
    effect(() => {
      if (!this.still()) this.clock.start(INTRO_DURATION);
    });
  }
}
