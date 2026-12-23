import {AccessibleDialogDirective} from '../../shared/accessibility/dialog.directive';
import {uiText} from '../../shared/i18n/ui-locale';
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

import { humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { MediaRepository } from '../../data/repositories/media.repository';
import { MediaAssetWithUrl, resolvePortraitByEntity } from '../media/media.models';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { BrandOrchestratorService } from '../../shared/motion/brand/brand-orchestrator.service';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { StatTileComponent } from '../../shared/design-system/primitives';
import {
  EntityTypeDefinition,
  NarrativeEntity,
} from '../entities/entity.models';

type ListMode = 'ACTIVE' | 'FAVORITES' | 'TRASHED';
type ViewMode = 'GRID' | 'LIST';
type SortMode = 'NAME' | 'ROLE';

@Component({
  selector: 'app-characters',
  standalone: true,
  imports: [AccessibleDialogDirective, 
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonSpinner,
    ScriptoriaIconComponent,
    VisualAssetComponent,
    ConnectionStateComponent,
    StatTileComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="workspace-shell" data-scr-motion-page="project">
        <div class="workspace-main">
          <header class="characters-header" data-scr-motion-node="heading">
            <app-visual-asset class="characters-atmosphere" assetKey="charactersStudioHero" [priority]="true" data-scr-motion-node="ambient" />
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

                <p class="eyebrow">{{ tr('El elenco de tu historia') }}</p>

                <h1>
                  {{ mode() === 'TRASHED' ? tr('Papelera de personajes') : tr('Personajes') }}
                </h1>

                <p class="page-description">
                  
                  {{ tr('Organiza, explora y desarrolla a quienes dan vida a tu historia.') }}
                </p>
              </div>
            </div>

            @if (mode() !== 'TRASHED') {
              <button
                type="button"
                class="create-character-button"
                (click)="openCreatePanel()"
              >
                <app-icon name="plus" size="18" />
                
                {{ tr('Crear personaje') }}
              </button>
            }
          </header>

          <section class="characters-summary" [attr.aria-label]="tr('Resumen de personajes')" data-scr-motion-node="panel">
            <app-stat-tile [value]="visibleCount()" [label]="tr('Resultados visibles')" icon="user-round" />
            <app-stat-tile [value]="visibleFavoriteCount()" [label]="tr('Favoritos visibles')" icon="star" tone="gold" />
            <app-stat-tile [value]="visibleWithRoleCount()" [label]="tr('Con rol definido')" icon="book-text" [quiet]="true" />
            <app-stat-tile [value]="visibleWithoutRoleCount()" [label]="tr('Por desarrollar')" icon="sparkles" [quiet]="true" />
          </section>

          <section class="characters-toolbar" [attr.aria-label]="tr('Herramientas de personajes')" data-scr-motion-node="panel">
            <nav class="mode-tabs" [attr.aria-label]="tr('Filtrar personajes')">
              <button
                type="button"
                [class.is-selected]="mode() === 'ACTIVE'"
                (click)="setMode('ACTIVE')"
              >
                
                {{ tr('Todos') }}
              </button>

              <button
                type="button"
                [class.is-selected]="mode() === 'FAVORITES'"
                (click)="setMode('FAVORITES')"
              >
                <app-icon name="star" size="15" />
                
                {{ tr('Favoritos') }}
              </button>

              <button
                type="button"
                [class.is-selected]="mode() === 'TRASHED'"
                (click)="setMode('TRASHED')"
              >
                <app-icon name="trash-2" size="15" />
                
                {{ tr('Papelera') }}
              </button>
            </nav>

            <label class="search-control">
              <app-icon name="search" size="18" />

              <input
                id="characters-search"
                name="charactersSearch"
                type="search"
                [value]="search()"
                (input)="setSearch($event)"
                [placeholder]="tr('Buscar personajes...')"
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

            <button
              type="button"
              class="filter-toggle"
              [class.is-active]="filtersOpen()"
              (click)="toggleFilters()"
              [attr.aria-label]="tr('Mostrar filtros y vista')"
            >
              <app-icon name="settings-2" size="18" />
              <span>{{ tr('Filtros') }}</span>
            </button>
          </section>

          @if (filtersOpen()) {
            <section class="advanced-toolbar">
              <label>
                <span>{{ tr('Ordenar') }}</span>
                <select
                  id="characters-sort"
                  name="charactersSort"
                  [value]="sortMode()"
                  (change)="setSortMode($event)"
                >
                  <option value="NAME">{{ tr('Nombre') }}</option>
                  <option value="ROLE">{{ tr('Rol') }}</option>
                </select>
              </label>

              <div class="view-control" role="group" [attr.aria-label]="tr('Cambiar vista')">
                <button
                  type="button"
                  [class.is-selected]="viewMode() === 'GRID'"
                  (click)="viewMode.set('GRID')"
                  [attr.aria-label]="tr('Vista de cuadrícula')"
                >
                  <app-icon name="layout-grid" size="18" />
                </button>

                <button
                  type="button"
                  [class.is-selected]="viewMode() === 'LIST'"
                  (click)="viewMode.set('LIST')"
                  [attr.aria-label]="tr('Vista de lista')"
                >
                  <app-icon name="layout-list" size="18" />
                </button>
              </div>
            </section>
          }

          @if (error()) {
            <app-connection-state
              [compact]="true"
              [heading]="tr('El elenco necesita conexión')"
              [message]="tr('No pudimos recuperar los personajes de este proyecto. Cuando vuelvas a conectarte, sus fichas seguirán aquí.')"
              [showRetry]="true"
              (retry)="reload()"
            >
              <section class="error-state" role="alert">
                <span class="error-icon">
                  <app-icon name="alert-triangle" size="24" />
                </span>

                <div>
                  <strong>{{ tr('No pudimos cargar los personajes') }}</strong>
                  <p>{{ tr(error()) }}</p>
                </div>

                <button type="button" (click)="reload()">{{ tr('Reintentar') }}</button>
              </section>
            </app-connection-state>
          }

          @if (loading()) {
            <section class="loading-state" [attr.aria-label]="tr('Cargando personajes')">
              <ion-spinner name="crescent" />

              <div class="loading-copy">
                <strong>{{ tr('Cargando personajes') }}</strong>
                <span>{{ tr('Preparando el elenco de tu historia...') }}</span>
              </div>
            </section>

            <div class="character-grid skeleton-grid">
              @for (item of skeletonItems; track item) {
                <article class="character-card skeleton-card" aria-hidden="true">
                  <span class="skeleton skeleton-cover"></span>
                  <span class="skeleton skeleton-line title"></span>
                  <span class="skeleton skeleton-line"></span>
                  <span class="skeleton skeleton-line short"></span>
                </article>
              }
            </div>
          } @else if (!error() && displayedEntities().length === 0) {
            <section class="empty-state">
              <app-visual-asset assetKey="emptyCharacters" />

              <span class="empty-symbol">
                <app-icon [name]="emptyIcon()" size="52" />
              </span>

              <p class="eyebrow">
                {{ mode() === 'TRASHED' ? tr('Recuperación') : tr('Construcción narrativa') }}
              </p>

              <h2>{{ emptyTitle() }}</h2>
              <p>{{ emptyMessage() }}</p>

              <div class="empty-actions">
                @if (mode() === 'ACTIVE' && !search()) {
                  <button
                    type="button"
                    class="primary-action"
                    (click)="openCreatePanel()"
                  >
                    <app-icon name="plus" size="17" />
                    
                    {{ tr('Crear mi primer personaje') }}
                  </button>
                }

                @if (search()) {
                  <button
                    type="button"
                    class="secondary-action"
                    (click)="clearSearch()"
                  >
                    
                    {{ tr('Limpiar búsqueda') }}
                  </button>
                }

                @if (mode() !== 'ACTIVE' && !search()) {
                  <button
                    type="button"
                    class="secondary-action"
                    (click)="setMode('ACTIVE')"
                  >
                    
                    {{ tr('Ver todos los personajes') }}
                  </button>
                }
              </div>
            </section>
          } @else {
            <section
              class="character-grid"
              data-scr-motion-node="panel"
              [class.is-list]="viewMode() === 'LIST'"
              [attr.aria-label]="tr('Listado de personajes')"
            >
              @for (entity of displayedEntities(); track entity.id) {
                <article class="character-card" data-scr-motion-node="card">
                  <button
                    type="button"
                    class="character-main"
                    (click)="openEntity(entity)"
                  >
                    <!-- Travels into the dossier heading on open. -->
                    <span
                      class="character-cover"
                      [style.view-transition-name]="'portrait-' + entity.id"
                    >
                      <span class="cover-glow"></span>

                      @if (portraitUrl(entity); as portrait) {
                        <img
                          class="character-portrait"
                          [src]="portrait"
                          [alt]="tr('Retrato de {p0}', {p0: (entity.name)})"
                          loading="lazy"
                          decoding="async"
                          (error)="onPortraitError(entity)"
                        />
                      } @else {
                        <!-- Editorial fallback: an initial inside Scriptoria's
                             own portrait cartouche. Never an invented face. -->
                        <app-visual-asset
                          class="portrait-fallback-art"
                          assetKey="characterPortraitFallback"
                        />
                        <span class="character-fallback" aria-hidden="true">
                          <app-icon name="scr-character" size="72" />
                        </span>
                        <span class="character-initial">
                          {{ initial(entity) }}
                        </span>
                      }

                      @if (entity.isFavorite) {
                        <span class="favorite-badge" [title]="tr('Favorito')">
                          <app-icon name="star" size="17" />
                        </span>
                      }
                    </span>

                    <span class="character-content">
                      <span class="character-heading">
                        <strong [style.view-transition-name]="'character-title-' + entity.id">{{ entity.name }}</strong>

                        @if (entity.subtitle) {
                          <small>{{ entity.subtitle }}</small>
                        } @else {
                          <small>{{ tr('Rol por definir') }}</small>
                        }
                      </span>

                      @if (entity.summary) {
                        <p>{{ entity.summary }}</p>
                      } @else {
                        <p class="muted-copy">
                          
                          {{ tr('Este personaje todavía no tiene una descripción.') }}
                        </p>
                      }

                      <span class="character-meta">
                        <span>
                          <app-icon name="book-text" size="14" />
                          
                          {{ tr('Perfil narrativo') }}
                        </span>

                        <span>
                          
                          {{ tr('Abrir ficha') }}
                          <app-icon name="chevron-left" size="13" />
                        </span>
                      </span>
                    </span>
                  </button>

                  @if (mode() === 'TRASHED') {
                    <footer class="character-card-footer">
                      <button
                        type="button"
                        class="restore-button"
                        (click)="restore(entity)"
                        [disabled]="restoring() === entity.id"
                      >
                        <app-icon name="archive-restore" size="16" />
                        {{
                          restoring() === entity.id
                            ? tr('Restaurando...')
                            : tr('Restaurar personaje')
                        }}
                      </button>
                    </footer>
                  }
                </article>
              }
            </section>

            <footer class="results-footer">
              <span>
                {{ displayedEntities().length }}
                {{
                  displayedEntities().length === 1
                    ? tr('personaje mostrado')
                    : tr('personajes mostrados')
                }}
              </span>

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
        <div
          class="create-backdrop"
          role="presentation"
          (click)="cancelCreate()"
        ></div>

        <section
          class="create-panel scr-mobile-sheet"
          role="dialog"
          aria-modal="true" scrDialog (scrDialogDismiss)="cancelCreate()" [scrDialogBusy]="saving()"
          aria-labelledby="create-character-title"
        >
          <header class="create-panel-header">
            <div>
              <p class="eyebrow">{{ tr('Creación rápida') }}</p>
              <h2 id="create-character-title">{{ tr('Nuevo personaje') }}</h2>
              <p>
                
                {{ tr('Define lo esencial ahora. Podrás completar su ficha después.') }}
              </p>
            </div>

            <button
              type="button"
              class="close-panel"
              (click)="cancelCreate()"
              [attr.aria-label]="tr('Cerrar creación')"
            >
              ×
            </button>
          </header>

          <form [formGroup]="form" (ngSubmit)="create()">
            <label>
              <span>{{ tr('Nombre') }}</span>
              <input
                id="character-name"
                name="characterName"
                formControlName="name"
                maxlength="120"
                autocomplete="off"
                [placeholder]="tr('Nombre del personaje')"
              />

              @if (
                form.controls.name.touched &&
                form.controls.name.hasError('required')
              ) {
                <small class="field-error">{{ tr('El nombre es obligatorio.') }}</small>
              }
            </label>

            <label>
              <span>{{ tr('Rol opcional') }}</span>
              <input
                id="character-role"
                name="characterRole"
                formControlName="role"
                maxlength="160"
                autocomplete="off"
                [placeholder]="tr('Protagonista, aliado, antagonista...')"
              />
            </label>

            <label>
              <span>{{ tr('Descripción breve opcional') }}</span>
              <textarea
                id="character-summary"
                name="characterSummary"
                formControlName="summary"
                maxlength="1000"
                rows="6"
                [placeholder]="tr('¿Quién es y qué papel cumple en la historia?')"
              ></textarea>

              <small class="character-count">
                {{ form.controls.summary.value.length }}/1000
              </small>
            </label>

            @if (error()) {
              <p class="form-error" role="alert">{{ tr(error()) }}</p>
            }

            <footer class="create-panel-actions">
              <button
                type="button"
                class="secondary-action"
                (click)="cancelCreate()"
              >
                
                {{ tr('Cancelar') }}
              </button>

              <button
                type="submit"
                class="primary-action"
                [disabled]="form.invalid || saving()"
              >
                @if (saving()) {
                  <ion-spinner name="crescent" />
                  
                  {{ tr('Creando...') }}
                } @else {
                  <app-icon name="plus" size="17" />
                  
                  {{ tr('Crear personaje') }}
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
      --characters-bg: var(
        --scr-app-bg,
        var(--ion-background-color, #17151c)
      );
      --characters-sidebar: var(
        --scr-sidebar-bg,
        var(--scr-surface, #24212b)
      );
      --characters-panel: var(
        --scr-panel-bg,
        var(--scr-surface, #24212b)
      );
      --characters-panel-soft: var(
        --scr-panel-soft,
        var(--scr-surface-soft, #302b3b)
      );
      --characters-text: var(
        --scr-text-primary,
        var(--ion-text-color, #f5f0fa)
      );
      --characters-muted: var(
        --scr-text-secondary,
        var(--scr-muted, #b9b1c2)
      );
      --characters-border: var(
        --scr-border-soft,
        var(--scr-border, #40394c)
      );
      --characters-border-strong: var(
        --scr-border-strong,
        color-mix(
          in srgb,
          var(--scr-primary, #8a63ff) 42%,
          var(--characters-border)
        )
      );
      --characters-accent: var(--scr-primary, #8a63ff);
      --characters-accent-soft: var(--scr-primary-dark, #b4a4ff);
      --characters-danger: var(--scr-danger, #d95169);
      --characters-success: var(--scr-success, #4fac7a);
      display: flex;
      width: 100%;
      height: 100%;
      min-height: 100%;
      overflow: hidden;
      color: var(--characters-text);
      background: transparent;
    }

    :host.ion-page {
      flex-direction: row !important;
    }

    ion-content {
      --background: transparent;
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

    .workspace-shell {
      width: 100%;
      min-height: 100%;
      display: flex;
      background: transparent;
    }

    .workspace-main {
      flex: 1 1 auto;
      min-width: 0;
      min-height: 100%;
      padding:
        max(25px, env(safe-area-inset-top))
        clamp(20px, 3.5vw, 54px)
        max(38px, env(safe-area-inset-bottom));
    }

    .characters-header {
      position: relative;
      isolation: isolate;
      overflow: hidden;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 24px;
      max-width: 1400px;
      margin: 0 auto;
      padding: 12px 0 24px;
      border: 0;
      border-bottom: 1px solid var(--scr-border-strong);
      border-radius: 0;
      background: transparent;
    }

    .characters-header > :not(.characters-atmosphere) {
      position: relative;
      z-index: 1;
    }

    .characters-atmosphere {
      z-index: -1;
      opacity: .23;
      filter: saturate(.72) contrast(.9);
      mask-image: linear-gradient(90deg, transparent 0%, black 40%, black 100%);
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
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-md);
      background: var(--characters-panel);
      color: var(--characters-text);
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      margin-bottom: 24px;
      color: var(--characters-accent-soft);
      text-decoration: none;
      font-size: var(--scr-type-small);
    }

    .eyebrow {
      margin: 0;
      color: var(--characters-accent-soft);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
      letter-spacing: 0;
      text-transform: uppercase;
    }

    .characters-header h1 {
      margin: 7px 0 5px;
      font-family: var(--scr-font-editorial);
      font-size: var(--scr-type-display);
      font-weight: var(--scr-weight-medium);
      line-height: var(--scr-leading-snug);
      letter-spacing: 0;
    }

    .page-description {
      margin: 14px 0 0;
      color: var(--characters-muted);
      font-size: var(--scr-type-body);
    }

    .create-character-button,
    .primary-action {
      min-height: 49px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 9px;
      padding: 0 20px;
      border: 1px solid
        color-mix(
          in srgb,
          var(--characters-accent) 55%,
          transparent
        );
      border-radius: var(--scr-radius-md);
      background: var(--scr-accent);
      color: var(--scr-text-on-accent);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
      box-shadow: var(--scr-inset-rule),var(--scr-contact-shadow);
    }

    .characters-summary {
      max-width: 1400px;
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin: 30px auto 16px;
    }





    .characters-toolbar {
      max-width: 1400px;
      display: grid;
      grid-template-columns: auto minmax(220px, 1fr) auto;
      align-items: center;
      gap: 12px;
      margin: 0 auto;
      padding: 12px 0;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-md);
      background: var(--characters-panel);
    }

    .mode-tabs {
      display: flex;
      gap: 5px;
      overflow-x: auto;
    }

    .mode-tabs button,
    .filter-toggle,
    .view-control button {
      min-height: 42px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 0 14px;
      border: 1px solid transparent;
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--characters-muted);
      white-space: nowrap;
      cursor: pointer;
    }

    .mode-tabs button.is-selected,
    .filter-toggle.is-active,
    .view-control button.is-selected {
      border-color:
        color-mix(
          in srgb,
          var(--characters-accent) 38%,
          transparent
        );
      background:
        color-mix(
          in srgb,
          var(--characters-accent) 13%,
          var(--characters-panel)
        );
      color: var(--characters-accent-soft);
    }

    .search-control {
      min-height: 44px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 0 13px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-md);
      background: var(--characters-panel-soft);
      color: var(--characters-muted);
    }

    .search-control:focus-within {
      border-color: var(--characters-border-strong);
      box-shadow:
        0 0 0 3px
        color-mix(
          in srgb,
          var(--characters-accent) 10%,
          transparent
        );
    }

    .search-control input {
      min-width: 0;
      flex: 1;
      min-height: 42px;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--characters-text);
    }

    .search-control input::placeholder {
      color: var(--characters-muted);
    }

    .clear-search {
      width: 27px;
      height: 27px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--characters-muted);
      cursor: pointer;
    }

    .advanced-toolbar {
      max-width: 1400px;
      display: flex;
      align-items: end;
      justify-content: flex-end;
      gap: 12px;
      margin: 10px auto 0;
      padding: 13px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-md);
      background: var(--characters-panel);
    }

    .advanced-toolbar label {
      min-width: 190px;
      display: grid;
      gap: 6px;
    }

    .advanced-toolbar label > span {
      color: var(--characters-muted);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
    }

    .advanced-toolbar select {
      min-height: 40px;
      padding: 0 11px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-sm);
      background: var(--characters-panel-soft);
      color: var(--characters-text);
    }

    .view-control {
      display: flex;
      gap: 4px;
    }

    .error-state,
    .loading-state {
      max-width: 1400px;
      display: flex;
      align-items: center;
      gap: 13px;
      margin: 17px auto;
      padding: 17px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-md);
      background: var(--characters-panel);
    }

    .error-state {
      border-color:
        color-mix(
          in srgb,
          var(--characters-danger) 32%,
          var(--characters-border)
        );
    }

    .error-icon {
      width: 43px;
      height: 43px;
      display: grid;
      place-items: center;
      flex: none;
      border-radius: 50%;
      background:
        color-mix(
          in srgb,
          var(--characters-danger) 12%,
          var(--characters-panel)
        );
      color: var(--characters-danger);
    }

    .error-state > div {
      min-width: 0;
      flex: 1;
    }

    .error-state p {
      margin: 4px 0 0;
      color: var(--characters-muted);
    }

    .error-state button {
      min-height: 38px;
      padding: 0 14px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-sm);
      background: var(--characters-panel-soft);
      color: var(--characters-text);
      cursor: pointer;
    }

    .loading-state {
      justify-content: center;
      margin-top: 23px;
    }

    .loading-state ion-spinner {
      color: var(--characters-accent);
    }

    .loading-copy {
      display: grid;
      gap: 3px;
    }

    .loading-copy span {
      color: var(--characters-muted);
      font-size: var(--scr-type-micro);
    }

    .character-grid {
      max-width: 1400px;
      display: grid;
      grid-template-columns:
        repeat(auto-fill, minmax(255px, 1fr));
      gap: 13px;
      margin: 17px auto 0;
    }

    .character-card {
      min-width: 0;
      overflow: hidden;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-sheen), var(--characters-panel);
      box-shadow: var(--scr-elevation-1);
      transition:
        transform 220ms cubic-bezier(.2, .8, .2, 1),
        border-color 160ms ease,
        box-shadow 220ms ease;
    }

    /* Al pasar, la ficha se levanta y su borde toma el cobre de la marca. */
    .character-card:hover {
      transform: translateY(-4px);
      border-color: color-mix(in srgb, var(--scr-accent) 45%, var(--characters-border-strong));
      box-shadow:
        var(--scr-elevation-3),
        0 18px 40px -24px color-mix(in srgb, var(--scr-accent) 70%, transparent);
    }

    .character-main {
      width: 100%;
      display: block;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }

    .character-cover {
      position: relative;
      min-height: 176px;
      display: grid;
      place-items: center;
      overflow: hidden;
      border-bottom: 1px solid var(--characters-border);
      background:
        radial-gradient(
          circle at 50% 39%,
          color-mix(
            in srgb,
            var(--characters-accent) 36%,
            transparent
          ),
          transparent 27%
        ),
        linear-gradient(
          145deg,
          color-mix(
            in srgb,
            var(--characters-panel-soft) 90%,
            var(--characters-accent) 10%
          ),
          var(--characters-panel)
        );
    }

    /* An uploaded portrait fills the plate; the cartouche behind it is the
       fallback, never a stand-in face. */
    .character-portrait {
      position: absolute;
      inset: 0;
      z-index: 1;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 22%;
    }

    .character-fallback {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      color: var(--characters-accent);
      opacity: .17;
    }

    .portrait-fallback-art {
      z-index: 0;
      opacity: .54;
      filter: saturate(.72) contrast(.88);
    }

    .cover-glow {
      position: absolute;
      width: 135px;
      height: 135px;
      border: 1px solid
        color-mix(
          in srgb,
          var(--characters-accent) 18%,
          transparent
        );
      border-radius: 50%;
      box-shadow:
        0 0 55px
        color-mix(
          in srgb,
          var(--characters-accent) 18%,
          transparent
        );
    }

    .character-initial {
      position: relative;
      z-index: 1;
      width: 82px;
      height: 82px;
      display: grid;
      place-items: center;
      border: 1px solid
        color-mix(
          in srgb,
          var(--characters-accent) 34%,
          transparent
        );
      border-radius: 27px;
      background:
        color-mix(
          in srgb,
          var(--characters-accent) 13%,
          var(--characters-panel)
        );
      color: var(--characters-accent-soft);
      font-family: var(--scr-font-editorial);
      font-size: 2.55rem;
      box-shadow:
        0 14px 30px
        color-mix(
          in srgb,
          #000 23%,
          transparent
        );
    }

    .favorite-badge {
      position: absolute;
      z-index: 2;
      top: 12px;
      right: 12px;
      color: var(--scr-gold);
      filter: drop-shadow(
        0 0 9px rgba(242, 193, 92, .32)
      );
    }

    .character-content {
      display: grid;
      gap: 12px;
      padding: 16px;
    }

    .character-heading {
      display: grid;
      gap: 4px;
    }

    .character-heading strong {
      overflow: hidden;
      font-family: var(--scr-font-editorial);
      font-size: 1.25rem;
      font-weight: var(--scr-weight-medium);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .character-heading small {
      overflow: hidden;
      color: var(--characters-accent-soft);
      font-size: var(--scr-type-micro);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .character-content p {
      min-height: 43px;
      display: -webkit-box;
      overflow: hidden;
      margin: 0;
      color: var(--characters-muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }

    .character-content p.muted-copy {
      opacity: .74;
    }

    .character-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 11px;
      border-top: 1px solid var(--characters-border);
      color: var(--characters-muted);
      font-size: var(--scr-type-eyebrow);
    }

    .character-meta > span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .character-meta > span:last-child app-icon {
      transform: rotate(180deg);
    }

    .character-card-footer {
      padding: 10px;
      border-top: 1px solid var(--characters-border);
    }

    .restore-button {
      width: 100%;
      min-height: 42px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border: 1px solid
        color-mix(
          in srgb,
          var(--characters-success) 35%,
          var(--characters-border)
        );
      border-radius: var(--scr-radius-sm);
      background:
        color-mix(
          in srgb,
          var(--characters-success) 8%,
          var(--characters-panel)
        );
      color: var(--characters-success);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
    }

    .character-grid.is-list {
      grid-template-columns: 1fr;
    }

    .character-grid.is-list .character-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }

    .character-grid.is-list .character-main {
      display: grid;
      grid-template-columns: 115px minmax(0, 1fr);
      align-items: stretch;
    }

    .character-grid.is-list .character-cover {
      min-height: 132px;
      border-right: 1px solid var(--characters-border);
      border-bottom: 0;
    }

    .character-grid.is-list .character-initial {
      width: 62px;
      height: 62px;
      border-radius: var(--scr-radius-xl);
      font-size: 2rem;
    }

    .character-grid.is-list .character-content p {
      min-height: auto;
    }

    .empty-state {
      position: relative;
      isolation: isolate;
      overflow: hidden;
      max-width: 820px;
      min-height: 390px;
      display: grid;
      place-content: center;
      justify-items: center;
      gap: 11px;
      margin: 24px auto 0;
      padding: 34px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-lg);
      background:
        radial-gradient(
          circle at 50% 35%,
          color-mix(
            in srgb,
            var(--characters-accent) 10%,
            transparent
          ),
          transparent 35%
        ),
        var(--characters-panel);
      text-align: center;
    }

    .empty-state app-visual-asset {
      z-index: 0;
      opacity: .14;
    }

    .empty-state > :not(app-visual-asset) {
      position: relative;
      z-index: 1;
    }

    .empty-symbol {
      width: 96px;
      height: 96px;
      display: grid;
      place-items: center;
      margin-bottom: 5px;
      border: 1px solid
        color-mix(
          in srgb,
          var(--characters-accent) 24%,
          transparent
        );
      border-radius: 31px;
      background:
        color-mix(
          in srgb,
          var(--characters-accent) 9%,
          var(--characters-panel)
        );
      color: var(--characters-accent-soft);
    }

    .empty-state h2 {
      margin: 3px 0;
      font-family: var(--scr-font-editorial);
      font-size: clamp(1.8rem, 4vw, 2.65rem);
      font-weight: var(--scr-weight-medium);
    }

    .empty-state > p:not(.eyebrow) {
      max-width: 480px;
      margin: 0;
      color: var(--characters-muted);
      line-height: var(--scr-leading-relaxed);
    }

    .empty-actions {
      display: flex;
      justify-content: center;
      gap: 10px;
      margin-top: 13px;
    }

    .secondary-action {
      min-height: 45px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0 17px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-md);
      background: var(--characters-panel-soft);
      color: var(--characters-text);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
    }

    .results-footer {
      max-width: 1400px;
      min-height: 68px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin: 12px auto 0;
      color: var(--characters-muted);
      font-size: var(--scr-type-micro);
    }

    .load-more-button {
      min-height: 42px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0 16px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-sm);
      background: var(--characters-panel);
      color: var(--characters-text);
      cursor: pointer;
    }

    .load-more-button ion-spinner {
      width: 17px;
      height: 17px;
      color: var(--characters-accent);
    }

    .skeleton-grid {
      margin-top: 14px;
    }

    .skeleton-card {
      min-height: 330px;
      padding: 13px;
      pointer-events: none;
    }

    .skeleton {
      display: block;
      overflow: hidden;
      border-radius: var(--scr-radius-sm);
      background:
        linear-gradient(
          90deg,
          var(--characters-panel-soft),
          color-mix(
            in srgb,
            var(--characters-panel-soft) 75%,
            var(--characters-accent) 8%
          ),
          var(--characters-panel-soft)
        );
      background-size: 200% 100%;
      animation: shimmer 1.25s linear infinite;
    }

    .skeleton-cover {
      height: 175px;
      margin-bottom: 18px;
    }

    .skeleton-line {
      height: 13px;
      margin: 10px 2px;
    }

    .skeleton-line.title {
      width: 68%;
      height: 20px;
    }

    .skeleton-line.short {
      width: 48%;
    }

    .create-backdrop {
      position: fixed;
      inset: 0;
      z-index: 190;
      background: rgba(0, 0, 0, .58);
      backdrop-filter: var(--scr-glass-blur-soft);
    }

    .create-panel {
      position: fixed;
      z-index: 200;
      top: 0;
      right: 0;
      width: min(100%, 500px);
      height: 100dvh;
      overflow-y: auto;
      padding:
        max(24px, env(safe-area-inset-top))
        25px
        max(28px, env(safe-area-inset-bottom));
      border-left: 1px solid var(--characters-border-strong);
      background: var(--characters-panel);
      box-shadow:
        -24px 0 60px rgba(0, 0, 0, .34);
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
      color: var(--characters-muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
    }

    .close-panel {
      width: 38px;
      height: 38px;
      display: grid;
      place-items: center;
      flex: none;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-sm);
      background: var(--characters-panel-soft);
      color: var(--characters-muted);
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
      color: var(--characters-text);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
    }

    .create-panel input,
    .create-panel textarea {
      width: 100%;
      min-height: 49px;
      padding: 13px 14px;
      border: 1px solid var(--characters-border);
      border-radius: var(--scr-radius-md);
      outline: 0;
      background: var(--characters-panel-soft);
      color: var(--characters-text);
      resize: vertical;
    }

    .create-panel input:focus,
    .create-panel textarea:focus {
      border-color: var(--characters-border-strong);
      box-shadow:
        0 0 0 3px
        color-mix(
          in srgb,
          var(--characters-accent) 10%,
          transparent
        );
    }

    .create-panel textarea {
      min-height: 140px;
      padding-bottom: 27px;
    }

    .character-count {
      position: absolute;
      right: 12px;
      bottom: 9px;
      color: var(--characters-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-medium);
    }

    .field-error,
    .form-error {
      color: var(--characters-danger);
    }

    .form-error {
      margin: 0;
      padding: 11px;
      border: 1px solid
        color-mix(
          in srgb,
          var(--characters-danger) 25%,
          transparent
        );
      border-radius: var(--scr-radius-sm);
      background:
        color-mix(
          in srgb,
          var(--characters-danger) 8%,
          var(--characters-panel)
        );
    }

    .create-panel-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 5px;
    }

    .primary-action:disabled,
    .secondary-action:disabled,
    .restore-button:disabled,
    .load-more-button:disabled {
      opacity: .55;
      cursor: not-allowed;
    }

    .primary-action ion-spinner {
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

    @media (max-width: 1100px) {
      .characters-summary {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .characters-toolbar {
        grid-template-columns: 1fr auto;
      }

      .mode-tabs {
        grid-column: 1 / -1;
      }
    }

    @media (max-width: 820px) {
      .mobile-menu {
        display: grid;
      }

      .workspace-main {
        width: 100%;
        padding-inline: max(17px, var(--scr-safe-left)) max(17px, var(--scr-safe-right));
      }

      .characters-header {
        gap: 14px;
      }

      .create-character-button {
        padding-inline: 14px;
      }

      .create-character-button {
        font-size: 0;
      }

      .create-character-button app-icon {
        margin: 0;
      }
    }

    @media (max-width: 580px) {
      .create-panel {
        top: auto;
        right: var(--scr-safe-right);
        bottom: 0;
        left: var(--scr-safe-left);
        width: auto;
        height: auto;
        max-height: var(--scr-mobile-sheet-max-block);
        padding: 20px max(16px, var(--scr-safe-right)) max(20px, var(--scr-safe-bottom)) max(16px, var(--scr-safe-left));
        border: 1px solid var(--characters-border-strong);
        border-bottom: 0;
        border-radius: var(--scr-radius-xl) var(--scr-radius-xl) 0 0;
        animation: panel-sheet-in var(--scr-duration-drawer) var(--scr-ease-enter);
      }

      .close-panel { width: var(--scr-touch-target); height: var(--scr-touch-target); }

      .characters-header { display:grid; grid-template-columns:minmax(0,1fr) var(--scr-touch-target); align-items:start; gap:10px; padding:15px; }
      .characters-header h1 { font-size:clamp(1.8rem,9vw,2.35rem); }
      .page-description { display:none; }
      .back-link { margin-bottom:9px; }

      .create-character-button { width:var(--scr-touch-target); min-height:var(--scr-touch-target); padding:0; font-size:0; }

      .characters-summary {
        grid-template-columns: 1fr 1fr;
      }



      .characters-toolbar { grid-template-columns:minmax(0,1fr) var(--scr-touch-target); gap:8px; padding:9px; }

      .mode-tabs { grid-column:1/-1; width:100%; }
      .search-control { width:100%; }
      .filter-toggle { width:var(--scr-touch-target); padding:0; }
      .filter-toggle span { display:none; }

      .filter-toggle {
        min-height: var(--scr-touch-target);
      }

      .advanced-toolbar { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:end; }

      .advanced-toolbar label { width:100%; min-width:0; }

      .view-control { width:auto; }

      .view-control button {
        flex: 1;
      }

      .character-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
      .character-cover { min-height:112px; }
      .character-content { gap:7px; padding:10px; }
      .character-heading strong { font-size:1rem; }
      .character-content p { min-height:2.6em; -webkit-line-clamp:2; }
      .character-meta { padding-top:7px; }
      .character-meta > span:first-child { display:none; }
      .character-initial { width:62px; height:62px; font-size:2rem; }

      .character-grid.is-list .character-main {
        grid-template-columns: 92px minmax(0, 1fr);
      }

      .empty-state {
        min-height: 340px;
        padding: 24px 18px;
      }

      .empty-actions {
        width: 100%;
        flex-direction: column;
      }

      .empty-actions button {
        width: 100%;
      }

      .results-footer {
        align-items: stretch;
        flex-direction: column;
      }

      .load-more-button {
        width: 100%;
      }

      .create-panel {
        width: 100%;
      }
    }

    @media (max-width: 380px) {
      .characters-summary { grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; }

      .mode-tabs button {
        padding-inline: 11px;
      }

      .create-panel-actions {
        grid-template-columns: 1fr;
      }
    }

    @keyframes panel-sheet-in {
      from { transform: translateY(18px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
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
export class CharactersPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;

  readonly entities = signal<NarrativeEntity[]>([]);
  readonly creating = signal(false);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly saving = signal(false);
  readonly restoring = signal('');
  readonly hasMore = signal(false);
  readonly search = signal('');
  readonly mode = signal<ListMode>('ACTIVE');
  readonly viewMode = signal<ViewMode>('GRID');
  readonly sortMode = signal<SortMode>('NAME');
  readonly filtersOpen = signal(false);
  readonly error = signal('');

  readonly skeletonItems = [1, 2, 3, 4, 5, 6];

  readonly displayedEntities = computed(() => {
    const items = [...this.entities()];

    items.sort((first, second) => {
      if (this.sortMode() === 'ROLE') {
        const roleComparison = (first.subtitle ?? '').localeCompare(
          second.subtitle ?? '',
          'es',
          { sensitivity: 'base' },
        );

        if (roleComparison !== 0) {
          return roleComparison;
        }
      }

      return first.name.localeCompare(
        second.name,
        'es',
        { sensitivity: 'base' },
      );
    });

    return items;
  });

  readonly visibleCount = computed(
    () => this.displayedEntities().length,
  );

  readonly visibleFavoriteCount = computed(
    () =>
      this.displayedEntities().filter(
        entity => entity.isFavorite,
      ).length,
  );

  readonly visibleWithRoleCount = computed(
    () =>
      this.displayedEntities().filter(
        entity => Boolean(entity.subtitle?.trim()),
      ).length,
  );

  readonly visibleWithoutRoleCount = computed(
    () =>
      this.displayedEntities().filter(
        entity => !entity.subtitle?.trim(),
      ).length,
  );

  readonly form;

  private characterType?: EntityTypeDefinition;
  private page = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private requestVersion = 0;

  /**
   * entityId → signed portrait URL. Resolved from `coverMediaId` first, then
   * from the entity's own gallery so a character whose portrait was uploaded
   * but never promoted to cover still shows up.
   */
  readonly portraits = signal<ReadonlyMap<string, string>>(new Map());

  /** One project-wide media read per reload; the list signs URLs in a batch. */
  private portraitAssets: MediaAssetWithUrl[] | null = null;

  constructor(
    route: ActivatedRoute,
    fb: FormBuilder,
    private readonly repository: EntityRepository,
    private readonly router: Router,
    private readonly media: MediaRepository,
    private readonly motion: ScriptoriaMotionService,
    private readonly brand: BrandOrchestratorService,
  ) {
    this.projectId =
      route.snapshot.paramMap.get('projectId') ?? '';

    this.form = fb.nonNullable.group({
      name: [
        '',
        [
          Validators.required,
          // Solo espacios habilitaba «Crear» (QA-09): se valida el nombre normalizado.
          Validators.pattern(/\S/u),
          Validators.maxLength(120),
        ],
      ],
      role: [
        '',
        Validators.maxLength(160),
      ],
      summary: [
        '',
        Validators.maxLength(1000),
      ],
    });


  }

  ngOnInit(): void {
    void this.reload();
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
    this.requestVersion++;
  }

  async reload(): Promise<void> {
    const request = ++this.requestVersion;

    this.loading.set(true);
    this.error.set('');

    try {
      this.characterType ??=
        await this.resolveCharacterType();

      const result =
        await this.repository.list(this.query(0));

      if (request !== this.requestVersion) {
        return;
      }

      this.page = 0;
      this.entities.set(result.items);
      this.hasMore.set(result.hasMore);
      await this.loadPortraits(true);
    } catch (error) {
      if (request === this.requestVersion) {
        this.error.set(humanError(error));
      }
    } finally {
      if (request === this.requestVersion) {
        this.loading.set(false);
        this.motion.refreshActivePage();
      }
    }
  }

  /* ── Retratos ─────────────────────────────────────────────────── */

  portraitUrl(entity: NarrativeEntity): string | null {
    return this.portraits().get(entity.id) ?? null;
  }

  /**
   * A signed URL can expire between the list read and the paint. Dropping the
   * entry falls the card back to the editorial cartouche instead of leaving a
   * broken image.
   */
  onPortraitError(entity: NarrativeEntity): void {
    this.portraits.update(current => {
      if (!current.has(entity.id)) return current;
      const next = new Map(current);
      next.delete(entity.id);
      return next;
    });
  }

  /**
   * Resolves portraits for the loaded roster in a single project-wide media
   * read. Failures are swallowed on purpose: a portrait that cannot be
   * authorised must never blank the roster behind it.
   */
  private async loadPortraits(refresh = false): Promise<void> {
    if (!this.projectId) return;

    try {
      if (refresh || !this.portraitAssets) {
        this.portraitAssets = await this.media.list({ projectId: this.projectId });
      }

      this.portraits.set(
        resolvePortraitByEntity(this.entities(), this.portraitAssets),
      );
    } catch {
      this.portraitAssets = null;
      this.portraits.set(new Map());
    }
  }

  setMode(mode: ListMode): void {
    if (mode === this.mode()) {
      return;
    }

    this.mode.set(mode);
    this.creating.set(false);
    this.error.set('');
    void this.reload();
  }

  setSearch(event: Event): void {
    const value =
      (event.target as HTMLInputElement).value;

    this.search.set(value);
    this.requestVersion++;
    this.hasMore.set(false);

    clearTimeout(this.searchTimer);

    this.searchTimer = setTimeout(
      () => void this.reload(),
      300,
    );
  }

  clearSearch(): void {
    if (!this.search()) {
      return;
    }

    this.search.set('');
    clearTimeout(this.searchTimer);
    void this.reload();
  }

  toggleFilters(): void {
    this.filtersOpen.update(value => !value);
  }

  setSortMode(event: Event): void {
    this.sortMode.set((event.target as HTMLSelectElement).value as SortMode);
  }

  openCreatePanel(): void {
    this.error.set('');
    this.creating.set(true);
    this.releaseFocus();
  }

  cancelCreate(): void {
    if(this.saving())return;
    this.form.reset();
    this.error.set('');
    this.creating.set(false);
  }

  async loadMore(): Promise<void> {
    if (
      !this.hasMore() ||
      this.loadingMore()
    ) {
      return;
    }

    this.loadingMore.set(true);
    this.error.set('');

    const request = this.requestVersion;
    const nextPage = this.page + 1;

    try {
      const result =
        await this.repository.list(
          this.query(nextPage),
        );

      if (request !== this.requestVersion) {
        return;
      }

      this.page = nextPage;
      this.entities.update(
        items => [...items, ...result.items],
      );
      this.hasMore.set(result.hasMore);
      // Reuses the cached media read — the new page only needs re-indexing.
      await this.loadPortraits();
    } catch (error) {
      if (request === this.requestVersion) {
        this.error.set(humanError(error));
      }
    } finally {
      this.loadingMore.set(false);
    }
  }

  async create(): Promise<void> {
    this.form.markAllAsTouched();

    if (
      this.form.invalid ||
      this.saving()
    ) {
      return;
    }

    this.saving.set(true);
    this.error.set('');

    try {
      const type =
        this.characterType ??
        await this.resolveCharacterType();

      const value =
        this.form.getRawValue();

      const entity =
        await this.repository.create({
          projectId: this.projectId,
          entityTypeId: type.id,
          typeKey: 'CHARACTER',
          name: value.name.trim(),
          subtitle: value.role.trim(),
          summary: value.summary.trim(),
        });

      this.form.reset();
      this.creating.set(false);
      this.releaseFocus();
      if (this.entities().length === 0) this.brand.firstCharacterCreated();

      await this.router.navigate([
        '/projects',
        this.projectId,
        'characters',
        entity.id,
      ]);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.saving.set(false);
    }
  }

  async restore(
    entity: NarrativeEntity,
  ): Promise<void> {
    if (this.restoring()) {
      return;
    }

    this.restoring.set(entity.id);
    this.error.set('');

    try {
      await this.repository.restore(
        this.projectId,
        entity.id,
      );

      this.entities.update(
        items =>
          items.filter(
            item => item.id !== entity.id,
          ),
      );
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.restoring.set('');
    }
  }

  openEntity(entity: NarrativeEntity): void {
    this.releaseFocus();

    void this.router.navigate([
      '/projects',
      this.projectId,
      'characters',
      entity.id,
    ]);
  }

  releaseFocus(): void {
    const activeElement =
      document.activeElement;

    if (activeElement instanceof HTMLElement && activeElement.matches('input,textarea,[contenteditable="true"]')) {
      activeElement.blur();
    }
  }

  initial(entity: NarrativeEntity): string {
    return (
      entity.name.trim().charAt(0) || '?'
    ).toUpperCase();
  }

  emptyIcon(): string {
    if (this.search()) {
      return 'search';
    }

    if (this.mode() === 'TRASHED') {
      return 'trash-2';
    }

    if (this.mode() === 'FAVORITES') {
      return 'star';
    }

    return 'user-round';
  }

  emptyTitle(): string {
    if (this.search()) {
      return 'No encontramos personajes';
    }

    if (this.mode() === 'TRASHED') {
      return 'La papelera está vacía';
    }

    if (this.mode() === 'FAVORITES') {
      return 'Aún no hay favoritos';
    }

    return 'Tu historia espera a su elenco';
  }

  emptyMessage(): string {
    if (this.search()) {
      return uiText("Prueba con otro nombre o limpia la búsqueda.");
    }

    if (this.mode() === 'TRASHED') {
      return uiText("Los personajes que elimines aparecerán aquí para que puedas restaurarlos.");
    }

    if (this.mode() === 'FAVORITES') {
      return uiText("Marca como favoritos los personajes que quieras tener siempre a mano.");
    }

    return uiText("Crea a quienes moverán tu historia. Comienza con su nombre y desarrolla el resto cuando estés listo.");
  }

  private query(page: number) {
    return {
      projectId: this.projectId,
      typeKey: 'CHARACTER',
      search: this.search().trim(),
      page,
      status:
        this.mode() === 'TRASHED'
          ? 'TRASHED' as const
          : 'ACTIVE' as const,
      favoritesOnly:
        this.mode() === 'FAVORITES',
    };
  }

  private async resolveCharacterType():
    Promise<EntityTypeDefinition> {
    const existing =
      (
        await this.repository.listTypes(
          this.projectId,
        )
      ).find(
        item =>
          item.typeKey === 'CHARACTER',
      );

    return (
      existing ??
      this.repository.ensureSystemType(
        this.projectId,
        'CHARACTER',
      )
    );
  }
}
