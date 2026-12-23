import {AccessibleDialogDirective} from '../../shared/accessibility/dialog.directive';
import {localizedNumberFormat} from '../../shared/i18n/ui-locale';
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
import { Subscription } from 'rxjs';

import { humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { MediaRepository } from '../../data/repositories/media.repository';
import { resolvePortraitByEntity } from '../media/media.models';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { StatTileComponent } from '../../shared/design-system/primitives';
import {
  EntityTypeDefinition,
  NarrativeEntity,
} from '../entities/entity.models';
import {
  WORLD_TYPES,
  worldType,
} from './worldbuilding.catalog';

type ListMode = 'ACTIVE' | 'TRASHED';
type ViewMode = 'GRID' | 'LIST';
type SortMode = 'NAME' | 'FAVORITES';

const NUMBER_FORMATTER = localizedNumberFormat();

@Component({
  selector: 'app-worldbuilding',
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
      <div class="world-shell" data-scr-motion-page="world">
        <div class="world-main">
          <header class="world-header" data-scr-motion-node="heading">
            <app-visual-asset assetKey="worldStudioHero" [priority]="true" data-scr-motion-node="ambient" />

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

                <p class="eyebrow">{{ tr('Construcción del mundo') }}</p>

                <h1>{{ selectedDefinition()?.displayName || tr('Worldbuilding') }}</h1>

                <p class="page-description">
                  {{
                    selectedDefinition()?.description ||
                    tr('Diseña los lugares, culturas, criaturas y conceptos que sostienen tu historia.')
                  }}
                </p>
              </div>
            </div>

            @if (mode() === 'ACTIVE') {
              <div class="header-actions">
                <button
                  type="button"
                  class="secondary-header-button"
                  (click)="openTypeCreator()"
                >
                  <app-icon name="plus" size="17" />
                  
                  {{ tr('Nuevo tipo') }}
                </button>

                <button
                  type="button"
                  class="create-entity-button"
                  (click)="openEntityCreator()"
                  [disabled]="!selectedDefinition()"
                >
                  <app-icon name="plus" size="18" />
                  {{ tr('Crear {p0}', {p0: (currentSingular().toLowerCase())}) }}</button>
              </div>
            }
          </header>

          <section class="world-summary" [attr.aria-label]="tr('Resumen del worldbuilding')" data-scr-motion-node="panel">
            <app-stat-tile [value]="visibleCount()" [label]="tr('Elementos visibles')" icon="map-pin" />
            <app-stat-tile [value]="visibleFavoriteCount()" [label]="tr('Favoritos visibles')" icon="star" tone="gold" />
            <app-stat-tile [value]="visibleWithSummaryCount()" [label]="tr('Con descripción')" icon="book-text" [quiet]="true" />
            <app-stat-tile [value]="types().length" [label]="tr('Tipos disponibles')" icon="sparkles" [quiet]="true" />
          </section>

          <section class="type-library" [attr.aria-label]="tr('Tipos de contenido')" data-scr-motion-node="panel">
            <div class="type-library-heading">
              <div>
                <p class="eyebrow">{{ tr('Biblioteca del mundo') }}</p>
                <h2>{{ tr('Explora por categoría') }}</h2>
              </div>

              <button
                type="button"
                class="compact-add-type"
                (click)="openTypeCreator()"
                [disabled]="mode() === 'TRASHED'"
              >
                <app-icon name="plus" size="15" />
                
                {{ tr('Tipo personalizado') }}
              </button>
            </div>

            <nav class="type-tabs">
              @for (type of types(); track type.id) {
                <button
                  type="button"
                  [class.is-selected]="selectedType() === type.typeKey"
                  (click)="chooseType(type.typeKey)"
                >
                  <span class="type-initial">
                    {{ typeInitial(type) }}
                  </span>

                  <span class="type-tab-copy">
                    <strong>{{ type.displayName }}</strong>
                    <small>{{ type.singularName }}</small>
                  </span>
                </button>
              }
            </nav>
          </section>

          <section class="world-toolbar" [attr.aria-label]="tr('Herramientas del worldbuilding')" data-scr-motion-node="panel">
            <nav class="mode-tabs" [attr.aria-label]="tr('Estado del contenido')">
              <button
                type="button"
                [class.is-selected]="mode() === 'ACTIVE'"
                (click)="setMode('ACTIVE')"
              >
                
                {{ tr('Activos') }}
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
                id="worldbuilding-search"
                name="worldbuildingSearch"
                type="search"
                [value]="search()"
                (input)="setSearch($event)"
                [placeholder]="tr('Buscar {p0}...', {p0: (currentPlural().toLowerCase())})"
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
              [attr.aria-label]="tr('Mostrar orden y vista')"
            >
              <app-icon name="settings-2" size="18" />
              <span>{{ tr('Vista') }}</span>
            </button>
          </section>

          @if (filtersOpen()) {
            <section class="advanced-toolbar">
              <label>
                <span>{{ tr('Ordenar por') }}</span>

                <select
                  id="worldbuilding-sort"
                  name="worldbuildingSort"
                  [value]="sortMode()"
                  (change)="setSortMode($event)"
                >
                  <option value="NAME">{{ tr('Nombre') }}</option>
                  <option value="FAVORITES">{{ tr('Favoritos primero') }}</option>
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
                  
                  {{ tr('Tarjetas') }}
                </button>

                <button
                  type="button"
                  [class.is-selected]="viewMode() === 'LIST'"
                  (click)="viewMode.set('LIST')"
                  [attr.aria-label]="tr('Vista de lista')"
                >
                  <app-icon name="layout-list" size="18" />
                  
                  {{ tr('Lista') }}
                </button>
              </div>
            </section>
          }

          @if (error()) {
            <app-connection-state
              [compact]="true"
              [heading]="tr('Este mundo necesita conexión')"
              [message]="tr('No pudimos recuperar sus lugares, culturas y detalles. Cuando la conexión vuelva, el atlas seguirá esperándote.')"
              [showRetry]="true"
              (retry)="reload()"
            >
              <section class="error-state" role="alert">
                <span class="error-icon">
                  <app-icon name="alert-triangle" size="24" />
                </span>

                <div>
                  <strong>{{ tr('No pudimos cargar esta parte del mundo') }}</strong>
                  <p>{{ tr(error()) }}</p>
                </div>

                <button type="button" (click)="reload()">{{ tr('Reintentar') }}</button>
              </section>
            </app-connection-state>
          }

          @if (loading()) {
            <section class="loading-state" [attr.aria-label]="tr('Cargando worldbuilding')">
              <ion-spinner name="crescent" />

              <div>
                <strong>{{ tr('Cargando {p0}', {p0: (currentPlural().toLowerCase())}) }}</strong>
                <span>{{ tr('Preparando la información de tu mundo...') }}</span>
              </div>
            </section>

            <section class="world-grid skeleton-grid" aria-hidden="true">
              @for (item of skeletonItems; track item) {
                <article class="world-card skeleton-card">
                  <span class="skeleton skeleton-cover"></span>
                  <span class="skeleton skeleton-title"></span>
                  <span class="skeleton skeleton-line"></span>
                  <span class="skeleton skeleton-line short"></span>
                </article>
              }
            </section>
          } @else if (!error() && displayedEntities().length === 0) {
            <section class="empty-state">
              <app-visual-asset assetKey="emptyWorldbuilding" />

              <span class="empty-symbol">
                <app-icon [name]="emptyIcon()" size="50" />
              </span>

              <p class="eyebrow">
                {{
                  mode() === 'TRASHED'
                    ? tr('Recuperación')
                    : tr('Construcción narrativa')
                }}
              </p>

              <h2>{{ emptyTitle() }}</h2>
              <p>{{ emptyMessage() }}</p>

              <div class="empty-actions">
                @if (mode() === 'ACTIVE' && !search()) {
                  <button
                    type="button"
                    class="primary-action"
                    (click)="openEntityCreator()"
                  >
                    <app-icon name="plus" size="17" />
                    {{ tr('Crear {p0}', {p0: (currentSingular().toLowerCase())}) }}</button>

                  <button
                    type="button"
                    class="secondary-action"
                    (click)="openTypeCreator()"
                  >
                    
                    {{ tr('Crear tipo personalizado') }}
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

                @if (mode() === 'TRASHED' && !search()) {
                  <button
                    type="button"
                    class="secondary-action"
                    (click)="setMode('ACTIVE')"
                  >
                    
                    {{ tr('Volver al contenido activo') }}
                  </button>
                }
              </div>
            </section>
          } @else {
            <section
              class="world-grid"
              data-scr-motion-node="panel"
              [class.is-list]="viewMode() === 'LIST'"
              [attr.aria-label]="tr('Contenido del mundo')"
            >
              @for (entity of displayedEntities(); track entity.id) {
                <article class="world-card" data-scr-motion-node="card">
                  <button
                    type="button"
                    class="world-card-main"
                    (click)="openEntity(entity)"
                  >
                    <span
                      class="world-cover"
                      [class.is-visual]="isVisualType(entity)"
                      [style.view-transition-name]="'world-' + entity.id"
                    >
                      <span class="cover-orbit"></span>

                      @if (imageUrl(entity); as image) {
                        <img
                          class="world-image"
                          [src]="image"
                          [alt]="tr('Imagen de {p0}', {p0: (entity.name)})"
                          loading="lazy"
                          decoding="async"
                          (error)="onImageError(entity)"
                        />
                      } @else {
                        <!-- Conceptual types keep the domain glyph: an invented
                             photo would only cheapen a power or a religion. -->
                        <span class="world-glyph" aria-hidden="true">
                          <app-icon [name]="typeIcon(entity.typeKey)" size="30" />
                        </span>
                        <span class="world-initial">
                          {{ entityInitial(entity) }}
                        </span>
                      }

                      @if (entity.isFavorite) {
                        <span class="favorite-badge" [title]="tr('Favorito')">
                          <app-icon name="star" size="17" />
                        </span>
                      }
                    </span>

                    <span class="world-content">
                      <span class="world-heading">
                        <small>{{ typeLabel(entity.typeKey) }}</small>
                        <strong [style.view-transition-name]="'world-title-' + entity.id">{{ entity.name }}</strong>
                      </span>

                      @if (entity.summary) {
                        <p>{{ entity.summary }}</p>
                      } @else {
                        <p class="muted-copy">
                          
                          {{ tr('Este elemento todavía no tiene una descripción.') }}
                        </p>
                      }

                      <span class="world-meta">
                        <span>
                          <app-icon name="book-text" size="14" />
                          
                          {{ tr('Ficha de worldbuilding') }}
                        </span>

                        <span>
                          
                          {{ tr('Abrir ficha') }}
                          <span aria-hidden="true">→</span>
                        </span>
                      </span>
                    </span>
                  </button>

                  @if (mode() === 'TRASHED') {
                    <footer class="world-card-footer">
                      <button
                        type="button"
                        class="restore-button"
                        (click)="restore(entity)"
                        [disabled]="busyId() === entity.id"
                      >
                        <app-icon name="archive-restore" size="16" />
                        {{
                          busyId() === entity.id
                            ? tr('Restaurando...')
                            : tr('Restaurar elemento')
                        }}
                      </button>
                    </footer>
                  }
                </article>
              }
            </section>

            <footer class="results-footer">
              <span>
                {{ tr('{p0} {p1} visibles', {p0: (formatNumber(displayedEntities().length)), p1: (displayedEntities().length === 1
                    ? currentSingular().toLowerCase()
                    : currentPlural().toLowerCase())}) }}</span>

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
          class="panel-backdrop"
          role="presentation"
          (click)="cancelCreate()"
        ></div>

        <section
          class="side-panel scr-mobile-sheet"
          role="dialog"
          aria-modal="true" scrDialog (scrDialogDismiss)="cancelCreate()" [scrDialogBusy]="saving()"
          aria-labelledby="create-world-entity-title"
        >
          <header class="panel-header">
            <div>
              <p class="eyebrow">{{ tr('Creación rápida') }}</p>

              <h2 id="create-world-entity-title">
                {{ tr('Nuevo {p0}', {p0: (currentSingular().toLowerCase())}) }}</h2>

              <p>
                
                {{ tr('Define la idea principal ahora y completa los detalles en su ficha.') }}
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

          <form [formGroup]="createForm" (ngSubmit)="createEntity()">
            <label>
              <span>{{ tr('Nombre') }}</span>

              <input
                id="world-entity-name"
                name="worldEntityName"
                formControlName="name"
                maxlength="120"
                autocomplete="off"
                [placeholder]="tr('Nombre del {p0}', {p0: (currentSingular().toLowerCase())})"
              />

              @if (
                createForm.controls.name.touched &&
                createForm.controls.name.hasError('required')
              ) {
                <small class="field-error">{{ tr('El nombre es obligatorio.') }}</small>
              }
            </label>

            <label>
              <span>{{ tr('Descripción breve opcional') }}</span>

              <textarea
                id="world-entity-summary"
                name="worldEntitySummary"
                formControlName="summary"
                maxlength="1000"
                rows="7"
                [placeholder]="tr('¿Qué es y por qué importa dentro de tu mundo?')"
              ></textarea>

              <small class="character-count">
                {{ createForm.controls.summary.value.length }}/1000
              </small>
            </label>

            @if (error()) {
              <p class="form-error" role="alert">{{ tr(error()) }}</p>
            }

            <footer class="panel-actions">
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
                [disabled]="createForm.invalid || saving()"
              >
                @if (saving()) {
                  <ion-spinner name="crescent" />
                  
                  {{ tr('Creando...') }}
                } @else {
                  <app-icon name="plus" size="17" />
                  {{ tr('Crear {p0}', {p0: (currentSingular().toLowerCase())}) }}}
              </button>
            </footer>
          </form>
        </section>
      }

      @if (typeCreator()) {
        <div
          class="panel-backdrop"
          role="presentation"
          (click)="cancelTypeCreate()"
        ></div>

        <section
          class="side-panel scr-mobile-sheet"
          role="dialog"
          aria-modal="true" scrDialog (scrDialogDismiss)="cancelTypeCreate()" [scrDialogBusy]="savingType()"
          aria-labelledby="create-world-type-title"
        >
          <header class="panel-header">
            <div>
              <p class="eyebrow">{{ tr('Estructura personalizada') }}</p>
              <h2 id="create-world-type-title">{{ tr('Nuevo tipo de contenido') }}</h2>
              <p>
                
                {{ tr('Crea fichas para vehículos, festividades, tecnologías o cualquier concepto propio.') }}
              </p>
            </div>

            <button
              type="button"
              class="close-panel"
              (click)="cancelTypeCreate()"
              [attr.aria-label]="tr('Cerrar creación de tipo')"
            >
              ×
            </button>
          </header>

          <form [formGroup]="typeForm" (ngSubmit)="createType()">
            <label>
              <span>{{ tr('Nombre singular') }}</span>

              <input
                id="world-type-singular"
                name="worldTypeSingular"
                formControlName="singular"
                maxlength="80"
                autocomplete="off"
                [placeholder]="tr('Vehículo')"
              />
            </label>

            <label>
              <span>{{ tr('Nombre plural') }}</span>

              <input
                id="world-type-plural"
                name="worldTypePlural"
                formControlName="plural"
                maxlength="80"
                autocomplete="off"
                [placeholder]="tr('Vehículos')"
              />
            </label>

            <label>
              <span>{{ tr('Descripción opcional') }}</span>

              <textarea
                id="world-type-description"
                name="worldTypeDescription"
                formControlName="description"
                maxlength="300"
                rows="5"
                [placeholder]="tr('¿Qué clase de elementos guardarás aquí?')"
              ></textarea>

              <small class="character-count">
                {{ typeForm.controls.description.value.length }}/300
              </small>
            </label>

            @if (error()) {
              <p class="form-error" role="alert">{{ tr(error()) }}</p>
            }

            <footer class="panel-actions">
              <button
                type="button"
                class="secondary-action"
                (click)="cancelTypeCreate()"
              >
                
                {{ tr('Cancelar') }}
              </button>

              <button
                type="submit"
                class="primary-action"
                [disabled]="typeForm.invalid || savingType()"
              >
                @if (savingType()) {
                  <ion-spinner name="crescent" />
                  
                  {{ tr('Creando...') }}
                } @else {
                  <app-icon name="plus" size="17" />
                  
                  {{ tr('Crear tipo') }}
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
      --world-bg: var(
        --scr-app-bg,
        var(--ion-background-color, #17151c)
      );
      --world-panel: var(
        --scr-panel-bg,
        var(--scr-surface, #24212b)
      );
      --world-panel-soft: var(
        --scr-panel-soft,
        var(--scr-surface-soft, #302b3b)
      );
      --world-text: var(
        --scr-text-primary,
        var(--ion-text-color, #f5f0fa)
      );
      --world-muted: var(
        --scr-text-secondary,
        var(--scr-muted, #b9b1c2)
      );
      --world-border: var(
        --scr-border-soft,
        var(--scr-border, #40394c)
      );
      --world-border-strong: var(
        --scr-border-strong,
        color-mix(
          in srgb,
          var(--scr-primary, #8a63ff) 42%,
          var(--world-border)
        )
      );
      --world-accent: var(--scr-primary, #8a63ff);
      --world-accent-soft: var(--scr-primary-dark, #b4a4ff);
      --world-danger: var(--scr-danger, #d95169);
      --world-success: var(--scr-success, #4fac7a);

      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
      overflow: hidden;
      color: var(--world-text);
      background: transparent;
    }

    :host.ion-page {
      flex-direction: column !important;
    }

    ion-content {
      flex: 1 1 auto;
      width: 100%;
      height: 100%;
      min-height: 0;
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

    .world-shell {
      width: 100%;
      min-height: 100%;
      display: flex;
      background: transparent;
    }

    .world-main {
      flex: 1 1 auto;
      min-width: 0;
      min-height: 100%;
      padding:
        max(25px, env(safe-area-inset-top))
        clamp(20px, 3.5vw, 54px)
        max(38px, env(safe-area-inset-bottom));
    }

    .world-header {
      position: relative;
      isolation: isolate;
      overflow: hidden;
      max-width: 1400px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 24px;
      margin: 0 auto;
      padding: 12px 0 24px;
      border: 0;
      border-bottom: 1px solid var(--scr-border-strong);
      border-radius: 0;
      background: transparent;
    }

    .world-header app-visual-asset,
    .empty-state app-visual-asset {
      z-index: 0;
      opacity: .14;
    }

    .world-header > :not(app-visual-asset),
    .empty-state > :not(app-visual-asset) {
      position: relative;
      z-index: 1;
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
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel);
      color: var(--world-text);
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      margin-bottom: 24px;
      color: var(--world-accent-soft);
      text-decoration: none;
      font-size: var(--scr-type-small);
    }

    .eyebrow {
      margin: 0;
      color: var(--world-accent-soft);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
      letter-spacing: 0;
      text-transform: uppercase;
    }

    .world-header h1 {
      margin: 7px 0 5px;
      font-family: var(--scr-font-editorial);
      font-size: var(--scr-type-display);
      font-weight: var(--scr-weight-medium);
      line-height: var(--scr-leading-snug);
      letter-spacing: 0;
    }

    .page-description {
      max-width: 690px;
      margin: 14px 0 0;
      color: var(--world-muted);
      font-size: var(--scr-type-body);
      line-height: var(--scr-leading-normal);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .create-entity-button,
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
          var(--world-accent) 55%,
          transparent
        );
      border-radius: var(--scr-radius-md);
      background: var(--scr-accent);
      color: var(--scr-text-on-accent);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
      box-shadow: var(--scr-inset-rule),var(--scr-contact-shadow);
    }

    .secondary-header-button,
    .secondary-action {
      min-height: 45px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0 17px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel-soft);
      color: var(--world-text);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
    }

    .world-summary {
      max-width: 1400px;
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin: 30px auto 16px;
    }






    .type-library {
      max-width: 1400px;
      margin: 0 auto 12px;
      padding: 16px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel);
    }

    .type-library-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 13px;
    }

    .type-library-heading h2 {
      margin: 5px 0 0;
      font-family: var(--scr-font-editorial);
      font-size: 1.4rem;
      font-weight: var(--scr-weight-medium);
    }

    .compact-add-type {
      min-height: 39px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 0 13px;
      border: 1px dashed var(--world-border-strong);
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--world-accent-soft);
      cursor: pointer;
    }

    .type-tabs {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding-bottom: 3px;
    }

    .type-tabs button {
      min-width: 168px;
      min-height: 63px;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel-soft);
      color: var(--world-text);
      text-align: left;
      cursor: pointer;
    }

    .type-tabs button.is-selected {
      border-color: var(--world-border-strong);
      background:
        color-mix(
          in srgb,
          var(--world-accent) 12%,
          var(--world-panel)
        );
      box-shadow:
        inset 0 0 0 1px
        color-mix(
          in srgb,
          var(--world-accent) 16%,
          transparent
        );
    }

    .type-initial {
      width: 39px;
      height: 39px;
      display: grid;
      place-items: center;
      border-radius: var(--scr-radius-md);
      background:
        color-mix(
          in srgb,
          var(--world-accent) 11%,
          var(--world-panel)
        );
      color: var(--world-accent-soft);
      font-family: var(--scr-font-editorial);
      font-size: 1.1rem;
    }

    .type-tab-copy {
      min-width: 0;
      display: grid;
      gap: 3px;
    }

    .type-tab-copy strong,
    .type-tab-copy small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .type-tab-copy strong {
      font-size: var(--scr-type-micro);
    }

    .type-tab-copy small {
      color: var(--world-muted);
      font-size: var(--scr-type-eyebrow);
    }

    .world-toolbar {
      max-width: 1400px;
      display: grid;
      grid-template-columns: auto minmax(220px, 1fr) auto;
      align-items: center;
      gap: 12px;
      margin: 0 auto;
      padding: 12px 0;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel);
    }

    .mode-tabs,
    .view-control {
      display: flex;
      gap: 5px;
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
      color: var(--world-muted);
      white-space: nowrap;
      cursor: pointer;
    }

    .mode-tabs button.is-selected,
    .filter-toggle.is-active,
    .view-control button.is-selected {
      border-color:
        color-mix(
          in srgb,
          var(--world-accent) 38%,
          transparent
        );
      background:
        color-mix(
          in srgb,
          var(--world-accent) 13%,
          var(--world-panel)
        );
      color: var(--world-accent-soft);
    }

    .search-control {
      min-height: 44px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 0 13px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel-soft);
      color: var(--world-muted);
    }

    .search-control:focus-within {
      border-color: var(--world-border-strong);
      box-shadow:
        0 0 0 3px
        color-mix(
          in srgb,
          var(--world-accent) 10%,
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
      color: var(--world-text);
    }

    .clear-search {
      width: 27px;
      height: 27px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: var(--scr-radius-xs);
      background: transparent;
      color: var(--world-muted);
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
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel);
    }

    .advanced-toolbar label {
      min-width: 210px;
      display: grid;
      gap: 6px;
    }

    .advanced-toolbar label > span {
      color: var(--world-muted);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
    }

    .advanced-toolbar select {
      width: 100%;
      min-height: 42px;
      padding: 0 11px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-sm);
      background: var(--world-panel-soft);
      color: var(--world-text);
    }

    .error-state,
    .loading-state {
      max-width: 1400px;
      display: flex;
      align-items: center;
      gap: 13px;
      margin: 17px auto;
      padding: 17px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel);
    }

    .error-state {
      border-color:
        color-mix(
          in srgb,
          var(--world-danger) 32%,
          var(--world-border)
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
          var(--world-danger) 12%,
          var(--world-panel)
        );
      color: var(--world-danger);
    }

    .error-state > div {
      min-width: 0;
      flex: 1;
    }

    .error-state p {
      margin: 4px 0 0;
      color: var(--world-muted);
    }

    .error-state button {
      min-height: 38px;
      padding: 0 14px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-sm);
      background: var(--world-panel-soft);
      color: var(--world-text);
      cursor: pointer;
    }

    .loading-state {
      justify-content: center;
      margin-top: 23px;
    }

    .loading-state ion-spinner {
      color: var(--world-accent);
    }

    .loading-state > div {
      display: grid;
      gap: 3px;
    }

    .loading-state span {
      color: var(--world-muted);
      font-size: var(--scr-type-micro);
    }

    .world-grid {
      max-width: 1400px;
      display: grid;
      grid-template-columns:
        repeat(auto-fill, minmax(255px, 1fr));
      gap: 13px;
      margin: 17px auto 0;
    }

    .world-card {
      min-width: 0;
      overflow: hidden;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      background: var(--world-panel);
      transition:
        transform 160ms ease,
        border-color 160ms ease,
        box-shadow 160ms ease;
    }

    .world-card:hover {
      transform: translateY(-3px);
      border-color: var(--world-border-strong);
      box-shadow:
        0 17px 34px
        color-mix(in srgb, #000 18%, transparent);
    }

    .world-card-main {
      width: 100%;
      display: block;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }

    .world-cover {
      position: relative;
      min-height: 165px;
      display: grid;
      place-items: center;
      overflow: hidden;
      border-bottom: 1px solid var(--world-border);
      background:
        radial-gradient(
          circle at 50% 42%,
          color-mix(
            in srgb,
            var(--world-accent) 25%,
            transparent
          ),
          transparent 29%
        ),
        linear-gradient(
          145deg,
          color-mix(
            in srgb,
            var(--world-panel-soft) 91%,
            var(--world-accent) 9%
          ),
          var(--world-panel)
        );
    }

    .cover-orbit {
      position: absolute;
      width: 125px;
      height: 125px;
      border: 1px solid
        color-mix(
          in srgb,
          var(--world-accent) 18%,
          transparent
        );
      border-radius: 50%;
      box-shadow:
        0 0 50px
        color-mix(
          in srgb,
          var(--world-accent) 17%,
          transparent
        );
    }

    /* A place, culture, creature or species fills its plate with its own
       image. Everything else keeps the glyph, so the grid reads as a world
       with landmarks in it rather than a wall of identical thumbnails. */
    .world-image {
      position: absolute;
      inset: 0;
      z-index: 1;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center 40%;
    }

    .world-glyph {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      color: var(--scr-accent-quiet);
      opacity: .2;
    }

    .world-cover.is-visual .cover-orbit { opacity: .35; }

    .world-initial {
      position: relative;
      z-index: 1;
      width: 76px;
      height: 76px;
      display: grid;
      place-items: center;
      border: 1px solid
        color-mix(
          in srgb,
          var(--world-accent) 34%,
          transparent
        );
      border-radius: 24px;
      background:
        color-mix(
          in srgb,
          var(--world-accent) 13%,
          var(--world-panel)
        );
      color: var(--world-accent-soft);
      font-family: var(--scr-font-editorial);
      font-size: 2.35rem;
      box-shadow:
        0 14px 30px
        color-mix(in srgb, #000 23%, transparent);
    }

    .favorite-badge {
      position: absolute;
      z-index: 2;
      top: 12px;
      right: 12px;
      color: var(--scr-gold);
      filter: drop-shadow(0 0 9px rgba(242, 193, 92, .32));
    }

    .world-content {
      display: grid;
      gap: 12px;
      padding: 16px;
    }

    .world-heading {
      min-width: 0;
      display: grid;
      gap: 4px;
    }

    .world-heading small {
      overflow: hidden;
      color: var(--world-accent-soft);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-bold);
      letter-spacing: 0;
      text-overflow: ellipsis;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .world-heading strong {
      overflow: hidden;
      font-family: var(--scr-font-editorial);
      font-size: 1.25rem;
      font-weight: var(--scr-weight-medium);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .world-content p {
      min-height: 43px;
      display: -webkit-box;
      overflow: hidden;
      margin: 0;
      color: var(--world-muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }

    .world-content p.muted-copy {
      opacity: .72;
    }

    .world-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 11px;
      border-top: 1px solid var(--world-border);
      color: var(--world-muted);
      font-size: var(--scr-type-eyebrow);
    }

    .world-meta > span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .world-card-footer {
      padding: 10px;
      border-top: 1px solid var(--world-border);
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
          var(--world-success) 35%,
          var(--world-border)
        );
      border-radius: var(--scr-radius-sm);
      background:
        color-mix(
          in srgb,
          var(--world-success) 8%,
          var(--world-panel)
        );
      color: var(--world-success);
      font-weight: var(--scr-weight-bold);
      cursor: pointer;
    }

    .world-grid.is-list {
      grid-template-columns: 1fr;
    }

    .world-grid.is-list .world-card-main {
      display: grid;
      grid-template-columns: 118px minmax(0, 1fr);
      align-items: stretch;
    }

    .world-grid.is-list .world-cover {
      min-height: 132px;
      border-right: 1px solid var(--world-border);
      border-bottom: 0;
    }

    .world-grid.is-list .world-initial {
      width: 61px;
      height: 61px;
      border-radius: var(--scr-radius-xl);
      font-size: 1.9rem;
    }

    .world-grid.is-list .world-content p {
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
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-lg);
      background:
        radial-gradient(
          circle at 50% 35%,
          color-mix(
            in srgb,
            var(--world-accent) 10%,
            transparent
          ),
          transparent 35%
        ),
        var(--world-panel);
      text-align: center;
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
          var(--world-accent) 24%,
          transparent
        );
      border-radius: 31px;
      background:
        color-mix(
          in srgb,
          var(--world-accent) 9%,
          var(--world-panel)
        );
      color: var(--world-accent-soft);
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
      color: var(--world-muted);
      line-height: var(--scr-leading-relaxed);
    }

    .empty-actions {
      display: flex;
      justify-content: center;
      gap: 10px;
      margin-top: 13px;
    }

    .results-footer {
      max-width: 1400px;
      min-height: 68px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin: 12px auto 0;
      color: var(--world-muted);
      font-size: var(--scr-type-micro);
    }

    .load-more-button {
      min-height: 42px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 0 16px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-sm);
      background: var(--world-panel);
      color: var(--world-text);
      cursor: pointer;
    }

    .load-more-button ion-spinner {
      width: 17px;
      height: 17px;
      color: var(--world-accent);
    }

    .skeleton-card {
      min-height: 320px;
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
          var(--world-panel-soft),
          color-mix(
            in srgb,
            var(--world-panel-soft) 75%,
            var(--world-accent) 8%
          ),
          var(--world-panel-soft)
        );
      background-size: 200% 100%;
      animation: shimmer 1.25s linear infinite;
    }

    .skeleton-cover {
      height: 160px;
      margin-bottom: 18px;
    }

    .skeleton-title {
      width: 64%;
      height: 20px;
      margin-bottom: 12px;
    }

    .skeleton-line {
      width: 100%;
      height: 12px;
      margin-top: 9px;
    }

    .skeleton-line.short {
      width: 52%;
    }

    .panel-backdrop {
      position: fixed;
      inset: 0;
      z-index: 190;
      background: rgba(0, 0, 0, .58);
      backdrop-filter: var(--scr-glass-blur-soft);
    }

    .side-panel {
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
      border-left: 1px solid var(--world-border-strong);
      background: var(--world-panel);
      box-shadow: -24px 0 60px rgba(0, 0, 0, .34);
      animation: panel-in 180ms ease-out;
    }

    .panel-header {
      display: flex;
      align-items: flex-start;
      gap: 18px;
      margin-bottom: 25px;
    }

    .panel-header > div {
      flex: 1;
    }

    .panel-header h2 {
      margin: 7px 0 4px;
      font-family: var(--scr-font-editorial);
      font-size: 2rem;
      font-weight: var(--scr-weight-medium);
    }

    .panel-header p:last-child {
      margin: 0;
      color: var(--world-muted);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
    }

    .close-panel {
      width: 38px;
      height: 38px;
      display: grid;
      place-items: center;
      flex: none;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-sm);
      background: var(--world-panel-soft);
      color: var(--world-muted);
      font-size: 1.35rem;
      cursor: pointer;
    }

    .side-panel form {
      display: grid;
      gap: 18px;
    }

    .side-panel label {
      position: relative;
      display: grid;
      gap: 8px;
      color: var(--world-text);
      font-size: var(--scr-type-micro);
      font-weight: var(--scr-weight-bold);
    }

    .side-panel input,
    .side-panel textarea {
      width: 100%;
      min-height: 49px;
      padding: 13px 14px;
      border: 1px solid var(--world-border);
      border-radius: var(--scr-radius-md);
      outline: 0;
      background: var(--world-panel-soft);
      color: var(--world-text);
      resize: vertical;
    }

    .side-panel input:focus,
    .side-panel textarea:focus {
      border-color: var(--world-border-strong);
      box-shadow:
        0 0 0 3px
        color-mix(
          in srgb,
          var(--world-accent) 10%,
          transparent
        );
    }

    .side-panel textarea {
      min-height: 140px;
      padding-bottom: 27px;
    }

    .character-count {
      position: absolute;
      right: 12px;
      bottom: 9px;
      color: var(--world-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-medium);
    }

    .field-error,
    .form-error {
      color: var(--world-danger);
    }

    .form-error {
      margin: 0;
      padding: 11px;
      border: 1px solid
        color-mix(
          in srgb,
          var(--world-danger) 25%,
          transparent
        );
      border-radius: var(--scr-radius-sm);
      background:
        color-mix(
          in srgb,
          var(--world-danger) 8%,
          var(--world-panel)
        );
    }

    .panel-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 5px;
    }

    .primary-action:disabled,
    .secondary-action:disabled,
    .secondary-header-button:disabled,
    .compact-add-type:disabled,
    .create-entity-button:disabled,
    .restore-button:disabled,
    .load-more-button:disabled {
      opacity: .5;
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

    @media (max-width: 1120px) {
      .world-summary {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .world-toolbar {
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

      .world-main {
        width: 100%;
        padding-inline: max(17px, var(--scr-safe-left)) max(17px, var(--scr-safe-right));
      }

      .header-actions {
        align-items: stretch;
        flex-direction: column;
      }

      .secondary-header-button,
      .create-entity-button {
        min-height: var(--scr-touch-target);
        padding-inline: 13px;
      }
    }

    @media (max-width: 600px) {
      .side-panel {
        top: auto;
        right: var(--scr-safe-right);
        bottom: 0;
        left: var(--scr-safe-left);
        width: auto;
        height: auto;
        max-height: var(--scr-mobile-sheet-max-block);
        padding: 20px max(16px, var(--scr-safe-right)) max(20px, var(--scr-safe-bottom)) max(16px, var(--scr-safe-left));
        border: 1px solid var(--world-border-strong);
        border-bottom: 0;
        border-radius: var(--scr-radius-xl) var(--scr-radius-xl) 0 0;
        animation: panel-sheet-in var(--scr-duration-drawer) var(--scr-ease-enter);
      }

      .close-panel { width: var(--scr-touch-target); height: var(--scr-touch-target); }

      .world-header {
        align-items: stretch;
        flex-direction: column;
      }

      .header-actions {
        width: 100%;
      }

      .secondary-header-button,
      .create-entity-button {
        width: 100%;
      }

      .world-summary {
        grid-template-columns: 1fr 1fr;
      }



      .type-library-heading {
        align-items: stretch;
        flex-direction: column;
      }

      .compact-add-type {
        width: 100%;
        justify-content: center;
      }

      .world-toolbar {
        grid-template-columns: 1fr;
      }

      .mode-tabs,
      .search-control,
      .filter-toggle {
        width: 100%;
        grid-column: auto;
      }

      .filter-toggle {
        min-height: var(--scr-touch-target);
      }

      .advanced-toolbar {
        align-items: stretch;
        flex-direction: column;
      }

      .advanced-toolbar label {
        width: 100%;
        min-width: 0;
      }

      .view-control {
        width: 100%;
      }

      .view-control button {
        flex: 1;
      }

      .world-grid {
        grid-template-columns: 1fr;
      }

      .world-grid.is-list .world-card-main {
        grid-template-columns: 96px minmax(0, 1fr);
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

      .side-panel {
        width: 100%;
      }
    }

    @media (max-width: 380px) {
      .world-summary {
        grid-template-columns: 1fr;
      }

      .panel-actions {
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
export class WorldbuildingPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;

  readonly types = signal<EntityTypeDefinition[]>([]);
  readonly entities = signal<NarrativeEntity[]>([]);
  readonly selectedType = signal('PLACE');
  readonly mode = signal<ListMode>('ACTIVE');
  readonly creating = signal(false);
  readonly typeCreator = signal(false);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly saving = signal(false);
  readonly savingType = signal(false);
  readonly busyId = signal('');
  readonly hasMore = signal(false);
  readonly search = signal('');
  readonly error = signal('');
  readonly filtersOpen = signal(false);
  readonly viewMode = signal<ViewMode>('GRID');
  readonly sortMode = signal<SortMode>('NAME');

  readonly skeletonItems = [1, 2, 3, 4, 5, 6];

  readonly selectedDefinition = computed(
    () =>
      this.types().find(
        type => type.typeKey === this.selectedType(),
      ),
  );

  readonly displayedEntities = computed(() => {
    const items = [...this.entities()];

    if (this.sortMode() === 'FAVORITES') {
      items.sort((first, second) => {
        const favoriteDifference =
          Number(second.isFavorite) -
          Number(first.isFavorite);

        if (favoriteDifference !== 0) {
          return favoriteDifference;
        }

        return first.name.localeCompare(
          second.name,
          'es',
          { sensitivity: 'base' },
        );
      });

      return items;
    }

    items.sort((first, second) =>
      first.name.localeCompare(
        second.name,
        'es',
        { sensitivity: 'base' },
      ),
    );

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

  readonly visibleWithSummaryCount = computed(
    () =>
      this.displayedEntities().filter(
        entity => Boolean(entity.summary?.trim()),
      ).length,
  );

  readonly currentSingular = computed(
    () =>
      this.selectedDefinition()?.singularName ||
      worldType(this.selectedType())?.singular ||
      'Elemento',
  );

  readonly currentPlural = computed(
    () =>
      this.selectedDefinition()?.displayName ||
      'Elementos',
  );

  readonly createForm;
  readonly typeForm;

  private page = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private requestVersion = 0;
  private routeStateInitialized = false;
  private destroyed = false;
  private readonly subscriptions = new Subscription();

  /**
   * Types whose entries earn a picture. Places, cultures, creatures and species
   * are visual by nature; objects, powers, organisations and religions are
   * concepts, and a stock photo only cheapens them — those keep icon and colour.
   */
  private static readonly VISUAL_TYPES = new Set(['PLACE', 'CULTURE', 'CREATURE', 'SPECIES']);

  /** entityId → signed image URL, resolved only for the visible entity pages. */
  readonly images = signal<ReadonlyMap<string, string>>(new Map());

  constructor(
    private readonly route: ActivatedRoute,
    fb: FormBuilder,
    private readonly repository: EntityRepository,
    private readonly router: Router,
    private readonly media: MediaRepository,
    private readonly motion: ScriptoriaMotionService,
  ) {
    this.projectId =
      this.route.snapshot.paramMap.get('projectId') ?? '';

    this.createForm = fb.nonNullable.group({
      name: [
        '',
        [
          Validators.required,
          Validators.maxLength(120),
        ],
      ],
      summary: [
        '',
        Validators.maxLength(1000),
      ],
    });

    this.typeForm = fb.nonNullable.group({
      singular: [
        '',
        [
          Validators.required,
          Validators.maxLength(80),
        ],
      ],
      plural: [
        '',
        [
          Validators.required,
          Validators.maxLength(80),
        ],
      ],
      description: [
        '',
        Validators.maxLength(300),
      ],
    });
  }

  ngOnInit(): void {
    void this.initialize();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.searchTimer);
    this.subscriptions.unsubscribe();
    this.requestVersion++;
  }

  /* ── Imágenes del mundo ───────────────────────────────────────── */

  /** True when this type earns a picture rather than an icon. */
  isVisualType(entity: NarrativeEntity): boolean {
    return WorldbuildingPage.VISUAL_TYPES.has(entity.typeKey);
  }

  imageUrl(entity: NarrativeEntity): string | null {
    if (!this.isVisualType(entity)) return null;
    return this.images().get(entity.id) ?? null;
  }

  /** A signed URL can expire between read and paint; fall back, never break. */
  onImageError(entity: NarrativeEntity): void {
    this.images.update(current => {
      if (!current.has(entity.id)) return current;
      const next = new Map(current);
      next.delete(entity.id);
      return next;
    });
  }

  /**
   * One batched media read for the visible page. Failures are swallowed:
   * an unauthorised image must never blank the world behind it.
   */
  private async loadImages(
    entities: readonly NarrativeEntity[],
    replace = false,
    request = this.requestVersion,
  ): Promise<void> {
    if (!this.projectId) return;
    const visualEntities = entities.filter((entity) => this.isVisualType(entity));
    if (!visualEntities.length) {
      if (replace && request === this.requestVersion) this.images.set(new Map());
      return;
    }

    try {
      const assets = await this.media.list({
        projectId: this.projectId,
        entityIds: visualEntities.map((entity) => entity.id),
      });
      const resolved = resolvePortraitByEntity(visualEntities, assets);
      if (request !== this.requestVersion) return;
      if (replace) {
        this.images.set(resolved);
      } else {
        this.images.update((current) => new Map([...current, ...resolved]));
      }
    } catch {
      if (replace) this.images.set(new Map());
    }
  }

  async chooseType(typeKey: string): Promise<void> {
    if (
      !this.types().some(
        type => type.typeKey === typeKey,
      )
    ) {
      this.error.set(
        uiText("El tipo de contenido solicitado no existe en este proyecto."),
      );
      return;
    }

    if (
      typeKey === this.selectedType() &&
      this.route.snapshot.queryParamMap.get('type') === typeKey
    ) {
      return;
    }

    this.releaseFocus();

    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { type: typeKey },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setMode(mode: ListMode): void {
    if (mode === this.mode()) {
      return;
    }

    this.mode.set(mode);
    this.creating.set(false);
    this.typeCreator.set(false);
    this.error.set('');
    void this.reload();
  }

  setSearch(event: Event): void {
    const value =
      (event.target as HTMLInputElement).value;

    this.search.set(value);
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

  setSortMode(event: Event): void {
    this.sortMode.set(
      (event.target as HTMLSelectElement).value as SortMode,
    );
  }

  toggleFilters(): void {
    this.filtersOpen.update(value => !value);
  }

  openEntityCreator(): void {
    if (
      this.mode() !== 'ACTIVE' ||
      !this.selectedDefinition()
    ) {
      return;
    }

    this.error.set('');
    this.typeCreator.set(false);
    this.creating.set(true);
    this.releaseFocus();
  }

  openTypeCreator(): void {
    if (this.mode() !== 'ACTIVE') {
      return;
    }

    this.error.set('');
    this.creating.set(false);
    this.typeCreator.set(true);
    this.releaseFocus();
  }

  cancelCreate(): void {
    if(this.saving())return;
    this.creating.set(false);
    this.createForm.reset({
      name: '',
      summary: '',
    });
    this.error.set('');
  }

  cancelTypeCreate(): void {
    if(this.savingType())return;
    this.typeCreator.set(false);
    this.typeForm.reset({
      singular: '',
      plural: '',
      description: '',
    });
    this.error.set('');
  }

  async reload(): Promise<void> {
    const request = ++this.requestVersion;

    this.loadingMore.set(false);
    this.loading.set(true);
    this.error.set('');

    if (
      !this.projectId ||
      !this.selectedType()
    ) {
      this.entities.set([]);
      this.hasMore.set(false);
      this.loading.set(false);
      this.motion.refreshActivePage();
      return;
    }

    try {
      const result =
        await this.repository.list(
          this.query(0),
        );

      if (request !== this.requestVersion) {
        return;
      }

      this.page = 0;
      this.entities.set(result.items);
      this.hasMore.set(result.hasMore);
      await this.loadImages(result.items, true);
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

  async loadMore(): Promise<void> {
    if (
      !this.hasMore() ||
      this.loadingMore()
    ) {
      return;
    }

    const request = this.requestVersion;
    this.loadingMore.set(true);
    this.error.set('');

    const next = this.page + 1;

    try {
      const result =
        await this.repository.list(
          this.query(next),
        );

      if (request !== this.requestVersion) {
        return;
      }

      this.page = next;
      this.entities.update(
        items => [...items, ...result.items],
      );
      this.hasMore.set(result.hasMore);
      await this.loadImages(result.items);
    } catch (error) {
      if (request === this.requestVersion) {
        this.error.set(humanError(error));
      }
    } finally {
      if (request === this.requestVersion) {
        this.loadingMore.set(false);
      }
    }
  }

  async createEntity(): Promise<void> {
    this.createForm.markAllAsTouched();

    if (
      this.createForm.invalid ||
      this.saving()
    ) {
      return;
    }

    const type = this.selectedDefinition();

    if (!type) {
      this.error.set(
        uiText("No encontramos el tipo de contenido seleccionado."),
      );
      return;
    }

    this.saving.set(true);
    this.error.set('');

    try {
      const value =
        this.createForm.getRawValue();

      const entity =
        await this.repository.create({
          projectId: this.projectId,
          entityTypeId: type.id,
          typeKey: type.typeKey,
          name: value.name.trim(),
          summary: value.summary.trim(),
          data: {
            details: {},
          },
        });

      this.createForm.reset({
        name: '',
        summary: '',
      });

      this.creating.set(false);
      this.releaseFocus();

      await this.router.navigate([
        '/projects',
        this.projectId,
        'worldbuilding',
        entity.id,
      ]);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.saving.set(false);
    }
  }

  async createType(): Promise<void> {
    this.typeForm.markAllAsTouched();

    if (
      this.typeForm.invalid ||
      this.savingType()
    ) {
      return;
    }

    this.savingType.set(true);
    this.error.set('');

    try {
      const value =
        this.typeForm.getRawValue();

      const typeKey =
        this.uniqueTypeKey(value.singular);

      const type =
        await this.repository.createType({
          projectId: this.projectId,
          typeKey,
          displayName: value.plural.trim(),
          singularName: value.singular.trim(),
          description: value.description.trim(),
          config: {
            worldbuilding: true,
          },
        });

      this.types.update(
        items => [...items, type],
      );

      this.typeForm.reset({
        singular: '',
        plural: '',
        description: '',
      });

      this.typeCreator.set(false);

      await this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { type: type.typeKey },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.savingType.set(false);
    }
  }

  async restore(
    entity: NarrativeEntity,
  ): Promise<void> {
    if (this.busyId()) {
      return;
    }

    this.busyId.set(entity.id);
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
      this.busyId.set('');
    }
  }

  openEntity(entity: NarrativeEntity): void {
    this.releaseFocus();

    void this.router.navigate([
      '/projects',
      this.projectId,
      'worldbuilding',
      entity.id,
    ]);
  }

  /**
   * Domain glyph for a conceptual type. Prefers the icon the project's own
   * entity type carries, so a custom type keeps whatever it was given.
   */
  typeIcon(typeKey: string): string {
    const configured = this.types().find(type => type.typeKey === typeKey)?.icon?.trim();
    if (configured) return configured;

    const glyphs: Record<string, string> = {
      PLACE: 'scr-place',
      OBJECT: 'scr-object',
      POWER: 'scr-power',
      ORGANIZATION: 'scr-organization',
      CULTURE: 'palette',
      SPECIES: 'leaf',
      RELIGION: 'sparkles',
      CREATURE: 'paw-print',
      CHARACTER: 'scr-character',
    };
    return glyphs[typeKey] ?? 'scr-place';
  }

  typeLabel(typeKey: string): string {
    return (
      this.types().find(
        type => type.typeKey === typeKey,
      )?.singularName ??
      worldType(typeKey)?.singular ??
      typeKey
    );
  }

  typeInitial(type: EntityTypeDefinition): string {
    return (
      type.displayName.trim().charAt(0) || '?'
    ).toUpperCase();
  }

  entityInitial(entity: NarrativeEntity): string {
    return (
      entity.name.trim().charAt(0) || '?'
    ).toUpperCase();
  }

  formatNumber(value: number): string {
    return NUMBER_FORMATTER.format(
      Math.max(0, value),
    );
  }

  emptyIcon(): string {
    if (this.search()) {
      return 'search';
    }

    if (this.mode() === 'TRASHED') {
      return 'trash-2';
    }

    return 'map-pin';
  }

  emptyTitle(): string {
    if (this.search()) {
      return `No encontramos ${this.currentPlural().toLowerCase()}`;
    }

    if (this.mode() === 'TRASHED') {
      return 'La papelera está vacía';
    }

    return `Aún no hay ${this.currentPlural().toLowerCase()}`;
  }

  emptyMessage(): string {
    if (this.search()) {
      return uiText("Prueba con otro nombre o limpia la búsqueda.");
    }

    if (this.mode() === 'TRASHED') {
      return uiText("Los elementos que elimines aparecerán aquí para que puedas restaurarlos.");
    }

    return uiText("Crea tu primer {p0} y comienza a desarrollar esta parte del mundo.", {p0: (this.currentSingular().toLowerCase())});
  }

  releaseFocus(): void {
    const activeElement =
      document.activeElement;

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
      await this.ensureTypes();

      if (this.destroyed) {
        return;
      }

      this.subscriptions.add(
        this.route.queryParamMap.subscribe(params => {
          this.handleRouteType(params.get('type'));
        }),
      );
    } catch (error) {
      this.error.set(humanError(error));
      this.loading.set(false);
    }
  }

  private query(page: number) {
    return {
      projectId: this.projectId,
      typeKey: this.selectedType(),
      search: this.search().trim(),
      page,
      status: this.mode(),
    };
  }

  private async ensureTypes(): Promise<void> {
    const existing =
      await this.repository.listTypes(
        this.projectId,
      );

    const byKey =
      new Map(
        existing.map(
          type => [type.typeKey, type],
        ),
      );

    const missing =
      WORLD_TYPES.filter(
        type => !byKey.has(type.typeKey),
      );

    const created =
      await Promise.all(
        missing.map(
          type =>
            this.repository.ensureSystemType(
              this.projectId,
              type.typeKey,
            ),
        ),
      );

    const all = [...existing, ...created];

    const available =
      all.filter(
        type =>
          WORLD_TYPES.some(
            system =>
              system.typeKey === type.typeKey,
          ) ||
          type.config?.['worldbuilding'] === true,
      );

    this.types.set(available);
  }

  private handleRouteType(
    requestedType: string | null,
  ): void {
    const typeKey =
      this.types().find(
        type => type.typeKey === requestedType,
      )?.typeKey ??
      this.types()[0]?.typeKey ??
      '';

    if (!typeKey) {
      this.entities.set([]);
      this.hasMore.set(false);
      this.error.set(
        uiText("Este proyecto no tiene tipos de worldbuilding disponibles."),
      );
      this.loading.set(false);
      return;
    }

    if (requestedType !== typeKey) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { type: typeKey },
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
      typeKey === this.selectedType()
    ) {
      return;
    }

    this.applyRouteType(typeKey);
  }

  private applyRouteType(typeKey: string): void {
    clearTimeout(this.searchTimer);
    this.requestVersion++;
    this.loadingMore.set(false);
    this.selectedType.set(typeKey);
    this.creating.set(false);
    this.typeCreator.set(false);
    this.error.set('');
    this.createForm.reset({
      name: '',
      summary: '',
    });
    this.typeForm.reset({
      singular: '',
      plural: '',
      description: '',
    });
    this.routeStateInitialized = true;
    void this.reload();
  }

  private uniqueTypeKey(label: string): string {
    const normalized =
      label
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_|_$/g, '');

    const base =
      `CUSTOM_${normalized || 'TYPE'}`
        .slice(0, 50);

    const used =
      new Set(
        this.types().map(
          type => type.typeKey,
        ),
      );

    if (!used.has(base)) {
      return base;
    }

    let index = 2;

    while (
      used.has(
        `${base.slice(0, 47)}_${index}`,
      )
    ) {
      index++;
    }

    return `${base.slice(0, 47)}_${index}`;
  }
}
