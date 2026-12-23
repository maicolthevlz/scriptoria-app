import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ProjectContextRepository } from '../../data/repositories/project-context.repository';
import { SearchRepository } from '../../data/repositories/search.repository';
import { searchResultRoute } from '../search/search.models';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ContextRef, ContextualPin, MAX_PINS_PER_SCOPE, canPin } from './project-context.models';

/**
 * Contextual Pins — what you want at hand for *this* scene.
 *
 * Scene-scoped and device-local by design (§11.3). They are not bookmarks:
 * they exist so a writer can keep "Elena", "Castillo de Arthen" and one
 * reminder visible while writing, then stop thinking about them. The hard
 * cap of eight is what keeps that promise — an unbounded list would become
 * another thing to maintain.
 */
@Component({
  selector: 'app-contextual-pins',
  standalone: true,
  imports: [RouterLink, ScriptoriaIconComponent],
  template: `
    <section class="pins">
      <header class="pins-head">
        <span class="pins-title">
          <app-icon name="pin" size="14" />
          
          {{ tr('Fijados en esta escena') }}
        </span>

        <button
          type="button"
          class="pins-add"
          [disabled]="!canAddMore()"
          [attr.aria-expanded]="adding()"
          [attr.title]="canAddMore() ? tr('Fijar algo') : 'Máximo ' + maxPins + ' elementos'"
          [attr.aria-label]="tr('Fijar algo')"
          (click)="toggleAdd()"
        >
          <app-icon [name]="adding() ? 'x' : 'plus'" size="14" />
        </button>
      </header>

      @if (adding()) {
        <div class="pins-search">
          <input
            [attr.aria-label]="tr('Buscar referencias')" type="text"
            [placeholder]="tr('Busca un personaje, lugar o nota…')"
            [value]="query()"
            (input)="onQuery($event)"
          />

          @if (results().length) {
            <div class="pins-results">
              @for (result of results(); track result.id) {
                <button type="button" (click)="add(result)">
                  <app-icon name="plus" size="13" />
                  {{ result.label }}
                </button>
              }
            </div>
          } @else if (query().length >= 2 && !searching()) {
            <p class="pins-hint">{{ tr('Sin coincidencias.') }}</p>
          }

          <label class="pins-note">
            <span class="scr-visually-hidden">{{ tr('Nota rápida') }}</span>
            <input
              type="text"
              maxlength="160"
              [placeholder]="tr('…o escribe una nota y pulsa Enter')"
              [value]="noteDraft()"
              (input)="noteDraft.set(value($event))"
              (keydown.enter)="addNote()"
            />
          </label>
        </div>
      }

      @if (pins().length) {
        <div class="pin-list">
          @for (pin of pins(); track pin.id) {
            <span class="pin" [class.is-note]="pin.ref.kind === 'DNA_RULE'">
              @if (pin.ref.route; as route) {
                <a [routerLink]="route">{{ pin.ref.label }}</a>
              } @else {
                <span class="pin-text">{{ pin.ref.label }}</span>
              }

              <button type="button" [attr.aria-label]="tr('Quitar')" (click)="remove(pin)">
                <app-icon name="x" size="12" />
              </button>
            </span>
          }
        </div>
      } @else if (!adding()) {
        <p class="pins-hint">
          
          {{ tr('Fija lo que necesites tener a mano mientras escribes esta escena.') }}
        </p>
      }
    </section>
  `,
  styles: [`
    :host { display: block; }

    .pins { display: grid; gap: var(--scr-space-2); }

    .pins-head { display: flex; align-items: center; justify-content: space-between; gap: var(--scr-space-2); }

    .pins-title {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .pins-add {
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--scr-text-secondary);
    }

    .pins-add:hover:not(:disabled) { border-color: var(--scr-accent); color: var(--scr-accent-contrast); }

    .pins-search { display: grid; gap: var(--scr-space-2); }
    .pins-search input { min-height: 36px; font-size: var(--scr-type-small); }

    .pins-results { display: grid; gap: 2px; max-height: 160px; overflow-y: auto; }

    .pins-results button {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      padding: 6px 8px;
      border: 0;
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--scr-text-primary);
      font-size: var(--scr-type-micro);
      text-align: left;
    }

    .pins-results button:hover { background: var(--scr-panel-hover); }

    .pin-list { display: flex; flex-wrap: wrap; gap: 6px; }

    .pin {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 4px 3px 10px;
      border: 1px solid var(--scr-violet-strong);
      border-radius: var(--scr-radius-pill);
      background: var(--scr-violet-soft);
      font-size: var(--scr-type-micro);
    }

    .pin.is-note { border-color: var(--scr-border-subtle); background: var(--scr-panel-inset); }
    .pin a { color: var(--scr-accent-contrast); }
    .pin-text { color: var(--scr-text-secondary); }

    .pin button {
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--scr-text-muted);
    }

    .pin button:hover { background: var(--scr-panel-hover); color: var(--scr-text-primary); }

    .pins-hint { color: var(--scr-text-muted); font-size: var(--scr-type-micro); line-height: var(--scr-leading-normal); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextualPinsComponent {
  readonly tr = uiText;

  readonly projectId = input.required<string>();
  /** Scene pins belong to a document; the id is the scope owner. */
  readonly documentId = input.required<string>();

  private readonly repository = inject(ProjectContextRepository);
  private readonly search = inject(SearchRepository);

  readonly maxPins = MAX_PINS_PER_SCOPE;
  readonly pins = signal<ContextualPin[]>([]);
  readonly adding = signal(false);
  readonly query = signal('');
  readonly noteDraft = signal('');
  readonly searching = signal(false);
  readonly results = signal<ContextRef[]>([]);

  readonly canAddMore = computed(() => canPin(this.pins(), 'SCENE'));

  private debounce?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const projectId = this.projectId();
      const documentId = this.documentId();
      if (projectId && documentId) void this.load(projectId, documentId);
    });
  }

  toggleAdd(): void {
    this.adding.update(value => !value);
    if (!this.adding()) this.resetSearch();
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  onQuery(event: Event): void {
    const term = this.value(event);
    this.query.set(term);
    clearTimeout(this.debounce);

    if (term.trim().length < 2) {
      this.results.set([]);
      return;
    }

    this.searching.set(true);
    this.debounce = setTimeout(() => void this.runSearch(term), 240);
  }

  async add(ref: ContextRef): Promise<void> {
    if (!this.canAddMore()) return;

    const created = await this.repository.addPin(this.projectId(), {
      scope: 'SCENE',
      ownerId: this.documentId(),
      ref,
      note: '',
    });

    this.pins.update(items => [...items, created]);
    this.resetSearch();
  }

  /** A free-text reminder is a pin too — often the most useful kind. */
  async addNote(): Promise<void> {
    const text = this.noteDraft().trim();
    if (!text || !this.canAddMore()) return;

    await this.add({ kind: 'DNA_RULE', id: crypto.randomUUID(), label: text, route: null });
    this.noteDraft.set('');
  }

  async remove(pin: ContextualPin): Promise<void> {
    await this.repository.removePin(this.projectId(), pin.id);
    this.pins.update(items => items.filter(item => item.id !== pin.id));
  }

  private async load(projectId: string, documentId: string): Promise<void> {
    try {
      this.pins.set(await this.repository.listPins(projectId, 'SCENE', documentId));
    } catch {
      this.pins.set([]);
    }
  }

  private async runSearch(term: string): Promise<void> {
    try {
      const page = await this.search.search({ projectId: this.projectId(), term: term.trim(), page: 0 });
      this.results.set(
        page.items.slice(0, 6).flatMap(result => {
          const route = searchResultRoute(this.projectId(), result);
          return [{
            kind: result.resultType === 'DOCUMENT' ? 'DOCUMENT' : 'ENTITY',
            id: result.id,
            label: result.title,
            route: route ? [...route] : null,
          } satisfies ContextRef];
        }),
      );
    } catch {
      this.results.set([]);
    } finally {
      this.searching.set(false);
    }
  }

  private resetSearch(): void {
    clearTimeout(this.debounce);
    this.query.set('');
    this.results.set([]);
    this.searching.set(false);
  }
}
