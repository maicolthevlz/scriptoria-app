import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * The writer's level, as a struck medallion rather than a number with a bar.
 *
 * Three rings carry three different facts, so the piece is readable before it
 * is legible:
 *   · the inner disc holds the level numeral, set in the display face;
 *   · the violet arc is progress toward the next level;
 *   · the gold notches around the rim count the rank (1–11), so prestige is
 *     read as shape and only confirmed by the label beside it.
 *
 * Violet is progress, gold is prestige — never the other way round. Notches are
 * dropped below 44px because eleven marks turn to mush at sidebar size.
 */
@Component({
  selector: 'app-level-medallion',
  standalone: true,
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 100 100"
      role="img"
      [attr.aria-label]="label()"
    >
      <!-- Rim -->
      <circle class="disc" cx="50" cy="50" r="38" />
      <circle class="track" cx="50" cy="50" r="38" />

      <!-- Progress toward the next level -->
      <circle
        class="progress"
        cx="50"
        cy="50"
        r="38"
        [attr.stroke-dasharray]="circumference"
        [attr.stroke-dashoffset]="dashOffset()"
      />

      @if (showNotches()) {
        <g class="notches">
          @for (angle of notchAngles(); track $index) {
            <line
              x1="50"
              y1="6"
              x2="50"
              y2="11"
              [attr.transform]="'rotate(' + angle + ' 50 50)'"
            />
          }
        </g>
      }

      <text class="numeral" x="50" y="50" text-anchor="middle" dominant-baseline="central">
        {{ level() }}
      </text>
    </svg>
  `,
  styles: [`
    :host { display: inline-block; line-height: 0; }

    svg { display: block; overflow: visible; }

    .disc {
      fill: var(--scr-panel-inset);
      stroke: none;
    }

    .track {
      fill: none;
      stroke: var(--scr-border-subtle);
      stroke-width: 5;
    }

    .progress {
      fill: none;
      stroke: var(--scr-accent);
      stroke-width: 5;
      stroke-linecap: round;
      transform: rotate(-90deg);
      transform-origin: 50% 50%;
      transition: stroke-dashoffset var(--scr-duration) var(--scr-ease);
    }

    .notches line {
      stroke: var(--scr-gold);
      stroke-width: 3;
      stroke-linecap: round;
    }

    .numeral {
      fill: var(--scr-text-primary);
      font-family: var(--scr-font-display);
      font-size: 2.375rem;
      font-weight: var(--scr-weight-semibold);
      letter-spacing: -.02em;
    }

    @media (prefers-reduced-motion: reduce) {
      .progress { transition: none; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LevelMedallionComponent {
  readonly level = input.required<number>();
  /** 0–100. Clamped, so a bad value can never draw a broken arc. */
  readonly progressPercent = input(0);
  /** 1–11. Drives how many gold notches ring the rim. */
  readonly rank = input(0);
  readonly rankName = input<string>('');
  readonly size = input(48);

  readonly circumference = 2 * Math.PI * 38;

  readonly label = computed(() => {
    const rank = this.rankName();
    const base = `Nivel ${this.level()}`;
    return rank ? `${base} · ${rank}` : base;
  });

  readonly showNotches = computed(() => Number(this.size()) >= 44 && this.rank() > 0);

  readonly notchAngles = computed(() => {
    const count = Math.max(0, Math.min(11, Math.round(this.rank())));
    return Array.from({ length: count }, (_, index) => (360 / count) * index);
  });

  readonly dashOffset = computed(() => {
    const percent = Math.max(0, Math.min(100, Number(this.progressPercent()) || 0));
    return this.circumference * (1 - percent / 100);
  });
}
