import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';

import { humanError } from '../../core/services';
import { SearchRepository } from '../../data/repositories/search.repository';
import { SupabaseSearchRepository } from '../../data/supabase/supabase-search.repository';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import {
  FilterChip,
  FilterChipsComponent,
  PageHeaderComponent,
  SearchFieldComponent,
  SectionHeaderComponent,
} from '../../shared/design-system/primitives';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import {
  GlobalSearchResult,
  GlobalSearchResultType,
  searchResultQueryParams,
  searchResultRoute,
} from './search.models';

const RESULT_LABELS: Record<GlobalSearchResultType, string> = {
  get ENTITY(){return uiText("Ficha");},
  get DOCUMENT(){return uiText("Documento");},
  get QUICK_IDEA(){return uiText("Idea");},
  get TIMELINE_EVENT(){return uiText("Evento");},
  get STORY_THREAD(){return uiText("Trama");},
};

const RESULT_ICONS: Record<GlobalSearchResultType, string> = {
  ENTITY: 'users',
  DOCUMENT: 'book-text',
  QUICK_IDEA: 'lightbulb',
  TIMELINE_EVENT: 'timeline',
  STORY_THREAD: 'git-branch',
};

/** Section order. Documents first: mid-search, people usually want the text. */
const GROUP_ORDER: readonly GlobalSearchResultType[] = [
  'DOCUMENT',
  'ENTITY',
  'STORY_THREAD',
  'TIMELINE_EVENT',
  'QUICK_IDEA',
];

const GROUP_TITLES: Record<GlobalSearchResultType, string> = {
  DOCUMENT: 'Capítulos y escenas',
  ENTITY: 'Fichas',
  STORY_THREAD: 'Tramas',
  TIMELINE_EVENT: 'Cronología',
  QUICK_IDEA: 'Ideas',
};

interface ResultGroup {
  readonly type: GlobalSearchResultType;
  readonly title: string;
  readonly results: readonly GlobalSearchResult[];
}

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [LocalizedDatePipe, 
    DatePipe,
    RouterLink,
    IonContent,
    IonSpinner,
    ConnectionStateComponent,
    EmptyStateComponent,
    FilterChipsComponent,
    PageHeaderComponent,
    ScriptoriaIconComponent,
    SearchFieldComponent,
    SectionHeaderComponent,
  ],
  providers: [{ provide: SearchRepository, useExisting: SupabaseSearchRepository }],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page is-narrow search-page">
        <app-page-header
          [heading]="tr('Búsqueda')"
          [eyebrow]="tr('Todo tu universo')"
          icon="search"
          [subheading]="tr('Fichas, capítulos, ideas, eventos y tramas desde un solo lugar.')"
        >
          <a class="scr-button is-ghost" [routerLink]="['/projects', projectId]">
            <app-icon name="arrow-left" size="15" />
            
            {{ tr('Proyecto') }}
          </a>
        </app-page-header>

        <app-search-field
          class="search-input"
          [value]="term()"
          [placeholder]="tr('Nombre, escena, pista, lugar…')"
          (valueChange)="setTerm($event)"
        />

        @if (chips().length > 1) {
          <app-filter-chips
            [chips]="chips()"
            [active]="filter()"
            [ariaLabel]="tr('Tipo de resultado')"
            (select)="filter.set($event)"
          />
        }

        @if (loading()) {
          <div class="state-block"><ion-spinner [attr.aria-label]="tr('Buscando')" /></div>
        } @else if (error()) {
          <app-connection-state
            [compact]="true"
            [heading]="tr('La búsqueda necesita conexión')"
            [message]="tr('No pudimos consultar el universo de este proyecto. Reconecta y volveremos a buscar sin perder tu consulta.')"
            [showRetry]="true"
            (retry)="search()"
          >
            <p class="error">{{ tr(error()) }}</p>
          </app-connection-state>
        } @else if (!term().trim()) {
          <app-empty-state
            [heading]="tr('¿Qué quieres encontrar?')"
            [message]="tr('Escribe una palabra o una frase para buscar en toda la obra.')"
            icon="search"
            [compact]="true"
          />
        } @else if (!results().length) {
          <app-empty-state
            [heading]="tr('Sin coincidencias')"
            [message]="tr('Prueba con otro nombre, concepto o fragmento de texto.')"
            icon="search"
            [compact]="true"
          />
        } @else {
          <p class="result-count">
            {{ tr('{p0} {p1} para', {p0: (visibleCount()), p1: (visibleCount() === 1 ? tr('resultado') : tr('resultados'))}) }}<strong>{{ searchedTerm() }}</strong>
          </p>

          @for (group of groups(); track group.type) {
            <section class="result-group">
              <app-section-header
                [label]="group.title"
                [icon]="iconFor(group.type)"
                [count]="group.results.length"
              />

              <div class="result-list">
                @for (result of group.results; track result.id) {
                  <a
                    class="result-row"
                    [routerLink]="routeFor(result)"
                    [queryParams]="queryParamsFor(result)"
                    [class.is-unavailable]="!routeFor(result)"
                    [attr.aria-disabled]="!routeFor(result) || null"
                    [attr.tabindex]="routeFor(result) ? null : -1"
                  >
                    <span class="result-image" [class.has-image]="result.imageUrl">
                      @if (result.imageUrl) {
                        <img
                          [src]="result.imageUrl"
                          [alt]="tr('Imagen de {p0}', {p0: (result.title)})"
                          width="48"
                          height="48"
                          loading="lazy"
                          decoding="async"
                        />
                      } @else {
                        <app-icon [name]="iconFor(result.resultType)" size="18" />
                      }
                    </span>

                    <span class="result-copy">
                      <span class="result-meta">
                        <span>{{ resultLabel(result.resultType) }} · {{ sourceLabel(result.sourceType) }}</span>
                        <time>{{ result.updatedAt | scrDate: 'shortDate' }}</time>
                      </span>
                      <strong>{{ result.title }}</strong>
                      @if (result.snippet) {
                        <span class="result-snippet">{{ result.snippet }}</span>
                      }
                    </span>

                    @if (routeFor(result)) {
                      <app-icon name="chevron-right" size="17" />
                    } @else {
                      <span class="unavailable-label">{{ tr('Sin vista compatible') }}</span>
                    }
                  </a>
                }
              </div>
            </section>
          }

          @if (hasMore() && !loadingMore()) {
            <button type="button" class="scr-button is-secondary is-block" (click)="loadMore()">
              
              {{ tr('Mostrar más') }}
            </button>
          }

          @if (loadingMore()) {
            <div class="state-block is-short"><ion-spinner [attr.aria-label]="tr('Cargando más')" /></div>
          }
        }
      </div>
    </ion-content>
  `,
  styles: [`
    .search-page { display: grid; align-content: start; gap: var(--scr-space-4); }

    .search-input { margin-bottom: var(--scr-space-1); }

    .state-block {
      display: grid;
      place-items: center;
      min-height: 240px;
    }

    .state-block.is-short { min-height: 70px; }

    .result-count {
      margin: 0;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
    }

    .result-count strong { color: var(--scr-text-primary); }

    .result-group { display: grid; gap: var(--scr-space-2); }

    .result-list { display: grid; gap: var(--scr-space-2); }

    .result-row {
      display: grid;
      grid-template-columns: 48px minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--scr-space-3);
      padding: var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
      color: var(--scr-text-primary);
      transition:
        border-color var(--scr-duration-fast) var(--scr-ease),
        background var(--scr-duration-fast) var(--scr-ease);
    }

    .result-row:hover { border-color: var(--scr-border-strong); background: var(--scr-panel-hover); }

    .result-row.is-unavailable { cursor: default; opacity: .6; }
    .result-row.is-unavailable:hover { border-color: var(--scr-border-subtle); background: var(--scr-panel-bg); }

    .result-row > app-icon { color: var(--scr-text-muted); }

    .result-image {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-sm);
      background: var(--scr-panel-inset);
      color: var(--scr-accent-quiet);
      overflow: hidden;
    }

    .result-image img { width: 100%; height: 100%; object-fit: cover; }

    .result-copy { display: grid; gap: 2px; min-width: 0; }

    .result-meta {
      display: flex;
      justify-content: space-between;
      gap: var(--scr-space-2);
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
    }

    .result-meta > span:first-child {
      overflow: hidden;
      color: var(--scr-accent-quiet);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: .04em;
      text-overflow: ellipsis;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .result-meta time { flex: none; }

    .result-copy strong {
      overflow: hidden;
      font-size: var(--scr-type-body);
      font-weight: var(--scr-weight-semibold);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .result-snippet {
      display: -webkit-box;
      overflow: hidden;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-snug);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }

    .unavailable-label {
      max-width: 84px;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-tight);
      text-align: right;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  private readonly repository = inject(SearchRepository);

  readonly projectId: string;
  readonly term = signal('');
  readonly searchedTerm = signal('');
  readonly results = signal<GlobalSearchResult[]>([]);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly hasMore = signal(false);
  readonly error = signal('');

  /** Type filter, applied over what has been loaded. `all` shows every group. */
  readonly filter = signal('all');

  private page = 0;
  private debounce?: ReturnType<typeof setTimeout>;
  private requestRevision = 0;
  private requestAbort?: AbortController;

  /**
   * Chips are built from the loaded results, so the interface never offers a
   * filter that would come back empty. Counts describe what is on screen —
   * with `hasMore` the server may hold more, which is why "Mostrar más"
   * stays available while a filter is active.
   */
  readonly chips = computed<FilterChip[]>(() => {
    const results = this.results();
    if (!results.length) return [];

    const present = GROUP_ORDER.filter(type => results.some(result => result.resultType === type));
    return [
      { key: 'all', get label(){return uiText("Todo");}, count: results.length },
      ...present.map(type => ({
        key: type,
        label: GROUP_TITLES[type],
        count: results.filter(result => result.resultType === type).length,
      })),
    ];
  });

  readonly visibleResults = computed(() => {
    const filter = this.filter();
    if (filter === 'all') return this.results();
    return this.results().filter(result => result.resultType === filter);
  });

  readonly visibleCount = computed(() => this.visibleResults().length);

  readonly groups = computed<ResultGroup[]>(() => {
    const results = this.visibleResults();
    return GROUP_ORDER
      .map(type => ({
        type,
        title: GROUP_TITLES[type],
        results: results.filter(result => result.resultType === type),
      }))
      .filter(group => group.results.length > 0);
  });

  constructor(route: ActivatedRoute) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.term.set(route.snapshot.queryParamMap.get('q') ?? '');
  }

  ngOnInit(): void {
    if (this.term().trim()) void this.search();
  }

  ngOnDestroy(): void {
    clearTimeout(this.debounce);
    this.requestRevision += 1;
    this.requestAbort?.abort();
  }

  setTerm(value: string): void {
    this.term.set(value);
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.search(), 300);
  }

  async search(): Promise<void> {
    const revision = ++this.requestRevision;
    this.requestAbort?.abort();
    const controller = new AbortController();
    this.requestAbort = controller;
    const term = this.term().trim();
    this.page = 0;
    this.error.set('');
    this.filter.set('all');

    if (!term) {
      this.searchedTerm.set('');
      this.results.set([]);
      this.hasMore.set(false);
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    try {
      const result = await this.repository.search({
        projectId: this.projectId,
        term,
        page: 0,
        signal: controller.signal,
      });
      if (revision !== this.requestRevision) return;
      this.searchedTerm.set(term);
      this.results.set(result.items);
      this.hasMore.set(result.hasMore);
    } catch (error) {
      if (revision === this.requestRevision && !isAbortError(error)) this.error.set(humanError(error));
    } finally {
      if (revision === this.requestRevision) this.loading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    if (this.loadingMore() || !this.hasMore()) return;
    const revision = this.requestRevision;
    this.loadingMore.set(true);
    this.error.set('');

    try {
      const nextPage = this.page + 1;
      const result = await this.repository.search({
        projectId: this.projectId,
        term: this.searchedTerm(),
        page: nextPage,
        signal: this.requestAbort?.signal,
      });
      if (revision !== this.requestRevision) return;
      this.page = nextPage;
      this.results.update(items => [...items, ...result.items]);
      this.hasMore.set(result.hasMore);
    } catch (error) {
      if (revision === this.requestRevision && !isAbortError(error)) this.error.set(humanError(error));
    } finally {
      if (revision === this.requestRevision) this.loadingMore.set(false);
    }
  }

  routeFor(result: GlobalSearchResult): string[] | null {
    const route = searchResultRoute(this.projectId, result);
    return route ? [...route] : null;
  }

  queryParamsFor(result: GlobalSearchResult): Readonly<Record<string, string>> | null {
    return searchResultQueryParams(result);
  }

  resultLabel(type: GlobalSearchResultType): string {
    return RESULT_LABELS[type];
  }

  iconFor(type: GlobalSearchResultType): string {
    return RESULT_ICONS[type];
  }

  sourceLabel(type: string): string {
    return type.replaceAll('_', ' ').toLocaleLowerCase('es');
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
