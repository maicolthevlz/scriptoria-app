import {uiText} from '../../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { GamificationActivityService } from '../../../domains/gamification/gamification-activity.service';
import { LevelRewardSummaryComponent } from './level-reward-summary.component';

import { BrandOrchestratorService } from './brand-orchestrator.service';
import { FirstTimeBookComponent } from './first-time-book.component';
import { SessionEndFoldComponent } from './session-end-fold.component';
import { WelcomeIntroComponent } from './welcome-intro.component';
import { BrandCelebrationComponent } from './brand-celebration.component';
import { sealCaption, sealForLevel } from './level-seal';
import { FrameClock } from './runtime/frame-clock';
import { SEAL_DURATION, SEAL_STAGE, dropAt, sealAt } from './runtime/seal';
import { EmblemFigure, emblemStrokes } from './runtime/emblem';

/**
 * El contenedor de las animaciones de marca.
 *
 * Vive en la raíz, encima de todo, y **no toca**: `pointer-events: none` en el
 * overlay entero salvo el botón Omitir. Se puede seguir escribiendo, tocando y
 * desplazando debajo mientras la animación pasa; no es un diálogo, es una capa.
 *
 * Para un lector de pantalla el overlay **no existe** (`aria-hidden`): es
 * decoración de marca, y anunciar «un libro se abre» interrumpiría la lectura
 * de lo que el escritor sí quería oír. Lo único enfocable es Omitir, que sí
 * tiene nombre accesible porque hace algo.
 *
 * Con `prefers-reduced-motion` no se anima nada: se enseña **un fotograma
 * quieto** durante el mismo tiempo y se retira. No es el último de la pieza
 * sino el que eligió el original —4,7 s en el libro, 5,3 en la bienvenida, 2,5
 * en el cierre—, porque al final varias ya se han ido y no quedaría nada que
 * mirar. Quien pide menos movimiento no está pidiendo menos información.
 */
@Component({
  selector: 'app-brand-overlay',
  standalone: true,
  imports: [LevelRewardSummaryComponent, FirstTimeBookComponent, SessionEndFoldComponent, WelcomeIntroComponent, BrandCelebrationComponent],
  template: `
    @if (orchestrator.overlayVisible()) {
      <div class="brand-overlay" [attr.data-piece]="piece()" [class.still]="reducedMotion()" aria-hidden="true">
        @switch (piece()) {
          @case ('FIRST_TIME') {
            <!-- El libro portado: entra cerrado, se abre mientras la luz sale
                 del pliegue, cinco hojas pasan solas y las letras se despegan
                 del papel para formar la palabra. -->
            <app-first-time-book [still]="reducedMotion()"/>
          }

          @case ('WELCOME_INTRO') {
            <!-- Portada: la chispa entra arriba a la derecha, cruza dejando
                 estela y chispas, se convierte en pluma en pleno vuelo y el
                 gato-constelación se enciende para recibirla. -->
            <app-welcome-intro [still]="reducedMotion()"/>
          }

          @case ('SESSION_END') {
            <!-- La página portada: se escribe, el cursor se apaga, la esquina
                 se dobla sobre sí misma con su dorso y sus arrugas, y la cinta
                 cae para marcar el sitio. -->
            <app-session-end-fold [still]="reducedMotion()"/>
          }

          @case ('LEVEL_UP') {
            <!-- El sello portado: la gota cae, el cuño baja y golpea —y el
                 golpe sacude el lienzo—, se levanta dejando el relieve y un
                 brillo recorre la cera al enfriarse. -->
            <svg [attr.viewBox]="'0 0 ' + stage.W + ' ' + stage.H" class="stage level-up">
              @if (sealFrame(); as f) {
                <g [attr.transform]="'translate(' + f.shakeX + ' ' + f.shakeY + ')'">
                  <path [attr.d]="f.pool" [attr.fill]="seal().wax"/>
                  <!-- La cera recién caída sigue caliente. -->
                  <path [attr.d]="f.pool" fill="#FF8A2A" [attr.opacity]="f.hot * 0.35"/>

                  @if (drop(); as d) {
                    <ellipse [attr.cx]="stage.cx" [attr.cy]="d.cy" rx="8" [attr.ry]="d.ry"
                             [attr.fill]="seal().wax" [attr.opacity]="d.opacity"/>
                  }

                  <g [attr.transform]="'translate(' + stage.cx + ' ' + stage.cy + ')'"
                     [attr.opacity]="f.relief">
                    @for (stroke of emblem(); track $index) {
                      @switch (stroke.kind) {
                        @case ('circle') {
                          <circle [attr.cx]="stroke.cx" [attr.cy]="stroke.cy" [attr.r]="stroke.r"
                                  [attr.fill]="stroke.fill" [attr.stroke]="stroke.stroke"
                                  [attr.stroke-width]="stroke.strokeWidth" [attr.opacity]="stroke.opacity"/>
                        }
                        @case ('line') {
                          <line [attr.x1]="stroke.x1" [attr.y1]="stroke.y1"
                                [attr.x2]="stroke.x2" [attr.y2]="stroke.y2"
                                [attr.stroke]="stroke.stroke" [attr.stroke-width]="stroke.strokeWidth"
                                stroke-linecap="round" [attr.opacity]="stroke.opacity"/>
                        }
                        @case ('rect') {
                          <rect [attr.x]="stroke.x" [attr.y]="stroke.y"
                                [attr.width]="stroke.width" [attr.height]="stroke.height"
                                [attr.rx]="stroke.rx" [attr.fill]="stroke.fill"
                                [attr.opacity]="stroke.opacity"/>
                        }
                        @default {
                          <path [attr.d]="stroke.d" [attr.fill]="stroke.fill"
                                [attr.stroke]="stroke.stroke" [attr.stroke-width]="stroke.strokeWidth"
                                stroke-linecap="round" stroke-linejoin="round"
                                [attr.opacity]="stroke.opacity"/>
                        }
                      }
                    }
                    <text class="level" y="46" text-anchor="middle">{{ seal().level }}</text>
                  </g>

                  <!-- El cuño de metal -->
                  <g [attr.transform]="'translate(' + stage.cx + ' ' + f.cunoY + ')'">
                    <rect x="-34" y="-52" width="68" height="56" rx="6" fill="#8E8A99"/>
                    <rect x="-34" y="-52" width="68" height="10" rx="5" fill="#B9B5C4"/>
                    <rect x="-12" y="-96" width="24" height="46" rx="8" fill="#6E6A79"/>
                  </g>

                  <!-- El brillo del enfriado -->
                  <rect [attr.x]="stage.cx - stage.R + f.sheen * stage.R * 2 - 18"
                        [attr.y]="stage.cy - stage.R" width="18" [attr.height]="stage.R * 2"
                        fill="#FFF" [attr.opacity]="f.sheen > 0 && f.sheen < 1 ? 0.22 : 0"/>
                </g>

                <text class="caption" [attr.x]="stage.cx" [attr.y]="stage.H - 22"
                      text-anchor="middle" [attr.opacity]="f.label">{{ caption() }}</text>
              }
            </svg>
          }
          @case ('ACHIEVEMENT_UNLOCK') { <app-brand-celebration piece="ACHIEVEMENT_UNLOCK" [achievementKey]="orchestrator.achievementKey()" [still]="reducedMotion()"/> }
          @case ('PREMIUM_UNLOCKED') { <app-brand-celebration piece="PREMIUM_UNLOCKED" [still]="reducedMotion()"/> }
          @case ('FIRST_CHARACTER') { <app-brand-celebration piece="FIRST_CHARACTER" [still]="reducedMotion()"/> }
          @case ('LEGENDARY_WRITER') { <app-brand-celebration piece="LEGENDARY_WRITER" [still]="reducedMotion()"/> }
          @case ('RANKS_GALLERY') { <app-brand-celebration piece="RANKS_GALLERY" [still]="reducedMotion()"/> }
          @case ('ANNIVERSARY') { <app-brand-celebration piece="ANNIVERSARY" [still]="reducedMotion()"/> }
        }

      </div>
      <button type="button" class="skip" (click)="orchestrator.skip()">{{ tr('Omitir animación') }}</button>
    }
    @if (levelSummary(); as result) {
      @defer (on immediate) {
        <app-level-reward-summary [result]="result" (dismiss)="dismissLevelSummary()" />
      }
    }
  `,
  styles: [`
    /* La capa entera es intocable salvo el botón: no es un diálogo, es una
       decoración por encima. Se puede seguir escribiendo debajo. */
    .brand-overlay {
      position: fixed;
      inset: 0;
      z-index: 900;
      display: grid;
      place-items: center;
      pointer-events: none;
      background: transparent;
    }

    .stage { width: min(88vw, 420px); height: auto; overflow: visible; }
    .caption {
      fill: var(--scr-text-primary, #ede7dd);
      font-family: var(--scr-font-brand, Georgia, serif);
      font-size: 11px;
      letter-spacing: .14em;
      text-transform: uppercase;
      opacity: 0;
      animation: bo-fade .6s ease-out forwards;
    }

    .skip {
      position: fixed;
      z-index: 902;
      right: max(16px, env(safe-area-inset-right));
      bottom: max(24px, env(safe-area-inset-bottom));
      min-height: var(--scr-touch-target, 44px);
      padding: 0 18px;
      pointer-events: auto;
      border: 1px solid var(--scr-border-subtle, rgba(255,255,255,.2));
      border-radius: 999px;
      background: var(--scr-surface-glass-strong, rgba(20,18,15,.9));
      color: var(--scr-text-secondary, #b8b0a4);
      font-size: var(--scr-type-micro, .8rem);
    }

    /* ── Primera vez: el libro ────────────────────────────────────── */
    /* Ya no hay CSS que escribir aquí: la pieza está portada y se pinta sola
       en app-first-time-book, que ocupa la capa entera. */
    app-first-time-book { position: absolute; inset: 0; }

    /* ── Bienvenida: chispa, pluma y gato ─────────────────────────── */
    /* Portada: se pinta sola en app-welcome-intro. */
    app-welcome-intro { position: absolute; inset: 0; }

    /* ── Fin de sesión: la esquina que se dobla ───────────────────── */
    /* Portada también: se pinta sola en app-session-end-fold. */
    app-session-end-fold { position: absolute; inset: 0; }

    /* ── Subir de nivel: el sello de lacre ────────────────────────── */
    /* El sello también está portado; solo queda la tipografía del número. */
    .level { fill: rgba(255,255,255,.9); font-family: var(--scr-font-brand, Georgia, serif); font-size: 13px; }
    .level-up .caption { animation-delay: 2.3s; }

    /* Lo único que queda animado por CSS en la capa es la leyenda del sello. */
    @keyframes bo-fade { to { opacity: 1; } }

    /* Menos movimiento: el fotograma quieto, el mismo tiempo en pantalla.
       Quien pide menos movimiento no pide menos información.

       Ya no hay reglas que apaguen animaciones a martillazos: las cuatro
       piezas están portadas y cada una recibe su fotograma quieto —el que
       eligió el original, no necesariamente el último— y lo pinta igual que
       el resto. Aquí solo queda la leyenda, que sí es CSS. */
    .brand-overlay.still .caption { animation: none !important; opacity: 1 !important; }

    @media (prefers-reduced-motion: reduce) {
      .brand-overlay .caption { animation: none !important; opacity: 1 !important; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrandOverlayComponent {
  readonly tr = uiText;

  readonly activity=inject(GamificationActivityService);
  readonly levelSummary=computed(()=>{
    const result=this.activity.levelResult();
    return result && result.previousLevel!==undefined && result.level>result.previousLevel ? result : null;
  });
  readonly orchestrator = inject(BrandOrchestratorService);
  dismissLevelSummary(): void {
    this.activity.clearLastResult();
    this.orchestrator.dismissLevelUp();
  }
  private readonly document = inject(DOCUMENT);

  private readonly clock = inject(FrameClock);
  readonly stage = SEAL_STAGE;

  readonly piece = this.orchestrator.playing;

  /**
   * El sello se evalúa por fotograma, como en el original.
   *
   * Con menos movimiento se evalúa una sola vez, en el último instante: la cera
   * puesta, el grabado hecho y el cuño ya fuera de plano.
   */
  readonly sealFrame = computed(() => {
    if (this.piece() !== 'LEVEL_UP') return null;
    return sealAt(this.reducedMotion() ? SEAL_DURATION : this.clock.T());
  });
  readonly drop = computed(() => {
    const frame = this.sealFrame();
    return frame ? dropAt(frame) : null;
  });
  readonly emblem = computed(() => {
    const frame = this.sealFrame();
    if (!frame) return [];
    return emblemStrokes(this.seal().figure as EmblemFigure, this.stage.R, 'rgba(255,255,255,.88)', 1);
  });
  readonly seal = computed(() => sealForLevel(this.orchestrator.value()));
  readonly caption = computed(() => sealCaption(this.seal()));

  /**
   * Se consulta una vez y se guarda.
   *
   * Cambiar la preferencia a mitad de animación y que la pieza salte al
   * fotograma final sería más brusco que la propia animación.
   */
  private readonly still = signal(this.prefersReduced());
  readonly reducedMotion = this.still.asReadonly();

  constructor() {
    this.orchestrator.rendererMounted();
    // El sello no son keyframes: se evalúa en función del tiempo, así que
    // necesita su reloj. Se arranca al entrar y se para solo al terminar. Si
    // se pidió menos movimiento no hay nada que mover y no se arranca.
    effect(() => {
      if (this.piece() === 'LEVEL_UP' && !this.still()) this.clock.start(SEAL_DURATION);
    });
  }

  private prefersReduced(): boolean {
    try {
      return this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false;
    } catch {
      return false;
    }
  }


}
