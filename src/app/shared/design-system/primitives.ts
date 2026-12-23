import {AccessibleTablistDirective} from '../accessibility/tablist.directive';
import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { ScriptoriaIconComponent } from '../components/scriptoria-icon.component';
import { ResponsiveImageComponent } from '../components/responsive-image.component';
import { VisualAssetComponent } from '../components/visual-asset.component';

/* ═══════════════════════════════════════════════════════════════════
   Small, composable surfaces shared by every rebuilt Scriptoria screen.
   Each one is deliberately thin: they exist so spacing, tone and states
   stay identical across domains, not to wrap arbitrary markup.
   ═══════════════════════════════════════════════════════════════════ */

/** Editorial page title with optional eyebrow and trailing actions. */
@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <header class="page-header scr-motion-section" data-scr-motion="section">
      <div class="titles">
        @if (eyebrow()) {
          <p class="scr-eyebrow">
            @if (icon()) {
              <app-icon [name]="icon()" size="13" />
            }
            {{ eyebrow() }}
          </p>
        }

        <h1 data-scr-view="page-title">{{ heading() }}</h1>

        @if (subheading()) {
          <p class="subheading">{{ subheading() }}</p>
        }
      </div>

      <div class="header-actions">
        <ng-content />
      </div>
    </header>
  `,
  styles: [`
    :host { display: block; }

    .page-header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--scr-space-5);
      margin-bottom: var(--scr-space-6);
      padding-block: var(--scr-space-2) var(--scr-space-5);
      border-bottom: 1px solid var(--scr-border-strong);
    }

    .titles { display: grid; gap: 6px; min-width: 0; }

    h1 {
      font-family: var(--scr-font-display);
      font-size: var(--scr-type-display);
      font-weight: var(--scr-weight-semibold);
      line-height: var(--scr-leading-tight);
      letter-spacing: var(--scr-tracking-display);
    }

    .subheading {
      max-width: 62ch;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
      line-height: var(--scr-leading-normal);
    }

    .header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--scr-space-2); }

    @media (max-width: 720px) {
      .page-header { flex-direction: column; align-items: stretch; gap: var(--scr-space-4); }
      .header-actions { flex-wrap: wrap; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeaderComponent {
  readonly heading = input.required<string>();
  readonly eyebrow = input('');
  readonly subheading = input('');
  readonly icon = input('');
}

/** Panel/section label with an optional trailing link slot. */
@Component({
  selector: 'app-section-header',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <div class="section-header scr-motion-section" data-scr-motion="section">
      <h2>
        @if (icon()) {
          <app-icon [name]="icon()" size="16" />
        }
        {{ label() }}

        @if (count() !== null) {
          <span class="count">{{ count() }}</span>
        }
      </h2>

      <ng-content />
    </div>
  `,
  styles: [`
    :host { display: block; }

    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--scr-space-3);
      margin-bottom: var(--scr-space-3);
    }

    h2 {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      font-family: var(--scr-font-body);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
      color: var(--scr-text-muted);
    }

    h2 app-icon { color: var(--scr-text-muted); }

    .count {
      padding: 1px 7px;
      border-radius: var(--scr-radius-pill);
      background: var(--scr-panel-hover);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
      letter-spacing: 0;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionHeaderComponent {
  readonly label = input.required<string>();
  readonly icon = input('');
  readonly count = input<number | null>(null);
}

export type StatusTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'gold' | 'info';

/** Semantic state pill. Colour comes from the tone, never from the caller. */
@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <span class="badge" [attr.data-tone]="tone()">
      @if (icon()) {
        <app-icon [name]="icon()" size="12" />
      }
      {{ label() }}
    </span>
  `,
  styles: [`
    :host { display: inline-flex; min-width: 0; }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      max-width: 100%;
      padding: 3px 9px;
      border: 1px solid transparent;
      border-radius: var(--scr-radius-pill);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-semibold);
      line-height: var(--scr-leading-snug);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .badge[data-tone='neutral'] { border-color: var(--scr-border-subtle); background: var(--scr-panel-hover); color: var(--scr-text-secondary); }
    .badge[data-tone='accent'] { border-color: var(--scr-violet-strong); background: var(--scr-violet-soft); color: var(--scr-accent-contrast); }
    .badge[data-tone='success'] { background: var(--scr-success-soft); color: var(--scr-success); }
    .badge[data-tone='warning'] { background: var(--scr-warning-soft); color: var(--scr-warning); }
    .badge[data-tone='danger'] { background: var(--scr-danger-soft); color: var(--scr-danger); }
    .badge[data-tone='info'] { background: var(--scr-info-soft); color: var(--scr-info); }
    .badge[data-tone='gold'] { background: var(--scr-gold-soft); color: var(--scr-gold); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusBadgeComponent {
  readonly label = input.required<string>();
  readonly tone = input<StatusTone>('neutral');
  readonly icon = input('');
}

/** Accessible progress track. Gold is reserved for prestige progressions. */
@Component({
  selector: 'app-progress-bar',
  standalone: true,
  template: `
    <div class="progress">
      @if (label() || showValue()) {
        <div class="progress-meta">
          <span>{{ label() }}</span>
          @if (showValue()) {
            <strong>{{ valueLabel() || percent() + '%' }}</strong>
          }
        </div>
      }

      <div
        class="track"
        [attr.data-tone]="tone()"
        role="progressbar"
        [attr.aria-valuenow]="percent()"
        aria-valuemin="0"
        aria-valuemax="100"
        [attr.aria-label]="label() || ariaLabel()"
      >
        <span [style.width.%]="percent()"></span>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }

    .progress { display: grid; gap: 6px; }

    .progress-meta {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--scr-space-3);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
    }

    .progress-meta strong { color: var(--scr-text-primary); font-variant-numeric: tabular-nums; }

    .track {
      height: 7px;
      box-shadow: inset 0 1px 2px rgb(0 0 0 / .35);
      border-radius: var(--scr-radius-pill);
      background: var(--scr-panel-inset);
      overflow: hidden;
    }

    .track span {
      display: block;
      height: 100%;
      border-radius: inherit;
      /* Cobre con volumen y brillo en la punta: el avance se lee como luz. */
      background: linear-gradient(90deg, color-mix(in srgb, var(--scr-accent) 78%, black), var(--scr-accent) 55%, var(--scr-accent-quiet));
      box-shadow: 0 0 12px -2px color-mix(in srgb, var(--scr-accent) 70%, transparent);
      transition: width var(--scr-duration) var(--scr-ease);
    }

    .track[data-tone='gold'] span { background: var(--scr-gold); }
    .track[data-tone='success'] span { background: var(--scr-success); }
    .track[data-tone='warning'] span { background: var(--scr-warning); }
    .track.is-slim { height: 4px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressBarComponent {
  readonly value = input(0);
  readonly max = input(100);
  readonly label = input('');
  readonly ariaLabel = input('Progreso');
  readonly valueLabel = input('');
  readonly showValue = input(false);
  readonly tone = input<'accent' | 'gold' | 'success' | 'warning'>('accent');

  readonly percent = computed(() => {
    const max = this.max();
    if (max <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((this.value() / max) * 100)));
  });
}

export interface FilterChip {
  readonly key: string;
  readonly label: string;
  readonly count?: number;
}

/** Horizontal, scrollable single-select filter row. */
@Component({
  selector: 'app-filter-chips',
  standalone: true,
  imports: [AccessibleTablistDirective],
  template: `
    <div class="chip-row scr-scroller" role="tablist" scrTablist [attr.aria-label]="ariaLabel()">
      @for (chip of chips(); track chip.key) {
        <button
          type="button"
          role="tab"
          class="chip"
          data-scr-motion="tab"
          [class.is-active]="chip.key === active()"
          [attr.aria-selected]="chip.key === active()"
          (click)="select.emit(chip.key)"
        >
          {{ chip.label }}
          @if (chip.count !== undefined) {
            <span class="chip-count">{{ chip.count }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }

    .chip-row { padding-bottom: 6px; scrollbar-width: thin; scrollbar-color: var(--scr-border-strong) transparent; }
    .chip-row::-webkit-scrollbar { height: 4px; }
    .chip-row::-webkit-scrollbar-thumb { background: var(--scr-border-strong); border-radius: var(--scr-radius-xs); }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 34px;
      padding: 6px 14px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-pill);
      background: transparent;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-medium);
      white-space: nowrap;
      transition: all var(--scr-duration-fast) var(--scr-ease);
    }

    .chip:hover { border-color: var(--scr-border-strong); color: var(--scr-text-primary); }

    .chip.is-active {
      border-color: var(--scr-violet-strong);
      background: var(--scr-violet-soft);
      color: var(--scr-accent-contrast);
      font-weight: var(--scr-weight-semibold);
    }

    .chip-count {
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      font-variant-numeric: tabular-nums;
    }

    .chip.is-active .chip-count { color: inherit; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterChipsComponent {
  readonly chips = input.required<readonly FilterChip[]>();
  readonly active = input<string>('');
  readonly ariaLabel = input('Filtros');
  readonly select = output<string>();
}

/** Search input with a leading icon and an inline clear affordance. */
@Component({
  selector: 'app-search-field',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <label class="search-field">
      <span class="scr-visually-hidden">{{ placeholder() }}</span>
      <app-icon name="search" size="17" />
      <input
        type="search"
        autocomplete="off"
        [value]="value()"
        [placeholder]="placeholder()"
        (input)="onInput($event)"
      />
      @if (value()) {
        <button type="button" class="clear" data-scr-motion="surface" (click)="valueChange.emit('')" [attr.aria-label]="tr('Limpiar búsqueda')">
          <app-icon name="x" size="15" />
        </button>
      }
    </label>
  `,
  styles: [`
    :host { display: block; }

    .search-field {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0;
    }

    .search-field > app-icon {
      position: absolute;
      left: 13px;
      color: var(--scr-text-muted);
      pointer-events: none;
    }

    input { padding-left: 40px; padding-right: 40px; }
    input::-webkit-search-cancel-button { display: none; }

    .clear {
      position: absolute;
      right: 8px;
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      border: 0;
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--scr-text-muted);
    }

    .clear:hover { background: var(--scr-panel-hover); color: var(--scr-text-primary); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchFieldComponent {
  readonly tr = uiText;

  readonly value = input('');
  readonly placeholder = input('Buscar…');
  readonly valueChange = output<string>();

  onInput(event: Event): void {
    this.valueChange.emit((event.target as HTMLInputElement).value);
  }
}

/** Compact metric tile used on Home, Project Hub and the progress surfaces. */
@Component({
  selector: 'app-stat-tile',
  standalone: true,
  imports: [ScriptoriaIconComponent],
  template: `
    <div class="tile scr-motion-card scr-motion-surface" [class.is-quiet]="quiet()">
      @if (icon()) {
        <span class="tile-icon" [attr.data-tone]="tone()">
          <app-icon [name]="icon()" size="16" />
        </span>
      }

      <span class="tile-copy">
        <strong>{{ value() }}</strong>
        <small>{{ label() }}</small>
      </span>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; container-type: inline-size; }

    .tile {
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      padding: 14px 16px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: linear-gradient(180deg, color-mix(in srgb, var(--scr-panel-bg) 92%, white 3%), var(--scr-panel-bg));
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, .03);
    }

    /* Misma superficie que la variante normal: una fila de cifras no debe
       mezclar tarjetas con borde y huecos sin él. La discreta solo baja el tono. */
    .tile.is-quiet { border-color: color-mix(in srgb, var(--scr-border-subtle) 60%, transparent); }

    .tile-icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: var(--scr-radius-md);
      background: var(--scr-violet-soft);
      color: var(--scr-accent-contrast);
    }

    .tile-icon[data-tone='gold'] { background: var(--scr-gold-soft); color: var(--scr-gold); }
    .tile-icon[data-tone='success'] { background: var(--scr-success-soft); color: var(--scr-success); }
    .tile-icon[data-tone='warning'] { background: var(--scr-warning-soft); color: var(--scr-warning); }

    .tile-copy { display: grid; gap: 2px; min-width: 0; }

    .tile-copy strong {
      overflow-wrap: anywhere;
      font-family: var(--scr-font-display);
      font-size: 1.4rem;
      font-weight: var(--scr-weight-semibold);
      line-height: 1.1;
      letter-spacing: -.01em;
      font-variant-numeric: tabular-nums;
    }

    .tile-copy small {
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      white-space: normal;
      overflow-wrap: anywhere;
    }
    @container (max-width: 160px) {
      .tile { display: grid; grid-template-columns: minmax(0,1fr); justify-items: start; gap: 8px; padding: 12px; }
      .tile-copy { width: 100%; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatTileComponent {
  readonly value = input.required<string | number>();
  readonly label = input.required<string>();
  readonly icon = input('');
  readonly tone = input<'accent' | 'gold' | 'success' | 'warning'>('accent');
  readonly quiet = input(false);
}

/** Project cover art with a deterministic fallback and consistent ratio. */
@Component({
  selector: 'app-project-cover',
  standalone: true,
  imports: [ScriptoriaIconComponent, ResponsiveImageComponent, VisualAssetComponent],
  template: `
    <span
      class="cover-art"
      [class.is-wide]="ratio() === 'wide'"
      [style.--cover-tint]="tint() || null"
    >
      <app-responsive-image
        class="cover-image"
        [src]="url()"
        alt=""
        fit="cover"
        [priority]="ratio() === 'wide'"
      >
        <span class="cover-fallback" aria-hidden="true">
          <app-visual-asset [assetKey]="ratio() === 'wide' ? 'projectLibraryAtmosphere' : 'projectFeaturedAtmosphere'" />
          <app-icon [name]="icon()" [size]="ratio() === 'wide' ? 26 : 22" />
        </span>
      </app-responsive-image>
      <ng-content />
    </span>
  `,
  styles: [`
    :host { display: block; }

    .cover-art {
      position: relative;
      display: grid;
      place-items: center;
      width: 100%;
      aspect-ratio: 3 / 4;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background:
        linear-gradient(160deg, color-mix(in srgb, var(--cover-tint, var(--scr-accent)) 34%, transparent), transparent 68%),
        var(--scr-panel-inset);
      background-position: center;
      background-size: cover;
      color: var(--scr-text-muted);
      overflow: hidden;
    }

    .cover-art .cover-image {
      position:absolute;
      inset:0;
      z-index: 0;
    }

    .cover-fallback {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
    }

    .cover-fallback app-visual-asset {
      position: absolute;
      inset: 0;
      opacity: .72;
      filter: grayscale(.55) contrast(.95);
    }

    /* Sin portada propia, cada obra tiñe la ilustración con su color: tres
       proyectos dejan de verse como la misma imagen morada repetida. */
    .cover-fallback::after {
      content: '';
      position: absolute;
      inset: 0;
      background:
        linear-gradient(180deg, transparent 35%, color-mix(in srgb, var(--cover-tint, var(--scr-accent)) 42%, #0c0a09) 100%),
        color-mix(in srgb, var(--cover-tint, var(--scr-accent)) 58%, transparent);
      mix-blend-mode: color;
    }

    .cover-fallback app-icon {
      position: relative;
      z-index: 1;
      color: color-mix(in srgb, var(--cover-tint, var(--scr-accent)) 35%, white);
      opacity: .9;
      filter: drop-shadow(0 2px 6px rgba(0, 0, 0, .55));
    }

    .cover-art.is-wide { aspect-ratio: 16 / 9; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectCoverComponent {
  readonly url = input<string | null>(null);
  readonly icon = input('book-open');
  readonly tint = input<string | null>(null);
  readonly ratio = input<'portrait' | 'wide'>('portrait');

}
