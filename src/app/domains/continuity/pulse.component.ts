import {LocalizedNumberPipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { PresenceRow, ThreadPulse, WorkPulse } from './pulse.engine';

/**
 * El pulso de la obra — the manuscript's shape, drawn from the same snapshot
 * the continuity report reads.
 *
 * Form: a presence grid is a heatmap, so magnitude takes a **sequential**
 * ramp — one hue, light→dark, anchor flipped in dark mode. There are only two
 * lit states (appears / narrates), and both steps were validated rather than
 * eyeballed:
 *
 *   dark  (panel #1c1915)  #a55a30 → #efac7e   monotone L, ΔL ok, 3.42:1
 *   light (panel #fffdf9)  #d9a074 → #8a4020   monotone L, ΔL ok, 2.04:1
 *
 * Narrating is never signalled by colour alone: the cell also carries a ring.
 * The legend is always present because there is more than one state, and every
 * cell exposes its meaning as text through `title`, so the grid is readable
 * without seeing colour at all.
 */
@Component({
  selector: 'app-work-pulse',
  standalone: true,
  imports: [LocalizedNumberPipe, DecimalPipe, ScriptoriaIconComponent],
  template: `
    <section class="pulse" aria-labelledby="pulse-title">
      <header>
        <h2 id="pulse-title">{{ tr('El pulso de la obra') }}</h2>
        <p>{{ tr('Quién sostiene el libro, dónde se calló una trama y con qué zancada avanzan los capítulos.') }}</p>
      </header>

      <div class="figures">
        <div class="figure">
          <strong>{{ pulse().totalWords | scrNumber }}</strong>
          <span>{{ tr('palabras') }}</span>
        </div>
        <div class="figure">
          <strong>{{ pulse().medianChapterWords | scrNumber }}</strong>
          <span>{{ tr('mediana por capítulo') }}</span>
        </div>
        <div class="figure">
          <strong>{{ pulse().presence.length }}</strong>
          <span>{{ pulse().presence.length === 1 ? tr('personaje en escena') : tr('personajes en escena') }}</span>
        </div>
      </div>

      @if (pulse().presence.length) {
        <div class="block">
          <div class="block-head">
            <h3>{{ tr('Presencia por capítulo') }}</h3>
            <ul class="legend">
              <li><i class="swatch present"></i>{{ tr('Aparece') }}</li>
              <li><i class="swatch viewpoint"></i>{{ tr('Narra') }}</li>
            </ul>
          </div>

          <div class="grid-scroll">
            <table class="grid">
              <caption class="sr-only">
                
                {{ tr('Presencia de cada personaje en cada capítulo, en orden de manuscrito.') }}
              </caption>
              <thead>
                <tr>
                  <th scope="col" class="who">{{ tr('Personaje') }}</th>
                  @for (chapter of pulse().chapters; track chapter.documentId) {
                    <th scope="col" [title]="chapter.title">{{ chapter.order }}</th>
                  }
                  
                </tr>
              </thead>
              <tbody>
                @for (row of pulse().presence; track row.entityId) {
                  <tr>
                    <th scope="row" class="who" [title]="row.name">
                      <span>{{ row.name }}</span>
                      <small>{{ row.appearances }}</small>
                    </th>
                    @for (cell of row.cells; track cell.documentId) {
                      <td>
                        <span
                          class="cell"
                          [class.present]="cell.present"
                          [class.viewpoint]="cell.viewpoint"
                          [title]="cellLabel(row, cell.order, cell.present, cell.viewpoint)"
                        ></span>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      @if (threads().length) {
        <div class="block">
          <div class="block-head"><h3>{{ tr('Tramas') }}</h3></div>
          <ul class="threads">
            @for (thread of threads(); track thread.threadId) {
              <li>
                <span class="thread-name" [title]="thread.name">{{ thread.name }}</span>
                <span class="strip" [attr.aria-label]="threadLabel(thread)">
                  @for (cell of thread.cells; track cell.documentId) {
                    <i [class.present]="cell.present" [title]="tr('Capítulo {p0}', {p0: (cell.order)})"></i>
                  }
                </span>
                <small>{{ tr('{p0} de {p1}', {p0: (thread.activeChapters), p1: (pulse().chapters.length)}) }}</small>
              </li>
            }
          </ul>
        </div>
      }

      @if (pulse().chaptersWithoutViewpoint > 0) {
        <p class="note">
          <app-icon name="eye" size="14" />
          {{ tr('{p0} de {p1} {p2} punto de vista marcado. En tercera persona eso es lo normal; marcarlo solo sirve si escribes con narradores alternos.', {p0: (pulse().chaptersWithoutViewpoint), p1: (pulse().chapters.length), p2: (pulse().chaptersWithoutViewpoint === 1 ? tr('capítulo no tiene') : tr('capítulos no tienen'))}) }}</p>
      }
    </section>
  `,
  styles: [`
    :host { display: block; }
    .pulse { display: grid; gap: var(--scr-space-5); }
    header h2 { margin: 0; font-size: var(--scr-type-title); }
    header p { margin: 4px 0 0; color: var(--scr-text-secondary); font-size: var(--scr-type-micro); line-height: var(--scr-leading-normal); }

    .figures { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var(--scr-space-3); }
    .figure { display: grid; gap: 2px; padding: var(--scr-space-4); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-lg); background: var(--scr-panel-bg); }
    .figure strong { font-size: var(--scr-type-title); }
    .figure span { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }

    .block { border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-lg); background: var(--scr-panel-bg); overflow: hidden; }
    .block-head { display: flex; align-items: center; justify-content: space-between; gap: var(--scr-space-3); flex-wrap: wrap; padding: var(--scr-space-4); }
    .block-head h3 { margin: 0; font-size: var(--scr-type-heading); }

    /* Identity is never colour alone: the legend names both states and every
       cell carries its meaning in \`title\`. */
    .legend { display: flex; gap: var(--scr-space-3); margin: 0; padding: 0; list-style: none; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .legend li { display: flex; align-items: center; gap: 5px; }
    .swatch { width: 11px; height: 11px; border-radius: 3px; }
    .swatch.present { background: var(--pulse-present); }
    .swatch.viewpoint { background: var(--pulse-viewpoint); border-radius: 50%; }

    /* Wide grids scroll inside their own box; the page never scrolls sideways. */
    .grid-scroll { overflow-x: auto; padding: 0 var(--scr-space-4) var(--scr-space-4); }
    .grid { border-collapse: separate; border-spacing: 2px; font-size: var(--scr-type-micro); }
    .who { position: sticky; left: 0; z-index: 1; background: var(--scr-panel-bg); }
    tbody .who { display: flex; align-items: baseline; justify-content: space-between; gap: var(--scr-space-3); width: var(--pulse-label); }
    tbody .who span { overflow: hidden; text-overflow: ellipsis; }
    tbody .who small { color: var(--scr-text-muted); font-size: var(--scr-type-nano); }
    .grid th { font-weight: var(--scr-weight-medium); color: var(--scr-text-muted); text-align: center; }
    .grid thead th:first-child, .grid tbody th { text-align: left; white-space: nowrap; max-width: 132px; overflow: hidden; text-overflow: ellipsis; }
    .grid tbody th { color: var(--scr-text-primary); padding-right: var(--scr-space-2); }

    /* 2px surface gap between fills comes from border-spacing above. */
    .cell { display: block; width: 15px; height: 15px; border-radius: 3px; background: var(--scr-panel-strong); }
    .cell.present { background: var(--pulse-present); }
    .cell.viewpoint { background: var(--pulse-viewpoint); border-radius: 50%; }

    .threads { display: grid; gap: var(--scr-space-3); margin: 0; padding: 0 var(--scr-space-4) var(--scr-space-4); list-style: none; }
    .threads li { display: grid; grid-template-columns: var(--pulse-label) minmax(0, 1fr) auto; align-items: center; gap: 2px; }
    .thread-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--scr-type-micro); }
    .strip { display: flex; gap: 2px; }
    .strip i { width: 9px; height: 9px; border-radius: 2px; background: var(--scr-panel-strong); }
    .strip i.present { background: var(--pulse-present); }
    .threads small { color: var(--scr-text-muted); font-size: var(--scr-type-nano); white-space: nowrap; }

    .note { display: flex; align-items: flex-start; gap: 7px; margin: 0; color: var(--scr-text-muted); font-size: var(--scr-type-micro); line-height: var(--scr-leading-normal); }
    .note app-icon { flex: none; margin-top: 2px; }

    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

    /* Sequential ramp, one hue, validated per mode rather than eyeballed.
       Dark flips the anchor: more is lighter. */
    :host {
      --pulse-label: 150px;
      --pulse-present: #a55a30;
      --pulse-viewpoint: #efac7e;
    }
    :host-context(html[data-theme='light']) {
      --pulse-present: #d9a074;
      --pulse-viewpoint: #8a4020;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkPulseComponent {
  readonly tr = uiText;

  readonly pulse = input.required<WorkPulse>();

  /** A thread with no members has no stripe to draw. */
  readonly threads = computed(() => this.pulse().threads.filter(thread => thread.cells.length));

  cellLabel(row: PresenceRow, order: number, present: boolean, viewpoint: boolean): string {
    if (viewpoint) return uiText("{p0} narra el capítulo {p1}", {p0: (row.name), p1: (order)});
    if (present) return uiText("{p0} aparece en el capítulo {p1}", {p0: (row.name), p1: (order)});
    return uiText("{p0} no aparece en el capítulo {p1}", {p0: (row.name), p1: (order)});
  }

  threadLabel(thread: ThreadPulse): string {
    return uiText("{p0}: activa en {p1} de {p2} capítulos", {p0: (thread.name), p1: (thread.activeChapters), p2: (thread.cells.length)});
  }
}
