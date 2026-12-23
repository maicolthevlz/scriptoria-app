import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';

import { C, M, clamp01, lerp } from './runtime/motion-runtime';
import { FrameClock } from './runtime/frame-clock';
import { flameAt, flameLayers, FLAME_COLORS } from './runtime/flame';
import { candleGeometry, candleHeight, haloOpacity, haloRings, smokeThreads, sparksAt } from './runtime/candle';

export type CandleState = 'reposo' | 'crecer' | 'apagarse';

/**
 * La vela de la racha, portada del original.
 *
 * **No es un overlay**: vive dentro de una tarjeta, tiene sus clics normales y
 * no lleva botón Omitir. No interrumpe nada, así que no hay nada que omitir.
 *
 * Y no son `@keyframes`. La pieza original se evalúa por fotograma en función
 * del tiempo, y esa diferencia no es un detalle: la llama sale de seis
 * osciladores a frecuencias no armónicas y **nunca repite el mismo perfil**.
 * Un keyframe, por definición, cicla. Escribí una versión CSS antes de
 * entenderlo y parpadeaba en bucle como un GIF.
 *
 * Los tramos y sus tiempos son los del guion: reposo 0,5 · chispa 0,7 ·
 * crecer 1,0 · asentar 1,3.
 */
@Component({
  selector: 'app-streak-candle',
  standalone: true,
  template: `
    <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="candle" aria-hidden="true">
      <defs>
        <linearGradient [attr.id]="id + '-wax'" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" [attr.stop-color]="wax2"/>
          <stop offset="42%" [attr.stop-color]="wax"/>
          <stop offset="100%" [attr.stop-color]="wax2"/>
        </linearGradient>
        <linearGradient [attr.id]="id + '-flame'" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="#FF7A18"/>
          <stop offset="55%" [attr.stop-color]="flame"/>
          <stop offset="100%" [attr.stop-color]="flameCore"/>
        </linearGradient>
        <radialGradient [attr.id]="id + '-glow'">
          <stop offset="0%" [attr.stop-color]="flame" stop-opacity=".38"/>
          <stop offset="100%" [attr.stop-color]="flame" stop-opacity="0"/>
        </radialGradient>
        <filter [attr.id]="id + '-blur'" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="3.2"/>
        </filter>
      </defs>

      @if (frame(); as f) {
        <!-- Cera derramada en la base -->
        <ellipse [attr.cx]="f.candle.spillOuter.cx" [attr.cy]="f.candle.spillOuter.cy"
                 [attr.rx]="f.candle.spillOuter.rx" [attr.ry]="f.candle.spillOuter.ry"
                 [attr.fill]="wax2" opacity=".9"/>
        <ellipse [attr.cx]="f.candle.spillInner.cx" [attr.cy]="f.candle.spillInner.cy"
                 [attr.rx]="f.candle.spillInner.rx" [attr.ry]="f.candle.spillInner.ry"
                 [attr.fill]="wax" opacity=".7"/>

        <path [attr.d]="f.candle.body" [attr.fill]="'url(#' + id + '-wax)'"/>

        @for (drip of f.candle.drips; track $index) {
          <path [attr.d]="drip.d" fill="none" [attr.stroke]="wax"
                [attr.stroke-width]="drip.width" stroke-linecap="round"
                [attr.opacity]="drip.opacity"/>
        }

        <rect [attr.x]="f.candle.shine.x" [attr.y]="f.candle.shine.y"
              [attr.width]="f.candle.shine.width" [attr.height]="f.candle.shine.height"
              [attr.rx]="f.candle.shine.rx" fill="#FFF" opacity=".14"/>

        <path [attr.d]="f.candle.wick.d" fill="none" [attr.stroke]="wick"
              [attr.stroke-width]="f.candle.wick.width" stroke-linecap="round"
              [attr.opacity]="f.candle.wick.opacity"/>

        <ellipse [attr.cx]="f.candle.meltPool.cx" [attr.cy]="f.candle.meltPool.cy"
                 [attr.rx]="f.candle.meltPool.rx" [attr.ry]="f.candle.meltPool.ry"
                 [attr.fill]="warm" [attr.opacity]="f.candle.meltPool.opacity"/>

        @if (f.halo.length) {
          <g [attr.opacity]="f.haloOpacity">
            @for (ring of f.halo; track $index) {
              <circle [attr.cx]="ring.cx" [attr.cy]="ring.cy" [attr.r]="ring.r"
                      fill="none" [attr.stroke]="ring.color"
                      [attr.stroke-width]="ring.width" [attr.opacity]="ring.opacity"/>
            }
          </g>
        }

        @if (f.flame; as fl) {
          <g [attr.transform]="'translate(' + CX + ' ' + f.candle.topY + ')'" [attr.opacity]="fl.frame.opacity">
            <ellipse [attr.cy]="-fl.frame.h * 0.35" [attr.rx]="fl.frame.h * 2.1" [attr.ry]="fl.frame.h * 2.1"
                     [attr.fill]="'url(#' + id + '-glow)'" [attr.opacity]="0.4 + fl.frame.n1 * 0.05"/>
            <g [attr.filter]="'url(#' + id + '-blur)'">
              <path [attr.d]="fl.halo" [attr.fill]="colors.halo" opacity=".42"/>
            </g>
            <path [attr.d]="fl.body" [attr.fill]="'url(#' + id + '-flame)'"/>
            <path [attr.d]="fl.tongue" [attr.fill]="colors.core" opacity=".9"/>
            <path [attr.d]="fl.core" [attr.fill]="colors.tip" opacity=".55"/>
            <ellipse [attr.cy]="-fl.frame.h * 0.12" [attr.rx]="fl.frame.w * 0.42" [attr.ry]="fl.frame.h * 0.15"
                     [attr.fill]="colors.combustion" opacity=".38"/>
            <ellipse [attr.cy]="-fl.frame.h * 0.05" [attr.rx]="fl.frame.w * 0.22" [attr.ry]="fl.frame.h * 0.07"
                     [attr.fill]="colors.combustionInner" opacity=".4"/>
            <g opacity=".16" [attr.filter]="'url(#' + id + '-blur)'">
              <path [attr.d]="fl.heat" fill="none" [attr.stroke]="colors.heat"
                    [attr.stroke-width]="fl.frame.w * 0.5" stroke-linecap="round"/>
            </g>
          </g>
        }

        @for (thread of f.smoke; track $index) {
          <path [attr.d]="thread.d" fill="none" [attr.stroke]="smoke"
                [attr.stroke-width]="thread.width" stroke-linecap="round"
                [attr.opacity]="thread.opacity" [attr.filter]="'url(#' + id + '-blur)'"/>
        }

        @for (spark of f.sparks; track $index) {
          <g [attr.opacity]="spark.opacity">
            <circle [attr.cx]="spark.x" [attr.cy]="spark.y" [attr.r]="spark.r * 3.4"
                    [attr.fill]="flame" opacity=".25"/>
            <circle [attr.cx]="spark.x" [attr.cy]="spark.y" [attr.r]="spark.r"
                    [attr.fill]="spark.color"/>
          </g>
        }
      }
    </svg>
  `,
  styles: [`
    :host { display: inline-block; line-height: 0; }
    .candle { width: 100%; height: auto; overflow: visible; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StreakCandleComponent {
  private readonly clock = inject(FrameClock);

  readonly days = input(1);
  readonly state = input<CandleState>('reposo');

  /** El lienzo, en las proporciones del original. */
  readonly W = 120;
  readonly H = 210;
  readonly CX = 60;
  private readonly BASE_Y = 180;
  private readonly WIDTH = 26;

  /** Único por instancia: dos velas en la misma página no comparten defs. */
  readonly id = `sc${Math.floor(Math.random() * 1e9).toString(36)}`;

  readonly wax = C.wax;
  readonly wax2 = C.wax2;
  readonly wick = C.wick;
  readonly warm = C.warm;
  readonly flame = C.flame;
  readonly flameCore = C.flameCore;
  readonly smoke = C.smoke;
  readonly colors = FLAME_COLORS;

  constructor() {
    // Reposo se mueve siempre —una llama quieta no es una llama—; los otros dos
    // son un tramo con final. La duración cubre el guion entero: 3,5 s.
    effect(() => {
      const state = this.state();
      this.clock.start(state === 'reposo' ? 3600 : 3.5);
    });
  }

  readonly frame = computed(() => {
    const T = this.clock.T();
    const state = this.state();
    const broken = state === 'apagarse';
    const growing = state === 'crecer';
    const days = Math.max(1, Math.min(30, Math.floor(this.days()) || 1));

    // Los tramos, con los tiempos del original.
    const lit = broken
      ? 1 - M.io({ from: 0, to: 1, start: 0.9, end: 1.9 })(T)
      : M.out({ from: 0.72, to: 1, start: 0.5, end: 1.1 })(T);

    const smokeK = broken
      ? clamp01(M.out({ from: 0, to: 1, start: 1.6, end: 2.2 })(T))
        * (1 - M.out({ from: 0, to: 1, start: 3.0, end: 3.5 })(T))
      : 0;

    const grow = growing ? M.io({ from: 0, to: 1, start: 0.95, end: 2.0 })(T) : (broken ? 0 : 1);
    const shrink = broken ? M.io({ from: 0, to: 1, start: 1.2, end: 2.4 })(T) : 0;

    const baseH = candleHeight(days);
    const h = lerp(baseH - (growing ? 3.1 : 0), baseH, grow) * (1 - shrink * 0.12);

    // El halo del «+1»: sube y baja en menos de un segundo.
    const halo = growing
      ? Math.max(0,
        M.out({ from: 0, to: 1, start: 1.18, end: 1.3 })(T)
        - M.out({ from: 0, to: 1, start: 1.3, end: 1.95 })(T))
      : 0;

    const candle = candleGeometry(this.CX, this.BASE_Y, h, this.WIDTH, lit, broken ? 1 : 0);
    const flameFrame = flameAt(T, lit);

    return {
      candle,
      flame: flameFrame ? flameLayers(flameFrame) : null,
      halo: haloRings(this.CX, candle.topY - 18, halo),
      haloOpacity: haloOpacity(halo),
      smoke: smokeThreads(this.CX, candle.topY, smokeK, T),
      sparks: growing ? sparksAt(this.CX, candle.topY - 12, 1, T, 1.2) : [],
    };
  });
}
