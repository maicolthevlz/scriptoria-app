import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ScriptoriaIconComponent } from './scriptoria-icon.component';

/**
 * La foto de perfil con su marco puesto.
 *
 * El marco es una recompensa que se gana escribiendo, y hasta ahora era un
 * borde de dos píxeles que había que buscar para ver. Alguien que pasó
 * semanas para conseguir «Vidriera» merecía notarlo: aquí el marco es un aro
 * de verdad, con su halo y su brillo, y se pinta **en todas partes** donde
 * aparece el avatar —barra lateral, inicio, perfil, ajustes— no solo en la
 * pantalla del cofre.
 *
 * Los colores llegan por `--scr-profile-frame` y `--scr-profile-frame-glow`,
 * que `RewardPersonalizationService` escribe en `<html>` al equipar. Este
 * componente no sabe qué marcos existen y no debe saberlo: así añadir uno
 * nuevo es una fila en la base y nada de código aquí.
 */
@Component({
  selector: 'app-profile-avatar',
  standalone: true,
  template: `
    <span
      class="frame"
      [class.is-plain]="!ornate()"
      [class.is-prominent]="prominent()"
      [style.--avatar-size.px]="size()"
      data-scr-motion-avatar
    >
      <span class="halo" aria-hidden="true"></span>
      <span class="ring" aria-hidden="true"></span>
      <span class="frame-art" aria-hidden="true"></span>
      <span class="face">
        <span class="equipped-avatar-art" aria-hidden="true"></span>
        @if (url(); as source) {
          <img [src]="source" [alt]="alt()" loading="lazy" decoding="async" />
        } @else if (icon(); as iconName) {
          <app-icon [name]="iconName" [size]="iconSize()" />
        } @else {
          <span class="initials">{{ initials() }}</span>
        }
      </span>
    </span>
  `,
  styles: [`
    :host {
      display: inline-flex;
      flex: none;
    }

    .frame {
      position: relative;
      display: grid;
      place-items: center;
      width: var(--avatar-size, 44px);
      height: var(--avatar-size, 44px);
      isolation: isolate;
    }

    /* El halo es lo que hace que el marco se note de reojo. Va por detrás y
       no captura el puntero: el avatar sigue siendo el que se pulsa. */
    .halo {
      position: absolute;
      inset: -14%;
      z-index: 0;
      border-radius: 50%;
      background: radial-gradient(
        circle,
        var(--scr-profile-frame-glow, transparent) 0%,
        transparent 70%
      );
      pointer-events: none;
    }

    /*
     * El aro: un degradado cónico con el color del marco, recortado a un
     * anillo con una máscara. Un borde normal no puede hacer esto — y era justo el
     * problema: un borde plano de dos píxeles no se distingue de un contorno
     * cualquiera de la interfaz.
     */
    .ring {
      position: absolute;
      inset: 0;
      z-index: 1;
      border-radius: 50%;
      padding: max(2px, calc(var(--avatar-size, 44px) * .055));
      background: conic-gradient(
        from 210deg,
        var(--scr-profile-frame, var(--scr-primary)) 0deg,
        color-mix(in srgb, var(--scr-profile-frame, var(--scr-primary)) 45%, transparent) 120deg,
        var(--scr-profile-frame, var(--scr-primary)) 200deg,
        color-mix(in srgb, var(--scr-profile-frame, var(--scr-primary)) 70%, white 30%) 280deg,
        var(--scr-profile-frame, var(--scr-primary)) 360deg
      );
      /* Recorta el centro y deja solo el anillo. Los dos prefijos son
         necesarios: WebKit todavía no acepta la propiedad sin prefijo. */
      -webkit-mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
      box-shadow:
        0 0 0 1px color-mix(in srgb, var(--scr-profile-frame, var(--scr-primary)) 30%, transparent),
        0 0 12px -2px var(--scr-profile-frame-glow, transparent);
      pointer-events: none;
    }

    /* The PNG is a complete transparent overlay, so its ornaments scale with
       the avatar instead of behaving like a second, misaligned border. */
    .frame-art {
      position: absolute;
      inset: -18%;
      z-index: 3;
      display: block;
      border-radius: 50%;
      background-image: var(--scr-profile-frame-image, none);
      background-position: center;
      background-repeat: no-repeat;
      background-size: contain;
      opacity: 0;
      pointer-events: none;
    }

    :host-context(html[data-profile-frame-asset]) .frame-art {
      opacity: 1;
    }

    :host-context(html[data-profile-frame-asset]) .ring {
      opacity: .24;
    }

    /* Profile hero uses the same layers as every compact avatar, but gives
       the collected art room to breathe: image first, transparent frame on
       top, then the halo. */
    .frame.is-prominent .halo {
      inset: -22%;
      filter: saturate(1.12);
    }

    .frame.is-prominent .ring {
      padding: max(3px, calc(var(--avatar-size, 44px) * .065));
      box-shadow:
        0 0 0 1px color-mix(in srgb, var(--scr-profile-frame, var(--scr-primary)) 48%, transparent),
        0 0 22px -2px var(--scr-profile-frame-glow, transparent);
    }

    :host-context(html[data-profile-frame-asset]) .frame.is-prominent .ring {
      opacity: .48;
    }

    .frame.is-prominent .frame-art { inset: -20%; }

    .face {
      position: relative;
      z-index: 2;
      display: grid;
      place-items: center;
      width: 86%;
      height: 86%;
      overflow: hidden;
      border-radius: 50%;
      background: var(--scr-surface-soft, #201c28);
      color: var(--scr-text-primary, #ede7dd);
    }

    .face img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      position: relative;
      z-index: 2;
    }

    .equipped-avatar-art {
      position: absolute;
      inset: 0;
      z-index: 1;
      border-radius: inherit;
      background-image: var(--scr-profile-avatar-image, none);
      background-position: center;
      background-repeat: no-repeat;
      background-size: cover;
      pointer-events: none;
    }

    .face > app-icon,
    .initials {
      position: relative;
      z-index: 2;
    }

    :host-context(html[data-profile-avatar-asset]) .face > app-icon,
    :host-context(html[data-profile-avatar-asset]) .initials {
      visibility: hidden;
    }

    :host-context(html[data-profile-avatar-asset]) .equipped-avatar-art {
      z-index: 3;
    }

    .frame.is-prominent .equipped-avatar-art {
      background-size: 116%;
      background-position: 50% 44%;
      filter: saturate(1.04) contrast(1.025);
    }

    .frame.is-prominent .face img {
      transform: scale(1.075);
      transform-origin: 50% 44%;
    }

    .initials {
      font-size: calc(var(--avatar-size, 44px) * .36);
      font-weight: var(--scr-weight-bold, 700);
      line-height: 1;
      letter-spacing: .02em;
    }

    /*
     * El giro lento es lo que convierte el aro en «algo equipado» en vez de
     * en un borde de colores. Va muy despacio a propósito: en la barra lateral
     * se ve durante horas mientras alguien escribe, y cualquier cosa más
     * rápida sería un distractor dentro de una aplicación de escritura.
     */
    @media (prefers-reduced-motion: no-preference) {
      .frame:not(.is-plain) .ring {
        animation: profile-frame-turn 18s linear infinite;
      }
    }

    /* La preferencia de la app manda sobre la del sistema: quien pidió menos
       animación aquí dentro no debería tener que pedirla también fuera. */
    :host-context(html[data-reduce-motion='true']) .ring {
      animation: none !important;
    }

    @keyframes profile-frame-turn {
      to { transform: rotate(1turn); }
    }
  `],
  imports: [ScriptoriaIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileAvatarComponent {
  /** La foto. Sin ella se pintan las iniciales, con su marco igualmente. */
  readonly url = input<string | null>(null);
  readonly initials = input('');
  /** Lado en píxeles. El aro y las iniciales se escalan solos. */
  readonly size = input(44);
  readonly alt = input('');
  /** Icono cosmÃ©tico que sustituye a las iniciales cuando no hay foto. */
  readonly icon = input<string | null>(null);
  readonly iconSize = input(24);
  /** Larger, gently cropped treatment used only by the profile hero. */
  readonly prominent = input(false);
  /**
   * Si el aro gira.
   *
   * Se apaga en los sitios donde el avatar es diminuto o hay muchos a la vez:
   * ahí el giro es ruido, no premio.
   */
  readonly ornate = input(true);
}
