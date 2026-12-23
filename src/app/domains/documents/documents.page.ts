import {AccessibleDialogDirective} from '../../shared/accessibility/dialog.directive';
import {localizedNumberFormat} from '../../shared/i18n/ui-locale';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  signal,
} from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  ActivatedRoute,
  Router,
  RouterLink,
} from '@angular/router';
import {
  IonContent,
  IonSpinner,
} from '@ionic/angular/standalone';
import { Subscription } from 'rxjs';

import { humanError } from '../../core/services';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { StatTileComponent } from '../../shared/design-system/primitives';
import {
  DocumentType,
  NarrativeDocument,
  WritingStatus,
} from './document.models';

type StatusFilter = WritingStatus | 'TRASHED' | 'ALL';
type ViewMode = 'LIST' | 'CARDS';
type SortMode = 'POSITION' | 'TITLE' | 'WORDS';
type SupportedDocumentView = Extract<
  DocumentType,
  'CHAPTER' | 'SCENE' | 'ACT' | 'NOTE'
>;

const STATUS_LABELS: Record<WritingStatus, string> = {
  get NOT_STARTED(){return uiText("Sin empezar");},
  get DRAFT(){return uiText("Borrador");},
  get INCOMPLETE(){return uiText("Incompleto");},
  get NEEDS_WORK(){return uiText("A mejorar");},
  get IN_REVIEW(){return uiText("En revisión");},
  get COMPLETE(){return uiText("Terminado");},
};

const NUMBER_FORMATTER = localizedNumberFormat();

@Component({
  selector: 'app-documents',
  standalone: true,
  imports: [AccessibleDialogDirective, AdvancedSectionComponent, 
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonSpinner,
    ScriptoriaIconComponent,
    VisualAssetComponent,
    StatTileComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="documents-shell">
        <div class="documents-main">
          <header class="documents-header">
            <div class="heading-group">
              <div>
                <a
                  class="back-link"
                  [routerLink]="['/projects', projectId]"
                  (click)="releaseFocus()"
                >
                  <app-icon name="chevron-left" size="15" />
                  
                  {{ tr('Proyecto') }}
                </a>

                <p class="eyebrow">{{ tr('Manuscrito estructurado') }}</p>
                <h1>{{ pageTitle() }}</h1>
                <p class="page-description">{{ pageDescription() }}</p>
              </div>
            </div>

            @if (statusFilter() !== 'TRASHED') {
              <button
                type="button"
                class="primary-button"
                (click)="openCreatePanel()"
                [disabled]="view() === 'SCENE' && chapters().length === 0"
              >
                <app-icon name="plus" size="18" />
                {{ createButtonLabel() }}
              </button>
            }
          </header>

          <scr-advanced-section [label]="tr('Cifras del manuscrito')"><section class="summary-grid" [attr.aria-label]="tr('Resumen del manuscrito')">
            <app-stat-tile
              [value]="visibleCount()"
              [label]="visibleCountLabel()"
              [icon]="view() === 'CHAPTER' ? 'book-text' : 'clapperboard'"
            />
            <app-stat-tile [value]="formatNumber(totalWords())" [label]="tr('Palabras visibles')" icon="book-open" [quiet]="true" />
            <app-stat-tile [value]="totalReadingMinutes() + ' min'" [label]="tr('Lectura estimada')" icon="timeline" [quiet]="true" />
            <app-stat-tile [value]="completionRate() + '%'" [label]="tr('Contenido terminado')" icon="sparkles" tone="success" />
          </section></scr-advanced-section>

          <section class="toolbar" [attr.aria-label]="tr('Herramientas del manuscrito')">
            <nav class="document-tabs" [attr.aria-label]="tr('Tipo de contenido')">
              <button
                type="button"
                [class.is-selected]="view() === 'CHAPTER'"
                (click)="setView('CHAPTER')"
              >
                <app-icon name="book-text" size="16" />
                
                {{ tr('Capítulos') }}
              </button>

              <button
                type="button"
                [class.is-selected]="view() === 'SCENE'"
                (click)="setView('SCENE')"
              >
                <app-icon name="clapperboard" size="16" />
                
                {{ tr('Escenas') }}
              </button>
            </nav>

            <label class="search-control">
              <app-icon name="search" size="18" />
              <input
                id="documents-search"
                name="documentsSearch"
                type="search"
                [value]="search()"
                (input)="setSearch($event)"
                [placeholder]="tr('Buscar {p0}…', {p0: (resultNounPlural())})"
                autocomplete="off"
              />
              @if (search()) {
                <button
                  type="button"
                  class="clear-search"
                  (click)="clearSearch()"
                  [attr.aria-label]="tr('Limpiar búsqueda')"
                >
                  ×
                </button>
              }
            </label>

            <label class="status-control">
              <span>{{ tr('Estado') }}</span>
              <select
                id="documents-status"
                name="documentsStatus"
                [value]="statusFilter()"
                (change)="setStatus($event)"
              >
                <option value="ALL">{{ tr('Todos') }}</option>
                <option value="NOT_STARTED">{{ tr('Sin empezar') }}</option>
                <option value="DRAFT">{{ tr('Borrador') }}</option>
                <option value="INCOMPLETE">{{ tr('Incompleto') }}</option>
                <option value="NEEDS_WORK">{{ tr('A mejorar') }}</option>
                <option value="IN_REVIEW">{{ tr('En revisión') }}</option>
                <option value="COMPLETE">{{ tr('Terminado') }}</option>
                <option value="TRASHED">{{ tr('Papelera') }}</option>
              </select>
            </label>

            <button
              type="button"
              class="toolbar-button"
              [class.is-selected]="filtersOpen()"
              (click)="toggleFilters()"
            >
              <app-icon name="settings-2" size="18" />
              
              {{ tr('Vista') }}
            </button>
          </section>

          @if (view() === 'SCENE') {
            <section class="chapter-context">
              <div>
                <p class="eyebrow">{{ tr('Capítulo contenedor') }}</p>
                <strong>
                  {{
                    chapters().length
                      ? tr('Organiza las escenas dentro de un capítulo')
                      : tr('Primero crea un capítulo')
                  }}
                </strong>
              </div>

              <label>
                <span>{{ tr('Capítulo') }}</span>
                <select
                  id="scene-parent-chapter"
                  name="sceneParentChapter"
                  [value]="parentId() ?? ''"
                  (change)="setParent($event)"
                  [disabled]="chapters().length === 0"
                >
                  @if (chapters().length === 0) {
                    <option value="">{{ tr('No hay capítulos disponibles') }}</option>
                  }
                  @for (chapter of chapters(); track chapter.id) {
                    <option [value]="chapter.id">{{ chapter.title }}</option>
                  }
                </select>
              </label>
            </section>
          }

          @if (filtersOpen()) {
            <scr-advanced-section [label]="tr('Orden y herramientas del manuscrito')"><section class="advanced-toolbar">
              <label>
                <span>{{ tr('Ordenar por') }}</span>
                <select
                  id="documents-sort"
                  name="documentsSort"
                  [value]="sortMode()"
                  (change)="setSortMode($event)"
                >
                  <option value="POSITION">{{ tr('Posición') }}</option>
                  <option value="TITLE">{{ tr('Título') }}</option>
                  <option value="WORDS">{{ tr('Palabras') }}</option>
                </select>
              </label>

              <div class="view-switch" role="group" [attr.aria-label]="tr('Cambiar vista')">
                <button
                  type="button"
                  [class.is-selected]="viewMode() === 'LIST'"
                  (click)="viewMode.set('LIST')"
                >
                  <app-icon name="layout-list" size="18" />
                  
                  {{ tr('Lista') }}
                </button>

                <button
                  type="button"
                  [class.is-selected]="viewMode() === 'CARDS'"
                  (click)="viewMode.set('CARDS')"
                >
                  <app-icon name="layout-grid" size="18" />
                  
                  {{ tr('Tarjetas') }}
                </button>
              </div>
            </section></scr-advanced-section>
          }

          @if (error()) {
            <section class="error-state" role="alert">
              <span class="error-icon"><app-icon name="alert-triangle" size="24" /></span>
              <div>
                <strong>{{ tr('No pudimos cargar el manuscrito') }}</strong>
                <p>{{ tr(error()) }}</p>
              </div>
              <button type="button" (click)="reload()">{{ tr('Reintentar') }}</button>
            </section>
          }

          @if (loading()) {
            <section class="loading-state">
              <ion-spinner name="crescent" />
              <div>
                <strong>{{ tr('Cargando {p0}', {p0: (pageTitle().toLowerCase())}) }}</strong>
                <span>{{ tr('Preparando tu manuscrito...') }}</span>
              </div>
            </section>

            <section class="documents-list skeleton-list" aria-hidden="true">
              @for (item of skeletonItems; track item) {
                <article class="document-row skeleton-row">
                  <span class="skeleton skeleton-position"></span>
                  <span class="skeleton-body">
                    <span class="skeleton skeleton-small"></span>
                    <span class="skeleton skeleton-title"></span>
                    <span class="skeleton skeleton-line"></span>
                  </span>
                </article>
              }
            </section>
          } @else if (!error() && displayedDocuments().length === 0) {
            <section class="empty-state">
              <span class="empty-symbol">
                <app-visual-asset assetKey="emptyDocuments" />
                <app-icon [name]="emptyIcon()" size="50" />
              </span>
              <p class="eyebrow">
                {{ statusFilter() === 'TRASHED' ? tr('Recuperación') : tr('Estructura narrativa') }}
              </p>
              <h2>{{ emptyTitle() }}</h2>
              <p>{{ emptyMessage() }}</p>

              <div class="empty-actions">
                @if (
                  statusFilter() !== 'TRASHED' &&
                  !search() &&
                  (view() !== 'SCENE' || chapters().length > 0)
                ) {
                  <button type="button" class="primary-button" (click)="openCreatePanel()">
                    <app-icon name="plus" size="17" />
                    {{ createButtonLabel() }}
                  </button>
                }

                @if (search()) {
                  <button type="button" class="secondary-button" (click)="clearSearch()">
                    
                    {{ tr('Limpiar búsqueda') }}
                  </button>
                }

                @if (statusFilter() === 'TRASHED' && !search()) {
                  <button type="button" class="secondary-button" (click)="showAllStatuses()">
                    
                    {{ tr('Volver al manuscrito') }}
                  </button>
                }

                @if (view() === 'SCENE' && chapters().length === 0) {
                  <button type="button" class="primary-button" (click)="setView('CHAPTER')">
                    <app-icon name="book-text" size="17" />
                    
                    {{ tr('Crear un capítulo primero') }}
                  </button>
                }
              </div>
            </section>
          } @else if (viewMode() === 'LIST') {
            <section class="documents-list" [attr.aria-label]="tr('Contenido del manuscrito')">
              @for (
                document of displayedDocuments();
                track document.id;
                let index = $index
              ) {
                <article class="document-row">
                  <a
                    class="document-main"
                    [routerLink]="['/projects', projectId, 'documents', document.id]"
                    (click)="releaseFocus()"
                  >
                    <span class="document-position">{{ index + 1 }}</span>

                    <span class="document-copy">
                      <span class="document-heading">
                        <span class="status-badge" [ngClass]="statusClass(document.writingStatus)">
                          {{ statusLabel(document.writingStatus) }}
                        </span>
                        <strong>{{ document.title }}</strong>
                      </span>

                      @if (document.summary) {
                        <p>{{ document.summary }}</p>
                      } @else {
                        <p class="muted-copy">{{ tr('Sin resumen. Ábrelo para comenzar a desarrollarlo.') }}</p>
                      }

                      <span class="document-metrics">
                        <span><app-icon name="book-open" size="14" />{{ tr('{p0} palabras', {p0: (formatNumber(document.wordCount))}) }}</span>
                        <span><app-icon name="timeline" size="14" />{{ tr('{p0} min', {p0: readingMinutes(document)}) }}</span>
                      </span>
                    </span>
                  </a>

                  @if (canReorder()) {
                    <div class="row-actions">
                      <button
                        type="button"
                        (click)="move(index, -1)"
                        [disabled]="index === 0 || reordering()"
                        [attr.aria-label]="tr('Mover hacia arriba')"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        (click)="move(index, 1)"
                        [disabled]="index === displayedDocuments().length - 1 || reordering()"
                        [attr.aria-label]="tr('Mover hacia abajo')"
                      >
                        ↓
                      </button>
                    </div>
                  }

                  @if (statusFilter() === 'TRASHED') {
                    <button
                      type="button"
                      class="restore-button"
                      (click)="restore(document)"
                      [disabled]="restoring() === document.id"
                    >
                      <app-icon name="archive-restore" size="16" />
                      {{ restoring() === document.id ? tr('Restaurando...') : tr('Restaurar') }}
                    </button>
                  }
                </article>
              }
            </section>
          } @else {
            <section class="documents-grid" [attr.aria-label]="tr('Contenido del manuscrito')">
              @for (
                document of displayedDocuments();
                track document.id;
                let index = $index
              ) {
                <article class="document-card">
                  <a
                    class="document-card-main"
                    [routerLink]="['/projects', projectId, 'documents', document.id]"
                    (click)="releaseFocus()"
                  >
                    <span class="card-topline">
                      <span class="card-number">{{ index + 1 }}</span>
                      <span class="status-badge" [ngClass]="statusClass(document.writingStatus)">
                        {{ statusLabel(document.writingStatus) }}
                      </span>
                    </span>

                    <strong [style.view-transition-name]="'doc-title-' + document.id">{{ document.title }}</strong>

                    @if (document.summary) {
                      <p>{{ document.summary }}</p>
                    } @else {
                      <p class="muted-copy">{{ tr('Sin resumen. Ábrelo para comenzar a desarrollarlo.') }}</p>
                    }

                    <span class="card-metrics">
                      <span>{{ tr('{p0} palabras', {p0: (formatNumber(document.wordCount))}) }}</span>
                      <span>{{ tr('{p0} min', {p0: readingMinutes(document)}) }}</span>
                    </span>

                    <span class="open-label">
                      {{ tr('Abrir {p0}', {p0: (resultNounSingular())}) }}<span>→</span>
                    </span>
                  </a>

                  @if (canReorder() || statusFilter() === 'TRASHED') {
                    <footer class="card-footer">
                      @if (canReorder()) {
                        <button
                          type="button"
                          (click)="move(index, -1)"
                          [disabled]="index === 0 || reordering()"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          (click)="move(index, 1)"
                          [disabled]="index === displayedDocuments().length - 1 || reordering()"
                        >
                          ↓
                        </button>
                      }

                      @if (statusFilter() === 'TRASHED') {
                        <button
                          type="button"
                          class="restore-card-button"
                          (click)="restore(document)"
                          [disabled]="restoring() === document.id"
                        >
                          <app-icon name="archive-restore" size="15" />
                          {{ restoring() === document.id ? tr('Restaurando...') : tr('Restaurar') }}
                        </button>
                      }
                    </footer>
                  }
                </article>
              }
            </section>
          }

          @if (!loading() && !error() && displayedDocuments().length > 0) {
            <footer class="results-footer">
              <span>
                {{ tr('{p0} {p1} visibles', {p0: (displayedDocuments().length), p1: (displayedDocuments().length === 1
                    ? resultNounSingular()
                    : resultNounPlural())}) }}</span>

              @if (hasMore()) {
                <button
                  type="button"
                  class="load-more-button"
                  (click)="loadMore()"
                  [disabled]="loadingMore()"
                >
                  @if (loadingMore()) {
                    <ion-spinner name="crescent" />
                    
                    {{ tr('Cargando...') }}
                  } @else {
                    
                    {{ tr('Mostrar más') }}
                  }
                </button>
              }
            </footer>
          }
        </div>
      </div>

      @if (creating()) {
        <div class="create-backdrop" (click)="cancel()"></div>

        <section
          class="create-panel"
          role="dialog"
          aria-modal="true" scrDialog (scrDialogDismiss)="cancel()" [scrDialogBusy]="saving()"
          aria-labelledby="create-document-title"
        >
          <header class="create-panel-header">
            <div>
              <p class="eyebrow">{{ tr('Creación rápida') }}</p>
              <h2 id="create-document-title">{{ createPanelTitle() }}</h2>
              <p>{{ createPanelDescription() }}</p>
            </div>

            <button
              type="button"
              class="close-panel"
              (click)="cancel()"
              [attr.aria-label]="tr('Cerrar creación')"
            >
              ×
            </button>
          </header>

          <form [formGroup]="form" (ngSubmit)="create()">
            <label>
              <span>{{ tr('Título') }}</span>
              <input
                id="document-title"
                name="documentTitle"
                formControlName="title"
                required [attr.aria-invalid]="form.controls.title.touched && form.controls.title.invalid"
                [attr.aria-describedby]="form.controls.title.touched && form.controls.title.invalid ? 'create-title-error' : null"
                maxlength="160"
                autocomplete="off"
                [placeholder]="tr('Título · {p0}', {p0: (resultNounSingular())})"
              />
              @if (
                form.controls.title.touched &&
                form.controls.title.hasError('required')
              ) {
                <small id="create-title-error" class="field-error" role="alert">{{ tr('El título es obligatorio.') }}</small>
              }
            </label>

            <label>
              <span>{{ tr('Resumen opcional') }}</span>
              <textarea
                id="document-summary"
                name="documentSummary"
                formControlName="summary"
                maxlength="1200"
                rows="6"
                [placeholder]="
                  view() === 'CHAPTER'
                    ? tr('¿Qué sucede en este capítulo?')
                    : tr('¿Cuál es el objetivo narrativo de esta escena?')
                "
              ></textarea>
              <small class="character-count">{{ form.controls.summary.value.length }}/1200</small>
            </label>

            @if (view() === 'SCENE') {
              <label>
                <span>{{ tr('Capítulo') }}</span>
                <select
                  id="document-parent"
                  name="documentParent"
                  formControlName="parentId"
                >
                  <option value="">{{ tr('Selecciona un capítulo') }}</option>
                  @for (chapter of chapters(); track chapter.id) {
                    <option [value]="chapter.id">{{ chapter.title }}</option>
                  }
                </select>
              </label>
            }

            @if (error()) {
              <p class="form-error" role="alert">{{ tr(error()) }}</p>
            }

            <footer class="create-panel-actions">
              <button type="button" class="secondary-button" (click)="cancel()">
                
                {{ tr('Cancelar') }}
              </button>

              <button
                type="submit"
                class="primary-button"
                [disabled]="
                  form.controls.title.invalid ||
                  saving() ||
                  (view() === 'SCENE' && !selectedCreateParent())
                "
              >
                @if (saving()) {
                  <ion-spinner name="crescent" />
                  
                  {{ tr('Creando...') }}
                } @else {
                  <app-icon name="plus" size="17" />
                  {{ createButtonLabel() }}
                }
              </button>
            </footer>
          </form>
        </section>
      }
    </ion-content>
  `,
  styles: [`
    :host {
      --page-bg: transparent;
      --panel: var(--scr-panel-bg, var(--scr-surface, #24212b));
      --panel-soft: var(--scr-panel-soft, var(--scr-surface-soft, #302b3b));
      --text: var(--scr-text-primary, var(--ion-text-color, #f5f0fa));
      --muted: var(--scr-text-secondary, var(--scr-muted, #b9b1c2));
      --border: var(--scr-border-soft, var(--scr-border, #40394c));
      --border-strong: var(--scr-border-strong, color-mix(in srgb, var(--scr-primary, #8a63ff) 42%, var(--border)));
      --accent: var(--scr-primary, #8a63ff);
      --accent-soft: var(--scr-primary-dark, #b4a4ff);
      --danger: var(--scr-danger, #d95169);
      --success: var(--scr-success, #4fac7a);
      --warning: var(--scr-warning);

      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
      overflow: hidden;
      color: var(--text);
      background: var(--page-bg);
    }

    :host.ion-page {
      flex-direction: column !important;
    }

    ion-content {
      flex: 1 1 auto;
      width: 100%;
      height: 100%;
      min-height: 0;
      --background: var(--page-bg);
    }

    button,
    input,
    textarea,
    select {
      font: inherit;
    }

    button,
    a {
      -webkit-tap-highlight-color: transparent;
    }

    .documents-shell {
      width: 100%;
      min-height: 100%;
      display: flex;
      background: var(--page-bg);
    }

    .documents-main {
      flex: 1 1 auto;
      min-width: 0;
      min-height: 100%;
      padding:
        max(25px, env(safe-area-inset-top))
        clamp(20px, 3.5vw, 54px)
        max(38px, env(safe-area-inset-bottom));
    }

    .documents-header,
    .summary-grid,
    .toolbar,
    .chapter-context,
    .advanced-toolbar,
    .documents-list,
    .documents-grid,
    .results-footer,
    .error-state,
    .loading-state {
      max-width: 1400px;
      margin-inline: auto;
    }

    .documents-header {
      padding-bottom: 24px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 24px;
    }

    .heading-group {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }

    .mobile-menu {
      display: none;
      width: 42px;
      height: 42px;
      place-items: center;
      flex: none;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel);
      color: var(--text);
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      margin-bottom: 24px;
      color: var(--accent-soft);
      text-decoration: none;
      font-size: var(--scr-type-small);
    }

    .eyebrow {
      margin: 0;
      color: var(--accent-soft);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
      letter-spacing: 0;
      text-transform: uppercase;
    }

    .documents-header h1 {
      margin: 7px 0 5px;
      font-family: var(--scr-font-editorial);
      font-size: var(--scr-type-display-lg);
      font-weight: var(--scr-weight-medium);
      line-height: .98;
      letter-spacing: 0;
    }

    .page-description {
      margin: 14px 0 0;
      color: var(--muted);
      font-size: var(--scr-type-body);
    }

    .primary-button,
    .secondary-button {
      min-height: 47px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 9px;
      padding: 0 18px;
      border-radius: var(--scr-radius-md);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
    }

    .primary-button {
      border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
      background: var(--scr-accent);
      color: var(--scr-text-on-accent);
      box-shadow: var(--scr-inset-rule), var(--scr-contact-shadow);
    }

    .secondary-button {
      border: 1px solid var(--border);
      background: var(--panel-soft);
      color: var(--text);
    }

    .summary-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-top: 30px;
      margin-bottom: 16px;
    }






    .toolbar {
      display: grid;
      grid-template-columns: auto minmax(220px, 1fr) 190px auto;
      align-items: end;
      gap: 12px;
      padding: 13px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel);
    }

    .document-tabs,
    .view-switch {
      display: flex;
      gap: 5px;
    }

    .document-tabs button,
    .toolbar-button,
    .view-switch button {
      min-height: 42px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 0 14px;
      border: 1px solid transparent;
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--muted);
      white-space: nowrap;
      cursor: pointer;
    }

    .document-tabs button.is-selected,
    .toolbar-button.is-selected,
    .view-switch button.is-selected {
      border-color: color-mix(in srgb, var(--accent) 38%, transparent);
      background: color-mix(in srgb, var(--accent) 13%, var(--panel));
      color: var(--accent-soft);
    }

    .search-control {
      min-height: 44px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 0 13px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel-soft);
      color: var(--muted);
    }

    .search-control:focus-within {
      border-color: var(--border-strong);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent);
    }

    .search-control input {
      min-width: 0;
      flex: 1;
      min-height: 42px;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text);
    }

    .clear-search {
      width: 27px;
      height: 27px;
      border: 0;
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }

    .status-control,
    .advanced-toolbar label,
    .chapter-context label {
      display: grid;
      gap: 6px;
    }

    .status-control > span,
    .advanced-toolbar label > span,
    .chapter-context label > span {
      color: var(--muted);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
    }

    select {
      width: 100%;
      min-height: 42px;
      padding: 0 11px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-sm);
      background: var(--panel-soft);
      color: var(--text);
    }

    .chapter-context {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(250px, 380px);
      align-items: center;
      gap: 18px;
      margin-top: 11px;
      padding: 16px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel);
    }

    .chapter-context > div {
      display: grid;
      gap: 5px;
    }

    .advanced-toolbar {
      display: flex;
      align-items: end;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 10px;
      padding: 13px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel);
    }

    .advanced-toolbar label {
      min-width: 190px;
    }

    .error-state,
    .loading-state {
      display: flex;
      align-items: center;
      gap: 13px;
      margin-top: 17px;
      padding: 17px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel);
    }

    .error-state {
      border-color: color-mix(in srgb, var(--danger) 32%, var(--border));
    }

    .error-icon {
      width: 43px;
      height: 43px;
      display: grid;
      place-items: center;
      flex: none;
      border-radius: 50%;
      background: color-mix(in srgb, var(--danger) 12%, var(--panel));
      color: var(--danger);
    }

    .error-state > div {
      min-width: 0;
      flex: 1;
    }

    .error-state p {
      margin: 4px 0 0;
      color: var(--muted);
    }

    .error-state button {
      min-height: 38px;
      padding: 0 14px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-sm);
      background: var(--panel-soft);
      color: var(--text);
      cursor: pointer;
    }

    .loading-state {
      justify-content: center;
      margin-top: 23px;
    }

    .loading-state ion-spinner {
      color: var(--accent);
    }

    .loading-state > div {
      display: grid;
      gap: 3px;
    }

    .loading-state span {
      color: var(--muted);
      font-size: var(--scr-type-micro);
    }

    .documents-list {
      display: grid;
      gap: 10px;
      margin-top: 17px;
    }

    .document-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel);
      transition: transform 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
    }

    .document-row:hover,
    .document-card:hover {
      transform: translateY(-2px);
      border-color: var(--border-strong);
      box-shadow: 0 14px 28px color-mix(in srgb, #000 16%, transparent);
    }

    .document-main {
      min-width: 0;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 15px;
      padding: 16px;
      color: var(--text);
      text-decoration: none;
    }

    .document-position,
    .card-number {
      width: 42px;
      height: 42px;
      display: grid;
      place-items: center;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel-soft);
      font-weight: var(--scr-weight-bold);
    }

    .document-copy {
      min-width: 0;
      display: grid;
      gap: 7px;
    }

    .document-heading {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .document-heading strong {
      overflow: hidden;
      font-family: var(--scr-font-editorial);
      font-size: 1.2rem;
      font-weight: var(--scr-weight-medium);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .status-badge {
      display: inline-flex;
      align-items: center;
      flex: none;
      min-height: 24px;
      padding: 0 9px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--panel-soft);
      color: var(--accent-soft);
      font-size: var(--scr-type-nano);
      font-weight: var(--scr-weight-bold);
      letter-spacing: 0;
      text-transform: uppercase;
    }

    .status-complete {
      color: var(--success);
      border-color: color-mix(in srgb, var(--success) 36%, var(--border));
    }

    .status-needs_work,
    .status-in_review {
      color: var(--warning);
      border-color: color-mix(in srgb, var(--warning) 40%, var(--border));
    }

    .status-incomplete {
      color: var(--danger);
      border-color: color-mix(in srgb, var(--danger) 35%, var(--border));
    }

    .status-trashed {
      color: var(--danger);
      border-color: color-mix(in srgb, var(--danger) 35%, var(--border));
    }

    .document-copy p {
      overflow: hidden;
      margin: 0;
      color: var(--muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .muted-copy {
      opacity: .72;
    }

    .document-metrics {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      color: var(--muted);
      font-size: var(--scr-type-eyebrow);
    }

    .document-metrics span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .row-actions {
      display: grid;
      grid-template-rows: 1fr 1fr;
    }

    .row-actions button {
      min-width: 52px;
      border: 0;
      border-left: 1px solid var(--border);
      background: var(--panel-soft);
      color: var(--accent-soft);
      cursor: pointer;
    }

    .row-actions button + button {
      border-top: 1px solid var(--border);
    }

    .restore-button {
      min-width: 128px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      border: 0;
      border-left: 1px solid var(--border);
      background: color-mix(in srgb, var(--success) 8%, var(--panel));
      color: var(--success);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
    }

    .documents-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(255px, 1fr));
      gap: 13px;
      margin-top: 17px;
    }

    .document-card {
      min-width: 0;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      background: var(--panel);
      transition: transform 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
    }

    .document-card-main {
      min-height: 250px;
      display: flex;
      flex-direction: column;
      gap: 13px;
      padding: 17px;
      color: var(--text);
      text-decoration: none;
    }

    .card-topline {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 9px;
    }

    .document-card-main > strong {
      font-family: var(--scr-font-editorial);
      font-size: 1.35rem;
      font-weight: var(--scr-weight-medium);
    }

    .document-card-main > p {
      min-height: 59px;
      display: -webkit-box;
      overflow: hidden;
      margin: 0;
      color: var(--muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-relaxed);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
    }

    .card-metrics {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      color: var(--muted);
      font-size: var(--scr-type-eyebrow);
    }

    .card-metrics span {
      padding: 6px 8px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-sm);
      background: var(--panel-soft);
    }

    .open-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 9px;
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid var(--border);
      color: var(--accent-soft);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
    }

    .card-footer {
      display: flex;
      min-height: 43px;
      border-top: 1px solid var(--border);
    }

    .card-footer button {
      flex: 1;
      border: 0;
      background: var(--panel-soft);
      color: var(--accent-soft);
      cursor: pointer;
    }

    .card-footer button + button {
      border-left: 1px solid var(--border);
    }

    .restore-card-button {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      color: var(--success) !important;
    }

    .empty-state {
      max-width: 820px;
      min-height: 390px;
      display: grid;
      place-content: center;
      justify-items: center;
      gap: 11px;
      margin: 24px auto 0;
      padding: 34px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-lg);
      background:
        radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 35%),
        var(--panel);
      text-align: center;
    }

    .empty-symbol {
      position: relative;
      overflow: hidden;
      width: 96px;
      height: 96px;
      display: grid;
      place-items: center;
      margin-bottom: 5px;
      border: 1px solid color-mix(in srgb, var(--accent) 24%, transparent);
      border-radius: var(--scr-radius-lg);
      background: color-mix(in srgb, var(--accent) 9%, var(--panel));
      color: var(--accent-soft);
    }

    .empty-symbol app-icon {
      position: relative;
      z-index: 1;
      filter: drop-shadow(0 4px 14px rgb(0 0 0 / 42%));
    }

    .empty-state h2 {
      margin: 3px 0;
      font-family: var(--scr-font-editorial);
      font-size: var(--scr-type-display-md);
      font-weight: var(--scr-weight-medium);
    }

    .empty-state > p:not(.eyebrow) {
      max-width: 480px;
      margin: 0;
      color: var(--muted);
      line-height: var(--scr-leading-relaxed);
    }

    .empty-actions {
      display: flex;
      justify-content: center;
      gap: 10px;
      margin-top: 13px;
    }

    .results-footer {
      min-height: 68px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-top: 12px;
      color: var(--muted);
      font-size: var(--scr-type-micro);
    }

    .load-more-button {
      min-height: 42px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0 16px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-sm);
      background: var(--panel);
      color: var(--text);
      cursor: pointer;
    }

    .load-more-button ion-spinner {
      width: 17px;
      height: 17px;
      color: var(--accent);
    }

    .skeleton-row {
      min-height: 105px;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 15px;
      padding: 16px;
      pointer-events: none;
    }

    .skeleton {
      display: block;
      overflow: hidden;
      border-radius: var(--scr-radius-sm);
      background: linear-gradient(
        90deg,
        var(--panel-soft),
        color-mix(in srgb, var(--panel-soft) 75%, var(--accent) 8%),
        var(--panel-soft)
      );
      background-size: 200% 100%;
      animation: shimmer 1.25s linear infinite;
    }

    .skeleton-position {
      width: 42px;
      height: 42px;
      border-radius: var(--scr-radius-md);
    }

    .skeleton-body {
      display: grid;
      align-content: center;
      gap: 9px;
    }

    .skeleton-small {
      width: 74px;
      height: 12px;
    }

    .skeleton-title {
      width: 44%;
      height: 19px;
    }

    .skeleton-line {
      width: 68%;
      height: 12px;
    }

    .create-backdrop {
      position: fixed;
      inset: 0;
      z-index: 190;
      background: var(--scr-overlay);
      backdrop-filter: var(--scr-glass-blur-soft);
    }

    .create-panel {
      position: fixed;
      z-index: 200;
      top: 0;
      right: 0;
      width: min(100%, 500px);
      height: 100%;
      max-height: 100dvh;
      overflow-y: auto;
      padding:
        max(24px, env(safe-area-inset-top))
        25px
        max(28px, env(safe-area-inset-bottom));
      border-left: 1px solid var(--border-strong);
      background: var(--panel);
      box-shadow: -24px 0 60px rgba(0, 0, 0, .34);
      animation: panel-in 180ms ease-out;
    }

    .create-panel-header {
      display: flex;
      align-items: flex-start;
      gap: 18px;
      margin-bottom: 25px;
    }

    .create-panel-header > div {
      flex: 1;
    }

    .create-panel-header h2 {
      margin: 7px 0 4px;
      font-family: var(--scr-font-editorial);
      font-size: 2rem;
      font-weight: var(--scr-weight-medium);
    }

    .create-panel-header p:last-child {
      margin: 0;
      color: var(--muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
    }

    .close-panel {
      width: 38px;
      height: 38px;
      display: grid;
      place-items: center;
      flex: none;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-sm);
      background: var(--panel-soft);
      color: var(--muted);
      font-size: 1.35rem;
      cursor: pointer;
    }

    .create-panel form {
      display: grid;
      gap: 18px;
    }

    .create-panel label {
      position: relative;
      display: grid;
      gap: 8px;
      color: var(--text);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
    }

    .create-panel input,
    .create-panel textarea,
    .create-panel select {
      width: 100%;
      min-height: 49px;
      padding: 13px 14px;
      border: 1px solid var(--border);
      border-radius: var(--scr-radius-md);
      outline: 0;
      background: var(--panel-soft);
      color: var(--text);
      resize: vertical;
    }

    .create-panel input:focus,
    .create-panel textarea:focus,
    .create-panel select:focus {
      border-color: var(--border-strong);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent);
    }

    .create-panel textarea {
      min-height: 140px;
      padding-bottom: 27px;
    }

    .character-count {
      position: absolute;
      right: 12px;
      bottom: 9px;
      color: var(--muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-medium);
    }

    .field-error,
    .form-error {
      color: var(--danger);
    }

    .form-error {
      margin: 0;
      padding: 11px;
      border: 1px solid color-mix(in srgb, var(--danger) 25%, transparent);
      border-radius: var(--scr-radius-sm);
      background: color-mix(in srgb, var(--danger) 8%, var(--panel));
    }

    .create-panel-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 5px;
    }

    button:disabled {
      opacity: .5;
      cursor: not-allowed;
    }

    .primary-button ion-spinner {
      width: 18px;
      height: 18px;
      color: var(--scr-text-on-accent);
    }

    @keyframes shimmer {
      to {
        background-position: -200% 0;
      }
    }

    @keyframes panel-in {
      from {
        transform: translateX(30px);
        opacity: 0;
      }

      to {
        transform: translateX(0);
        opacity: 1;
      }
    }

    @media (max-width: 1180px) {
      .toolbar {
        grid-template-columns: 1fr auto;
      }

      .document-tabs,
      .search-control {
        grid-column: 1 / -1;
      }

      .summary-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 820px) {
      .mobile-menu {
        display: grid;
      }

      .documents-main {
        width: 100%;
        padding-inline: 17px;
      }

      .chapter-context {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 580px) {
      .documents-header {
        align-items: stretch;
        flex-direction: column;
      }

      .primary-button {
        width: 100%;
      }

      .summary-grid {
        grid-template-columns: 1fr 1fr;
      }



      .toolbar {
        grid-template-columns: 1fr;
      }

      .document-tabs,
      .search-control,
      .status-control,
      .toolbar-button {
        width: 100%;
        grid-column: auto;
      }

      .advanced-toolbar {
        align-items: stretch;
        flex-direction: column;
      }

      .advanced-toolbar label {
        width: 100%;
        min-width: 0;
      }

      .view-switch {
        width: 100%;
      }

      .view-switch button {
        flex: 1;
      }

      .document-row {
        grid-template-columns: 1fr;
      }

      .document-main {
        grid-template-columns: 39px minmax(0, 1fr);
        padding: 14px;
      }

      .document-position {
        width: 39px;
        height: 39px;
      }

      .document-heading {
        align-items: flex-start;
        flex-direction: column;
      }

      .document-copy p {
        white-space: normal;
      }

      .row-actions {
        grid-template-columns: 1fr 1fr;
        grid-template-rows: auto;
        border-top: 1px solid var(--border);
      }

      .row-actions button {
        min-height: 42px;
        border-left: 0;
      }

      .row-actions button + button {
        border-top: 0;
        border-left: 1px solid var(--border);
      }

      .restore-button {
        min-height: 43px;
        border-top: 1px solid var(--border);
        border-left: 0;
      }

      .documents-grid {
        grid-template-columns: 1fr;
      }

      .empty-state {
        min-height: 340px;
        padding: 24px 18px;
      }

      .empty-actions,
      .results-footer {
        width: 100%;
        align-items: stretch;
        flex-direction: column;
      }

      .empty-actions button,
      .load-more-button {
        width: 100%;
      }

      .create-panel {
        width: 100%;
      }
    }

    @media (max-width: 380px) {
      .summary-grid {
        grid-template-columns: 1fr;
      }

      .document-tabs button {
        flex: 1;
        padding-inline: 9px;
      }

      .create-panel-actions {
        grid-template-columns: 1fr;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *,
      *::before,
      *::after {
        scroll-behavior: auto !important;
        animation-duration: .01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: .01ms !important;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentsPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;

  readonly view = signal<SupportedDocumentView>('CHAPTER');
  readonly parentId = signal<string | null>(null);
  readonly chapters = signal<NarrativeDocument[]>([]);
  readonly documents = signal<NarrativeDocument[]>([]);
  readonly creating = signal(false);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly saving = signal(false);
  readonly reordering = signal(false);
  readonly restoring = signal('');
  readonly statusFilter = signal<StatusFilter>('ALL');
  readonly search = signal('');
  readonly hasMore = signal(false);
  readonly error = signal('');
  readonly filtersOpen = signal(false);
  readonly viewMode = signal<ViewMode>('LIST');
  readonly sortMode = signal<SortMode>('POSITION');

  readonly skeletonItems = [1, 2, 3, 4];

  readonly displayedDocuments = computed(() => {
    const items = [...this.documents()];

    if (this.sortMode() === 'TITLE') {
      items.sort((first, second) =>
        first.title.localeCompare(second.title, 'es', {
          sensitivity: 'base',
        }),
      );
    }

    if (this.sortMode() === 'WORDS') {
      items.sort(
        (first, second) =>
          second.wordCount - first.wordCount,
      );
    }

    return items;
  });

  readonly visibleCount = computed(
    () => this.displayedDocuments().length,
  );

  readonly totalWords = computed(
    () =>
      this.displayedDocuments().reduce(
        (total, document) =>
          total + Math.max(0, document.wordCount),
        0,
      ),
  );

  /**
   * Minutos de lectura siempre finitos. Las filas heredadas o recién migradas
   * pueden traer el campo nulo, y eso se mostraba como «NaN min» (A-02).
   */
  readingMinutes(document: { estimatedReadingMinutes?: number | null; wordCount?: number | null }): number {
    const stored = document.estimatedReadingMinutes == null ? NaN : Number(document.estimatedReadingMinutes);
    if (Number.isFinite(stored) && stored > 0) return Math.round(stored);
    const words = Number(document.wordCount);
    return Number.isFinite(words) && words > 0 ? Math.max(1, Math.ceil(words / 230)) : 0;
  }
  readonly totalReadingMinutes = computed(
    () =>
      this.displayedDocuments().reduce(
        (total, document) =>
          total +
          this.readingMinutes(document),
        0,
      ),
  );

  readonly completedCount = computed(
    () =>
      this.displayedDocuments().filter(
        document => document.writingStatus === 'COMPLETE',
      ).length,
  );

  readonly completionRate = computed(() => {
    const total = this.visibleCount();
    return total === 0
      ? 0
      : Math.round((this.completedCount() / total) * 100);
  });

  readonly form;

  private page = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private request = 0;
  private routeTransition = 0;
  private routeStateInitialized = false;
  private destroyed = false;
  private readonly subscriptions = new Subscription();

  constructor(
    private readonly route: ActivatedRoute,
    fb: FormBuilder,
    private readonly repository: DocumentRepository,
    private readonly router: Router,
  ) {
    this.projectId =
      route.snapshot.paramMap.get('projectId') ?? '';

    this.form = fb.nonNullable.group({
      title: [
        '',
        [
          Validators.required,
          Validators.maxLength(160),
        ],
      ],
      summary: [
        '',
        Validators.maxLength(1200),
      ],
      parentId: [''],
    });
  }

  ngOnInit(): void {
    void this.initialize();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.timer);
    this.subscriptions.unsubscribe();
    this.routeTransition++;
    this.request++;
  }

  async setView(
    view: SupportedDocumentView,
  ): Promise<void> {
    if (
      view === this.view() &&
      this.route.snapshot.queryParamMap.get('view') === view
    ) {
      return;
    }

    this.releaseFocus();

    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setParent(event: Event): void {
    const value =
      (event.target as HTMLSelectElement).value;

    this.parentId.set(value || null);
    this.form.patchValue({ parentId: value });
    void this.reload();
  }

  setSearch(event: Event): void {
    this.search.set(
      (event.target as HTMLInputElement).value,
    );

    clearTimeout(this.timer);

    this.timer = setTimeout(
      () => void this.reload(),
      300,
    );
  }

  clearSearch(): void {
    if (!this.search()) {
      return;
    }

    this.search.set('');
    clearTimeout(this.timer);
    void this.reload();
  }

  setStatus(event: Event): void {
    this.statusFilter.set((event.target as HTMLSelectElement).value as StatusFilter);

    void this.reload();
  }

  showAllStatuses(): void {
    this.statusFilter.set('ALL');
    void this.reload();
  }

  setSortMode(event: Event): void {
    this.sortMode.set((event.target as HTMLSelectElement).value as SortMode);
  }

  toggleFilters(): void {
    this.filtersOpen.update(value => !value);
  }

  openCreatePanel(): void {
    if (
      this.statusFilter() === 'TRASHED' ||
      (
        this.view() === 'SCENE' &&
        this.chapters().length === 0
      )
    ) {
      return;
    }

    this.error.set('');

    if (this.view() === 'SCENE') {
      this.form.patchValue({
        parentId: this.parentId() ?? '',
      });
    }

    this.creating.set(true);
    this.releaseFocus();
  }

  cancel(): void {
    if(this.saving())return;
    this.creating.set(false);
    this.form.reset({
      title: '',
      summary: '',
      parentId:
        this.view() === 'SCENE'
          ? this.parentId() ?? ''
          : '',
    });
    this.error.set('');
  }

  async reload(): Promise<void> {
    const version = ++this.request;

    this.loadingMore.set(false);
    this.loading.set(true);
    this.error.set('');

    if (
      !this.projectId ||
      (
        this.view() === 'SCENE' &&
        !this.parentId()
      )
    ) {
      this.documents.set([]);
      this.hasMore.set(false);
      this.loading.set(false);
      return;
    }

    try {
      const result =
        await this.repository.list(this.query(0));

      if (version !== this.request) {
        return;
      }

      this.page = 0;
      this.documents.set(result.items);
      this.hasMore.set(result.hasMore);
    } catch (error) {
      if (version === this.request) {
        this.error.set(humanError(error));
      }
    } finally {
      if (version === this.request) {
        this.loading.set(false);
      }
    }
  }

  async loadMore(): Promise<void> {
    if (this.loadingMore() || !this.hasMore()) {
      return;
    }

    const version = this.request;
    this.loadingMore.set(true);
    this.error.set('');

    const next = this.page + 1;

    try {
      const result =
        await this.repository.list(this.query(next));

      if (version !== this.request) {
        return;
      }

      this.page = next;
      this.documents.update(
        items => [...items, ...result.items],
      );
      this.hasMore.set(result.hasMore);
    } catch (error) {
      if (version === this.request) {
        this.error.set(humanError(error));
      }
    } finally {
      if (version === this.request) {
        this.loadingMore.set(false);
      }
    }
  }

  async create(): Promise<void> {
    this.form.markAllAsTouched();

    if (
      this.saving() ||
      this.form.controls.title.invalid
    ) {
      return;
    }

    const value = this.form.getRawValue();

    const parent =
      this.view() === 'SCENE'
        ? value.parentId || this.parentId()
        : null;

    if (this.view() === 'SCENE' && !parent) {
      return;
    }

    this.saving.set(true);
    this.error.set('');

    try {
      const document =
        await this.repository.create({
          projectId: this.projectId,
          parentId: parent,
          documentType: this.view(),
          title: value.title.trim(),
          summary: value.summary.trim(),
          metadata:
            this.view() === 'SCENE'
              ? {
                  objective: '',
                  conflict: '',
                  outcome: '',
                  emotions: [],
                  clues: [],
                  consequences: [],
                }
              : {},
        });

      this.form.reset({
        title: '',
        summary: '',
        parentId:
          this.view() === 'SCENE'
            ? this.parentId() ?? ''
            : '',
      });

      this.creating.set(false);
      this.releaseFocus();

      await this.router.navigate([
        '/projects',
        this.projectId,
        'documents',
        document.id,
      ]);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.saving.set(false);
    }
  }

  async move(
    index: number,
    direction: -1 | 1,
  ): Promise<void> {
    const target = index + direction;

    if (
      target < 0 ||
      target >= this.documents().length ||
      !this.canReorder()
    ) {
      return;
    }

    const previous = this.documents();
    const next = [...previous];

    [next[index], next[target]] = [
      next[target],
      next[index],
    ];

    this.documents.set(next);
    this.reordering.set(true);
    this.error.set('');

    try {
      await this.repository.reorder(
        this.projectId,
        this.view() === 'SCENE'
          ? this.parentId()
          : null,
        this.view(),
        next.map(item => item.id),
      );
    } catch (error) {
      this.documents.set(previous);
      this.error.set(humanError(error));
    } finally {
      this.reordering.set(false);
    }
  }

  async restore(
    document: NarrativeDocument,
  ): Promise<void> {
    if (this.restoring()) {
      return;
    }

    this.restoring.set(document.id);
    this.error.set('');

    try {
      await this.repository.restore(
        this.projectId,
        document.id,
        document.version,
      );

      this.documents.update(
        items =>
          items.filter(
            item => item.id !== document.id,
          ),
      );
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.restoring.set('');
    }
  }

  canReorder(): boolean {
    return (
      this.sortMode() === 'POSITION' &&
      this.statusFilter() === 'ALL' &&
      !this.search().trim() &&
      !this.hasMore()
    );
  }

  selectedCreateParent(): string | null {
    if (this.view() !== 'SCENE') {
      return null;
    }

    return (
      this.form.controls.parentId.value ||
      this.parentId()
    );
  }

  pageTitle(): string {
    if (this.view() === 'ACT') return uiText('Actos');
    if (this.view() === 'NOTE') return uiText('Poemas y documentos libres');
    return this.view() === 'CHAPTER'
      ? uiText('Capítulos')
      : uiText('Escenas');
  }

  pageDescription(): string {
    if (this.view() === 'ACT' || this.view() === 'NOTE') return uiText("Organiza y escribe estas unidades sin convertir los documentos existentes.");
    return this.view() === 'CHAPTER'
      ? uiText('Organiza, desarrolla y escribe la estructura de tu manuscrito.')
      : uiText('Divide tus capítulos en momentos narrativos claros y editables.');
  }

  createButtonLabel(): string {
    if (this.view() === 'ACT') return uiText("Nuevo acto");
    if (this.view() === 'NOTE') return uiText("Nuevo documento");
    return this.view() === 'CHAPTER'
      ? uiText('Nuevo capítulo')
      : uiText('Nueva escena');
  }

  createPanelTitle(): string {
    return this.createButtonLabel();
  }

  createPanelDescription(): string {
    if (this.view() === 'ACT' || this.view() === 'NOTE') return uiText("Crea una unidad con texto enriquecido, metadata e historial de versiones.");
    return this.view() === 'CHAPTER'
      ? 'Define la base del capítulo. Podrás escribir y ampliar su contenido después.'
      : 'Crea una escena dentro del capítulo seleccionado y desarrolla sus detalles en el editor.';
  }

  visibleCountLabel(): string {
    if (this.view() === 'ACT' || this.view() === 'NOTE') return uiText("{p0} visibles", {p0: (this.pageTitle())});
    return this.view() === 'CHAPTER'
      ? uiText('Capítulos visibles')
      : uiText('Escenas visibles');
  }

  resultNounSingular(): string {
    if (this.view() === 'ACT') return uiText('acto').toLowerCase();
    if (this.view() === 'NOTE') return uiText('documento').toLowerCase();
    return this.view() === 'CHAPTER'
      ? uiText('capítulo').toLowerCase()
      : uiText('escena').toLowerCase();
  }

  resultNounPlural(): string {
    if (this.view() === 'ACT') return uiText('actos').toLowerCase();
    if (this.view() === 'NOTE') return uiText('documentos').toLowerCase();
    return this.view() === 'CHAPTER'
      ? uiText('capítulos').toLowerCase()
      : uiText('escenas').toLowerCase();
  }

  formatNumber(value: number): string {
    return NUMBER_FORMATTER.format(Math.max(0, value));
  }

  statusLabel(status: WritingStatus): string {
    return STATUS_LABELS[status];
  }

  statusClass(status: WritingStatus): string {
    return `status-${status.toLowerCase()}`;
  }

  emptyIcon(): string {
    if (this.search()) {
      return 'search';
    }

    if (this.statusFilter() === 'TRASHED') {
      return 'trash-2';
    }

    return this.view() === 'CHAPTER'
      ? 'book-open'
      : 'clapperboard';
  }

  emptyTitle(): string {
    if (!this.search() && this.statusFilter() !== 'TRASHED' && (this.view() === 'ACT' || this.view() === 'NOTE')) return uiText('Tu espacio de escritura comienza aquí');
    if (this.search()) {
      return uiText('No encontramos {p0}', {p0: this.pageTitle().toLowerCase()});
    }

    if (this.statusFilter() === 'TRASHED') {
      return uiText('La papelera está vacía');
    }

    if (
      this.view() === 'SCENE' &&
      this.chapters().length === 0
    ) {
      return uiText('Tus escenas necesitan un capítulo');
    }

    return this.view() === 'CHAPTER'
      ? uiText('Tu manuscrito comienza aquí')
      : uiText('Este capítulo todavía no tiene escenas');
  }

  emptyMessage(): string {
    if (!this.search() && this.statusFilter() !== 'TRASHED' && (this.view() === 'ACT' || this.view() === 'NOTE')) return uiText("Crea tu primer documento. Sus cambios y versiones se guardarán en el historial existente.");
    if (this.search()) {
      return uiText("Prueba con otro título o limpia la búsqueda.");
    }

    if (this.statusFilter() === 'TRASHED') {
      return uiText("El contenido que envíes a la papelera aparecerá aquí para que puedas restaurarlo.");
    }

    if (
      this.view() === 'SCENE' &&
      this.chapters().length === 0
    ) {
      return uiText("Crea al menos un capítulo para comenzar a organizar sus escenas.");
    }

    return this.view() === 'CHAPTER'
      ? uiText('Crea tu primer capítulo y empieza a construir la estructura de la historia.')
      : uiText('Añade la primera escena de este capítulo cuando estés listo.');
  }

  releaseFocus(): void {
    const activeElement = document.activeElement;

    if (activeElement instanceof HTMLElement && activeElement.matches('input,textarea,[contenteditable="true"]')) {
      activeElement.blur();
    }
  }

  private async initialize(): Promise<void> {
    if (!this.projectId) {
      this.error.set(
        uiText("No encontramos el identificador del proyecto."),
      );
      this.loading.set(false);
      return;
    }

    try {
      await this.loadChapters(this.routeTransition);
    } catch (error) {
      if (
        this.normalizedView(
          this.route.snapshot.queryParamMap.get('view'),
        ) === 'SCENE'
      ) {
        this.error.set(humanError(error));
      }
    }

    if (this.destroyed) {
      return;
    }

    this.subscriptions.add(
      this.route.queryParamMap.subscribe(params => {
        this.handleRouteView(params.get('view'));
      }),
    );
  }

  private query(page: number) {
    return {
      projectId: this.projectId,
      documentType: this.view(),
      parentId:
        this.view() === 'SCENE'
          ? this.parentId()
          : null,
      status: this.statusFilter() === 'TRASHED' ? 'TRASHED' as const : undefined,
      writingStatus:
        this.statusFilter() === 'ALL' || this.statusFilter() === 'TRASHED'
          ? undefined
          : this.statusFilter() as WritingStatus,
      search: this.search().trim(),
      page,
    };
  }

  private async loadChapters(
    transition = this.routeTransition,
  ): Promise<void> {
    const result =
      await this.repository.list({
        projectId: this.projectId,
        documentType: 'CHAPTER',
        pageSize: 50,
      });

    if (
      this.destroyed ||
      transition !== this.routeTransition
    ) {
      return;
    }

    this.chapters.set(result.items);

    if (
      this.view() === 'SCENE' &&
      !result.items.some(
        chapter => chapter.id === this.parentId(),
      )
    ) {
      const firstChapter =
        result.items[0]?.id ?? null;

      this.parentId.set(firstChapter);
      this.form.patchValue({
        parentId: firstChapter ?? '',
      });
    }
  }

  private handleRouteView(
    requestedView: string | null,
  ): void {
    const view = this.normalizedView(requestedView);

    if (requestedView !== view) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { view },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }).catch(error => {
        if (!this.destroyed) {
          this.error.set(humanError(error));
        }
      });
    }

    if (
      this.routeStateInitialized &&
      view === this.view()
    ) {
      return;
    }

    void this.applyRouteView(view);
  }

  private async applyRouteView(
    view: SupportedDocumentView,
  ): Promise<void> {
    const transition = ++this.routeTransition;

    clearTimeout(this.timer);
    this.request++;
    this.loadingMore.set(false);
    this.view.set(view);
    this.creating.set(false);
    this.error.set('');

    if (view === 'SCENE') {
      if (this.chapters().length === 0) {
        try {
          await this.loadChapters(transition);
        } catch (error) {
          if (
            transition === this.routeTransition &&
            !this.destroyed
          ) {
            this.documents.set([]);
            this.hasMore.set(false);
            this.error.set(humanError(error));
            this.loading.set(false);
          }
          return;
        }
      }

      if (
        transition !== this.routeTransition ||
        this.destroyed
      ) {
        return;
      }

      const selectedParent =
        this.chapters().some(
          chapter => chapter.id === this.parentId(),
        )
          ? this.parentId()
          : this.chapters()[0]?.id ?? null;

      this.parentId.set(selectedParent);
      this.form.reset({
        title: '',
        summary: '',
        parentId: selectedParent ?? '',
      });
    } else {
      this.form.reset({
        title: '',
        summary: '',
        parentId: '',
      });
    }

    this.routeStateInitialized = true;
    await this.reload();
  }

  private normalizedView(
    value: string | null,
  ): SupportedDocumentView {
    return value === 'SCENE' || value === 'ACT' || value === 'NOTE' ? value : 'CHAPTER';
  }
}
