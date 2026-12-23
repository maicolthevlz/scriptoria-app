import {uiRegion} from '../i18n/ui-locale';
import {uiText} from '../i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ProgressionAccessService } from '../../domains/gamification/progression-access.service';

export interface ActivityHeatmapDay {
  readonly date: string;
  readonly value: number;
}

interface HeatmapCell {
  readonly date: string;
  readonly value: number;
  readonly level: 0 | 1 | 2 | 3 | 4;
  readonly inRange: boolean;
  readonly label: string;
}

const WEEKDAY_LABELS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

@Component({
  selector: 'app-activity-heatmap',
  standalone: true,
  imports: [CommonModule,RouterLink],
  template: `
    @if (access.has('HEATMAP')) {
    <div class="heatmap" [style.--heatmap-weeks]="weeks()">
      <div class="heatmap-weekdays">
        @for (label of weekdayLabels; track $index) {
          <span>{{ label }}</span>
        }
      </div>

      <div class="heatmap-grid" role="img" [attr.aria-label]="tr('Actividad de escritura de las últimas {p0} semanas', {p0: (weeks())})">
        @for (column of columns(); track $index) {
          <div class="heatmap-column">
            @for (cell of column; track cell.date) {
              <span
                class="heatmap-cell"
                [class.is-empty]="!cell.inRange"
                [attr.data-level]="cell.level"
                [attr.title]="cell.inRange ? cell.label : null"
              ></span>
            }
          </div>
        }
      </div>

      <div class="heatmap-legend">
        <span>{{ tr('Menos') }}</span>
        <span class="heatmap-cell" data-level="0"></span>
        <span class="heatmap-cell" data-level="1"></span>
        <span class="heatmap-cell" data-level="2"></span>
        <span class="heatmap-cell" data-level="3"></span>
        <span class="heatmap-cell" data-level="4"></span>
        <span>{{ tr('Más') }}</span>
      </div>
    </div>
    } @else {<p>{{access.requirement('HEATMAP')}} · <a routerLink="/recompensas">{{ tr('Desbloquear calendario visual') }}</a></p>}
  `,
  styles: [`
    :host { display: block; }

    .heatmap {
      display: grid;
      gap: 10px;
    }

    .heatmap-weekdays {
      display: none;
    }

    .heatmap-grid {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(9px, 1fr);
      gap: 3px;
      align-items: stretch;
    }

    .heatmap-column {
      display: grid;
      grid-template-rows: repeat(7, 1fr);
      gap: 3px;
    }

    .heatmap-cell {
      width: 100%;
      aspect-ratio: 1;
      border-radius: var(--scr-radius-xs);
      background: var(--scr-panel-strong);
      min-width: 8px;
    }

    .heatmap-cell.is-empty {
      background: transparent;
    }

    .heatmap-cell[data-level='1'] { background: color-mix(in srgb, var(--scr-primary) 28%, var(--scr-panel-strong)); }
    .heatmap-cell[data-level='2'] { background: color-mix(in srgb, var(--scr-primary) 52%, var(--scr-panel-strong)); }
    .heatmap-cell[data-level='3'] { background: color-mix(in srgb, var(--scr-primary) 76%, var(--scr-panel-strong)); }
    .heatmap-cell[data-level='4'] { background: var(--scr-primary); }

    .heatmap-legend {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: var(--scr-type-eyebrow);
      color: var(--scr-text-secondary);
    }

    .heatmap-legend .heatmap-cell {
      width: 10px;
      height: 10px;
      aspect-ratio: unset;
    }

    @media (min-width: 640px) {
      .heatmap-weekdays {
        display: none;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityHeatmapComponent {
  readonly tr = uiText;

  readonly access=inject(ProgressionAccessService);
  constructor(){void this.access.refresh();}
  readonly days = input<readonly ActivityHeatmapDay[]>([]);
  readonly weeks = input(12);

  readonly weekdayLabels = WEEKDAY_LABELS;

  private readonly valueByDate = computed(() => {
    const map = new Map<string, number>();
    for (const day of this.days()) {
      map.set(day.date, (map.get(day.date) ?? 0) + day.value);
    }
    return map;
  });

  private readonly maxValue = computed(() => {
    let max = 0;
    for (const value of this.valueByDate().values()) {
      if (value > max) max = value;
    }
    return max;
  });

  readonly columns = computed<HeatmapCell[][]>(() => {
    const totalWeeks = Math.max(1, this.weeks());
    const values = this.valueByDate();
    const max = this.maxValue();

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const isoWeekday = (today.getDay() + 6) % 7;
    const rangeStart = new Date(today);
    rangeStart.setDate(today.getDate() - isoWeekday - (totalWeeks - 1) * 7);

    const columns: HeatmapCell[][] = [];

    for (let week = 0; week < totalWeeks; week += 1) {
      const column: HeatmapCell[] = [];

      for (let weekday = 0; weekday < 7; weekday += 1) {
        const cellDate = new Date(rangeStart);
        cellDate.setDate(rangeStart.getDate() + week * 7 + weekday);
        const iso = cellDate.toISOString().slice(0, 10);
        const inRange = cellDate.getTime() <= today.getTime();
        const value = values.get(iso) ?? 0;

        column.push({
          date: iso,
          value,
          level: levelFor(value, max),
          inRange,
          label: `${cellDate.toLocaleDateString(uiRegion(), { day: 'numeric', month: 'short' })} · ${value} evento${value === 1 ? '' : 's'}`,
        });
      }

      columns.push(column);
    }

    return columns;
  });
}

function levelFor(value: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0 || max <= 0) return 0;
  const ratio = value / max;
  if (ratio > 0.75) return 4;
  if (ratio > 0.5) return 3;
  if (ratio > 0.25) return 2;
  return 1;
}
