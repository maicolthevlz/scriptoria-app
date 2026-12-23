import {uiText} from '../i18n/ui-locale';
import {
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

export type ScriptoriaBrandVariant =
  | 'symbol'
  | 'horizontal'
  | 'stacked';

@Component({
  selector: 'app-scriptoria-brand',
  standalone: true,
  template: `
    <span
      class="brand"
      [class.is-symbol]="variant() === 'symbol'"
      [class.is-stacked]="variant() === 'stacked'"
      [style.--brand-size.px]="size()"
      role="img"
      aria-label="Scriptoria"
    >
      <svg
        class="brand-mark"
        viewBox="0 0 64 64"
        aria-hidden="true"
        focusable="false"
      >
        <!--
          Las paradas siguen al acento del tema en lugar de fijar un violeta.
          La marca conserva su forma —eso es lo que se reconoce—, pero un astro
          violeta sobre una página sienna se lee como un resto olvidado, no
          como identidad.
        -->
        <defs>
          <linearGradient id="scriptoria-star" x1="13" y1="8" x2="51" y2="57">
            <stop offset="0" [attr.stop-color]="'color-mix(in srgb, var(--scr-accent) 32%, #ffffff)'" />
            <stop offset=".48" [attr.stop-color]="'var(--scr-accent-quiet, var(--scr-accent))'" />
            <stop offset="1" [attr.stop-color]="'var(--scr-accent)'" />
          </linearGradient>
          <radialGradient id="scriptoria-core">
            <stop offset="0" stop-color="#ffffff" />
            <stop offset=".35" [attr.stop-color]="'color-mix(in srgb, var(--scr-accent) 32%, #ffffff)'" />
            <stop offset="1" [attr.stop-color]="'var(--scr-accent)'" stop-opacity="0" />
          </radialGradient>
        </defs>

        <path
          class="constellation"
          d="M32 5 42 23 59 32 42 41 32 59 22 41 5 32 22 23Z"
        />
        <path
          class="star-outline"
          d="M32 6c2.8 13.1 12.9 23.2 26 26-13.1 2.8-23.2 12.9-26 26-2.8-13.1-12.9-23.2-26-26 13.1-2.8 23.2-12.9 26-26Z"
        />
        <circle class="orbit" cx="32" cy="32" r="17.5" />
        <circle class="node node-top" cx="32" cy="6" r="1.7" />
        <circle class="node node-right" cx="58" cy="32" r="1.7" />
        <circle class="node node-bottom" cx="32" cy="58" r="1.7" />
        <circle class="node node-left" cx="6" cy="32" r="1.7" />
        <circle class="core-glow" cx="32" cy="32" r="9" />
        <path
          class="core-star"
          d="M32 21.5c1.2 5.3 5.2 9.3 10.5 10.5-5.3 1.2-9.3 5.2-10.5 10.5-1.2-5.3-5.2-9.3-10.5-10.5 5.3-1.2 9.3-5.2 10.5-10.5Z"
        />
      </svg>

      @if (variant() !== 'symbol') {
        <span class="brand-copy">
          <strong>Scriptoria</strong>

          @if (tagline()) {
            <small>{{ tr('Tus ideas. Tu mundo. Tu historia.') }}</small>
          }
        </span>
      }
    </span>
  `,
  styles: [`
    :host {
      display: inline-flex;
      max-width: 100%;
      color: inherit;
    }

    .brand {
      --brand-size: 48px;

      display: inline-flex;
      align-items: center;
      gap: calc(var(--brand-size) * .24);
      max-width: 100%;
      color: var(--scr-text-primary, #f5f5f7);
    }

    .brand.is-stacked {
      flex-direction: column;
      justify-content: center;
      gap: calc(var(--brand-size) * .16);
      text-align: center;
    }

    .brand-mark {
      width: var(--brand-size);
      height: var(--brand-size);
      flex: none;
      overflow: visible;
      filter:
        drop-shadow(0 0 calc(var(--brand-size) * .12) color-mix(in srgb, var(--scr-accent) 48%, transparent))
        drop-shadow(0 0 calc(var(--brand-size) * .34) color-mix(in srgb, var(--scr-accent) 20%, transparent));
    }

    .constellation {
      fill: none;
      stroke: rgba(185, 167, 255, .42);
      stroke-width: .75;
    }

    .star-outline {
      fill: color-mix(in srgb, var(--scr-accent) 6%, transparent);
      stroke: url(#scriptoria-star);
      stroke-width: 2.1;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .orbit {
      fill: none;
      stroke: color-mix(in srgb, var(--scr-accent-contrast, var(--scr-accent)) 30%, transparent);
      stroke-width: .7;
      stroke-dasharray: 2.4 4.2;
    }

    .node {
      fill: color-mix(in srgb, var(--scr-accent) 32%, #ffffff);
      stroke: var(--scr-accent);
      stroke-width: .7;
    }

    .core-glow {
      fill: url(#scriptoria-core);
    }

    .core-star {
      fill: #fff;
    }

    .brand-copy {
      min-width: 0;
      display: grid;
      gap: calc(var(--brand-size) * .02);
    }

    .brand-copy strong {
      overflow: hidden;
      color: currentColor;
      /* The wordmark is the one place Cinzel survives the type overhaul: it
         is what makes Scriptoria recognisable at a glance, so it stays put
         while the rest of the product moves to Manrope and Literata. */
      font-family: var(--scr-font-brand);
      font-size: calc(var(--brand-size) * .55);
      font-weight: var(--scr-weight-medium);
      line-height: 1;
      letter-spacing: .12em;
      text-transform: uppercase;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .brand-copy small {
      color: var(--scr-text-secondary, #b9b1c2);
      font-size: calc(var(--brand-size) * .19);
      font-weight: 450;
      letter-spacing: .035em;
      white-space: nowrap;
    }

    .is-stacked .brand-copy strong {
      font-size: calc(var(--brand-size) * .48);
    }

    .is-stacked .brand-copy small {
      font-size: calc(var(--brand-size) * .17);
    }

    .is-symbol .brand-mark {
      display: block;
    }

    @media (prefers-reduced-motion: no-preference) {
      .brand-mark {
        animation: brand-breathe 5s ease-in-out infinite;
      }
    }

    @keyframes brand-breathe {
      0%,
      100% {
        filter:
          drop-shadow(0 0 calc(var(--brand-size) * .12) color-mix(in srgb, var(--scr-accent) 42%, transparent))
          drop-shadow(0 0 calc(var(--brand-size) * .28) color-mix(in srgb, var(--scr-accent) 16%, transparent));
      }

      50% {
        filter:
          drop-shadow(0 0 calc(var(--brand-size) * .18) rgba(185, 167, 255, .6))
          drop-shadow(0 0 calc(var(--brand-size) * .42) color-mix(in srgb, var(--scr-accent) 25%, transparent));
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScriptoriaBrandComponent {
  readonly tr = uiText;

  readonly variant = input<ScriptoriaBrandVariant>('horizontal');
  readonly size = input(48);
  readonly tagline = input(false);
}
