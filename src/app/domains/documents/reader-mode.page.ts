import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';

import { ProjectRepository, humanError } from '../../core/services';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { READER_MEASURE_CH, ReaderPosition } from '../../shared/navigation/navigation-intent';
import { NarrativeDocument } from './document.models';

const POSITION_KEY = 'scriptoria.reader-position.v1';

/** Manuscript kinds worth reading straight through. */
const READABLE = new Set(['CHAPTER', 'SCENE', 'PAGE', 'SEQUENCE']);

/**
 * Reader Mode — "leer mi obra".
 *
 * Not the editor with its chrome hidden: a different job. Nothing here can
 * modify the manuscript, which is what lets the author read their own book
 * like a reader instead of scanning for things to fix. Pacing problems and
 * clumsy transitions are visible here precisely because the affordances to
 * correct them are gone.
 */
@Component({
  selector: 'app-reader-mode',
  standalone: true,
  imports: [RouterLink, IonContent, IonSpinner, ScriptoriaIconComponent, EmptyStateComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="reader" [class.is-immersed]="immersed()">
        <!-- Chrome fades away while reading and returns on tap or hover. -->
        <header class="reader-bar">
          <a class="reader-action" [routerLink]="['/projects', projectId]" [attr.aria-label]="tr('Salir de lectura')">
            <app-icon name="arrow-left" size="18" />
          </a>

          <div class="reader-title">
            <strong>{{ projectTitle() }}</strong>
            @if (current(); as document) {
              <small>{{ document.title }}</small>
            }
          </div>

          <button
            type="button"
            class="reader-action"
            [attr.aria-pressed]="immersed()"
            [attr.aria-label]="tr('Alternar modo inmersivo')"
            (click)="immersed.set(!immersed())"
          >
            <app-icon [name]="immersed() ? 'chevron-down' : 'maximize'" size="18" />
          </button>
        </header>

        @if (loading()) {
          <div class="reader-state"><ion-spinner [attr.aria-label]="tr('Cargando manuscrito')" /></div>
        } @else if (error(); as message) {
          <div class="reader-state">
            <app-empty-state
              [heading]="tr('No pudimos abrir la lectura')"
              [message]="message"
              icon="alert-triangle"
              [actionLabel]="tr('Reintentar')"
              (action)="load()"
            />
          </div>
        } @else if (!chapters().length) {
          <div class="reader-state">
            <app-empty-state
              [heading]="tr('Todavía no hay nada que leer')"
              [message]="tr('Cuando escribas tu primer capítulo, aparecerá aquí como un libro.')"
              asset="emptyDocuments"
              icon="book-open"
            />
          </div>
        } @else if (current(); as document) {
          <article class="reader-page">
            <p class="chapter-index">
              {{ tr('Capítulo {p0} de {p1}', {p0: (index() + 1), p1: (chapters().length)}) }}</p>

            <h1>{{ document.title }}</h1>

            <div class="chapter-ornament" aria-hidden="true">✦</div>

            @if (paragraphs().length) {
              @for (paragraph of paragraphs(); track $index) {
                <p class="prose">{{ paragraph }}</p>
              }
            } @else {
              <p class="prose is-empty">{{ tr('Este capítulo todavía está en blanco.') }}</p>
            }

            <nav class="reader-nav" [attr.aria-label]="tr('Navegación de capítulos')">
              <button type="button" class="scr-button is-secondary" [disabled]="index() === 0" (click)="go(-1)">
                <app-icon name="chevron-left" size="15" />
                
                {{ tr('Anterior') }}
              </button>

              <span class="nav-progress">{{ index() + 1 }} / {{ chapters().length }}</span>

              <button
                type="button"
                class="scr-button is-secondary"
                [disabled]="index() >= chapters().length - 1"
                (click)="go(1)"
              >
                
                {{ tr('Siguiente') }}
                <app-icon name="chevron-right" size="15" />
              </button>
            </nav>
          </article>
        }

        <!-- Reading progress across the whole work, not the current chapter. -->
        @if (chapters().length) {
          <div
            class="reader-progress"
            role="progressbar"
            [attr.aria-valuenow]="progressPercent()"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-label]="tr('Progreso de lectura')"
          >
            <span [style.width.%]="progressPercent()"></span>
          </div>
        }
      </div>
    </ion-content>
  `,
  styles: [`
    .reader {
      position: relative;
      min-height: 100%;
      padding-bottom: var(--scr-space-12);
      background: var(--scr-bg);
    }

    .reader-bar {
      position: sticky;
      top: 0;
      z-index: 5;
      display: flex;
      align-items: center;
      gap: var(--scr-space-3);
      height: calc(52px + var(--scr-safe-top));
      padding: var(--scr-safe-top) var(--scr-space-4) 0;
      background: var(--scr-topbar-bg);
      backdrop-filter: var(--scr-glass-blur);
      transition: opacity var(--scr-duration) var(--scr-ease);
    }

    .reader.is-immersed .reader-bar { opacity: 0; }
    .reader.is-immersed .reader-bar:hover,
    .reader.is-immersed .reader-bar:focus-within { opacity: 1; }

    .reader-action {
      display: grid;
      place-items: center;
      width: var(--scr-touch-target, 44px);
      height: var(--scr-touch-target, 44px);
      border: 0;
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--scr-text-secondary);
    }

    .reader-action:hover { background: var(--scr-panel-hover); color: var(--scr-text-primary); }

    .reader-title { flex: 1 1 auto; min-width: 0; text-align: center; }

    .reader-title strong {
      display: block;
      overflow: hidden;
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-semibold);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .reader-title small {
      overflow: hidden;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .reader-state { display: grid; place-items: center; min-height: 60dvh; }

    .reader-page {
      width: min(100%, calc(${READER_MEASURE_CH}ch + 2 * var(--scr-space-6)));
      margin-inline: auto;
      padding: clamp(28px, 7dvh, 72px) var(--scr-space-6) 0;
    }

    .chapter-index {
      color: var(--scr-text-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-align: center;
      text-transform: uppercase;
    }

    .reader-page h1 {
      margin-top: var(--scr-space-3);
      font-family: var(--scr-font-display);
      font-size: clamp(1.6rem, 4vw, 2.2rem);
      text-align: center;
    }

    .chapter-ornament {
      margin: var(--scr-space-5) 0 var(--scr-space-8);
      color: var(--scr-accent-quiet);
      font-size: 1rem;
      text-align: center;
      letter-spacing: .5em;
    }

    /* A reading measure and rhythm, not an editing surface. */
    .prose {
      margin-bottom: 1.15em;
      color: var(--scr-text-primary);
      font-family: var(--scr-font-reading);
      font-size: clamp(1.02rem, 1.6vw, 1.14rem);
      line-height: var(--scr-leading-reading);
      text-align: justify;
      text-wrap: pretty;
      hyphens: auto;
    }

    /* Indented continuations, like a printed book. */
    .prose + .prose { text-indent: 1.6em; margin-top: -.35em; }

    .prose.is-empty {
      color: var(--scr-text-muted);
      font-style: italic;
      text-align: center;
      text-indent: 0;
    }

    .reader-nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--scr-space-3);
      margin-top: var(--scr-space-12);
      padding-top: var(--scr-space-5);
      border-top: 1px solid var(--scr-divider);
    }

    .nav-progress {
      color: var(--scr-text-muted);
      font-size: var(--scr-type-micro);
      font-variant-numeric: tabular-nums;
    }

    .reader-progress {
      position: fixed;
      inset: auto 0 0;
      z-index: 6;
      height: 3px;
      background: var(--scr-panel-inset);
    }

    .reader-progress span {
      display: block;
      height: 100%;
      background: var(--scr-accent);
      transition: width var(--scr-duration) var(--scr-ease);
    }

    @media (max-width: 640px) {
      .reader-page { padding-inline: var(--scr-space-5); }
      .reader-nav { flex-wrap: wrap; }
      .prose { text-align: left; hyphens: none; }
      .prose + .prose { text-indent: 1.2em; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderModePage implements OnInit {
  readonly tr = uiText;

  private readonly documents = inject(DocumentRepository);
  private readonly projects = inject(ProjectRepository);
  private readonly router = inject(Router);

  readonly projectId: string;
  private readonly initialDocumentId: string | null;
  readonly loading = signal(true);
  readonly error = signal('');
  readonly projectTitle = signal('');
  readonly chapters = signal<NarrativeDocument[]>([]);
  readonly index = signal(0);
  readonly immersed = signal(false);

  readonly current = computed(() => this.chapters()[this.index()] ?? null);

  /** Paragraphs, derived from the stored plain text. Read-only by design. */
  readonly paragraphs = computed(() => {
    const text = this.current()?.plainText ?? '';
    return text.split(/\n{2,}|\n/u).map(block => block.trim()).filter(Boolean);
  });

  readonly progressPercent = computed(() => {
    const total = this.chapters().length;
    if (!total) return 0;
    return Math.round(((this.index() + 1) / total) * 100);
  });

  constructor(route: ActivatedRoute) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.initialDocumentId=route.snapshot.queryParamMap.get('documentId');
  }

  ngOnInit(): void {
    void this.load();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowRight') this.go(1);
    else if (event.key === 'ArrowLeft') this.go(-1);
    else if (event.key === 'Escape' && this.immersed()) this.immersed.set(false);
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    try {
      const [{ project }, page] = await Promise.all([
        this.projects.get(this.projectId),
        this.documents.list({ projectId: this.projectId, pageSize: 200 }),
      ]);

      this.projectTitle.set(project.title);

      const readable = page.items
        .filter(document => READABLE.has(document.documentType) && document.status !== 'TRASHED')
        .sort((first, second) => first.position - second.position);

      this.chapters.set(readable);
      const requested=readable.findIndex(document=>document.id===this.initialDocumentId);
      this.index.set(requested>=0?requested:this.restorePosition(readable));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }

  go(delta: number): void {
    const next = this.index() + delta;
    if (next < 0 || next >= this.chapters().length) return;

    this.index.set(next);
    this.persistPosition();
    // Every chapter starts at its title, the way turning a page does.
    document.querySelector('ion-content')?.scrollToTop?.(0);
  }

  /**
   * Reading position is device-local (§12-adjacent privacy): where someone is
   * in their own book is not something to sync to a server.
   */
  private persistPosition(): void {
    const document = this.current();
    if (!document) return;

    const position: ReaderPosition = {
      documentId: document.id,
      progress: this.progressPercent() / 100,
      updatedAt: new Date().toISOString(),
    };

    try {
      const all = this.readPositions();
      all[this.projectId] = position;
      localStorage.setItem(POSITION_KEY, JSON.stringify(all));
    } catch {
      /* private mode — reading simply starts from the top next time */
    }
  }

  private restorePosition(chapters: readonly NarrativeDocument[]): number {
    const saved = this.readPositions()[this.projectId];
    if (!saved) return 0;

    const index = chapters.findIndex(chapter => chapter.id === saved.documentId);
    return index >= 0 ? index : 0;
  }

  private readPositions(): Record<string, ReaderPosition> {
    try {
      const parsed = JSON.parse(localStorage.getItem(POSITION_KEY) ?? '{}');
      return parsed && typeof parsed === 'object' ? parsed as Record<string, ReaderPosition> : {};
    } catch {
      return {};
    }
  }
}
