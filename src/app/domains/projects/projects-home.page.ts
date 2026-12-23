import {uiText} from '../../shared/i18n/ui-locale';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { ProjectRepository, ProjectSort, ProjectSummary, humanError, projectCardImageUrl } from '../../core/services';
import { CollectionsService } from '../collections/collections.service';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { AdSlotComponent } from '../monetization/ad-slot.component';
import { DEFAULT_MONETIZATION_CONFIG } from '../monetization/monetization.config';
import {
  FilterChip,
  FilterChipsComponent,
  PageHeaderComponent,
  ProjectCoverComponent,
  ProgressBarComponent,
  SearchFieldComponent,
  StatusBadgeComponent,
} from '../../shared/design-system/primitives';
import { ProjectStatus, ProjectType, typeTitle } from '../../shared/models';
import { ProjectTeamComponent } from './project-team.component';

type ViewState = 'loading' | 'ready' | 'empty' | 'error';
type LibraryLayout = 'grid' | 'list';

/** Format filters, in the order the reference shows them. */
const FORMAT_FILTERS: readonly { key: string; label: string; types: readonly ProjectType[] }[] = [
  { key: 'all', get label(){return uiText("Todos");}, types: [] },
  { key: 'book', get label(){return uiText("Novelas");}, types: ['BOOK'] },
  { key: 'manga', get label(){return uiText("Manga");}, types: ['MANGA', 'COMIC'] },
  { key: 'script', get label(){return uiText("Guiones");}, types: ['SCRIPT'] },
  { key: 'world', get label(){return uiText("Mundos");}, types: ['WORLDBUILDING', 'OC_COLLECTION'] },
  { key: 'custom', get label(){return uiText("Otros");}, types: ['CUSTOM'] },
];

const STATUS_FILTERS: readonly { value: ProjectStatus; label: string }[] = [
  { value: 'ACTIVE', get label(){return uiText("Activos");} },
  { value: 'ARCHIVED', get label(){return uiText("Archivados");} },
  { value: 'TRASHED', get label(){return uiText("Papelera");} },
];

@Component({
  selector: 'app-projects-library',
  standalone: true,
  imports: [
    ProjectTeamComponent,
    RouterLink,
    // The library sits inside `.shell-content`, which is `overflow: hidden` by
    // design: global.scss makes ion-content the single vertical scroller of
    // every route. Without one, this page had no scroller at all.
    IonContent,
    ScriptoriaIconComponent,
    VisualAssetComponent,
    EmptyStateComponent,
    ConnectionStateComponent,
    AdSlotComponent,
    FilterChipsComponent,
    PageHeaderComponent,
    ProgressBarComponent,
    ProjectCoverComponent,
    SearchFieldComponent,
    StatusBadgeComponent,
  ],
  template: `
    <ion-content [fullscreen]="true" (ionScrollStart)="closeMenuOnScroll()">
    <div class="scr-page library" data-scr-motion-page="project" (window:resize)="closeMenuOnScroll()">
      <div class="library-atmosphere" aria-hidden="true" data-scr-motion-node="ambient">
        <app-visual-asset assetKey="projectLibraryAtmosphere" [priority]="true" />
      </div>
      <app-page-header
        data-scr-motion-node="heading"
        [heading]="tr('Proyectos')"
        [eyebrow]="tr('Tu biblioteca')"
        icon="library"
        [subheading]="subheading()"
      >
        <button
          type="button"
          class="scr-icon-button"
          [class.is-active]="layout() === 'list'"
          [attr.aria-pressed]="layout() === 'list'"
          [attr.aria-label]="tr('Cambiar entre cuadrícula y lista')"
          (click)="toggleLayout()"
        >
          <app-icon [name]="layout() === 'grid' ? 'layout-list' : 'layout-grid'" size="17" />
        </button>

        <a class="scr-button is-primary" routerLink="/projects/new/type">
          <app-icon name="plus" size="16" />
          
          {{ tr('Nuevo proyecto') }}
        </a>
      </app-page-header>
      <div class="library-secondary">
        <a class="scr-button is-ghost library-recover" routerLink="/recovery"><app-icon name="archive-restore" size="15" />{{ tr('Recuperar desde un respaldo') }}</a>
        <app-project-team />
      </div>

      <div class="library-tools" data-scr-motion-node="panel">
        <app-search-field
          [value]="search()"
          [placeholder]="tr('Buscar en tu biblioteca…')"
          (valueChange)="onSearch($event)"
        />

        <button
          type="button"
          class="scr-button is-secondary"
          [class.is-on]="favoritesOnly()"
          [attr.aria-pressed]="favoritesOnly()"
          (click)="toggleFavorites()"
        >
          <app-icon name="star" size="15" />
          
          {{ tr('Favoritos') }}
        </button>

        <a
          class="scr-button is-secondary"
          routerLink="/colecciones"
          [attr.aria-label]="tr('Abrir colecciones')"
        >
          <app-icon name="folder" size="15" />
          
          {{ tr('Colecciones') }}
        </a>

        <label class="sort-field">
          <span class="scr-visually-hidden">{{ tr('Ordenar proyectos') }}</span>
          <select [value]="sort()" (change)="onSort($event)">
            <option value="UPDATED">{{ tr('Última edición') }}</option>
            <option value="NAME">{{ tr('Nombre') }}</option>
            <option value="TYPE">{{ tr('Formato') }}</option>
          </select>
        </label>
      </div>

      <app-filter-chips
        [chips]="formatChips()"
        [active]="format()"
        [ariaLabel]="tr('Formato')"
        (select)="format.set($event)"
      />

      <div class="status-row">
        @for (tab of statusFilters; track tab.value) {
          <button
            type="button"
            class="status-tab"
            [class.is-active]="status() === tab.value"
            (click)="setStatus(tab.value)"
          >{{ tab.label }}</button>
        }
      </div>

      @switch (state()) {
        @case ('loading') {
          <div class="library-grid" aria-busy="true" [attr.aria-label]="tr('Cargando proyectos')">
            @for (placeholder of [1, 2, 3, 4, 5, 6]; track placeholder) {
              <div class="card-skeleton"></div>
            }
          </div>
        }

        @case ('error') {
          <app-connection-state
            [heading]="tr('Tu biblioteca necesita conexión')"
            [message]="tr('Tus obras siguen a salvo. Vuelve a conectarte para recuperar la biblioteca y sus últimos cambios.')"
            [showRetry]="true"
            (retry)="load()"
          >
            <app-empty-state
              [heading]="tr('No pudimos cargar tu biblioteca')"
              [message]="error()"
              icon="alert-triangle"
              [actionLabel]="tr('Reintentar')"
              (action)="load()"
            />
          </app-connection-state>
        }

        @case ('empty') {
          <app-empty-state
            [heading]="emptyHeading()"
            [message]="emptyMessage()"
            [asset]="emptyAsset()"
            [icon]="emptyIcon()"
            [actionLabel]="canCreate() ? tr('Crear mi primer universo') : ''"
            [actionRoute]="canCreate() ? ['/projects', 'new', 'type'] : null"
          />
        }

          @default {
          @if (openMenuId()) {
            <button
              type="button"
              class="menu-backdrop"
              (click)="closeMenu()"
              [attr.aria-label]="tr('Cerrar menú')"
            ></button>
          }
          @if (menuProject(); as menu) {
            <div
              class="card-menu-popover"
              role="group"
              (keydown.escape)="closeMenu()"
              (focusout)="onMenuFocusOut($event)"
              [attr.aria-label]="tr('Acciones de {p0}', {p0: (menu.title)})"
              [style.top.px]="menuAnchor()?.top"
              [style.bottom.px]="menuAnchor()?.bottom"
              [style.left.px]="menuAnchor()?.left"
            >
              <a class="menu-row" [routerLink]="['/projects', menu.id]" (click)="closeMenu()">
                <app-icon name="book-open" size="16" />
                
                {{ tr('Abrir proyecto') }}
              </a>
              <button type="button" class="menu-row" (click)="editProject(menu.id)">
                <app-icon name="pen-line" size="16" />
                
                {{ tr('Editar proyecto') }}
              </button>
              <p class="menu-label">{{ tr('Mover a colección') }}</p>
              @for (c of collectionsService.collections(); track c.id) {
                <button type="button" class="menu-row" (click)="moveToCollection(c.id, menu.id)">
                  <app-icon
                    [name]="projectCollectionId(menu.id) === c.id ? 'check' : 'folder'"
                    size="16"
                  />
                  {{ c.name }}
                </button>
              }
              @if (projectCollectionId(menu.id)) {
                <button type="button" class="menu-row" (click)="moveToCollection(null, menu.id)">
                  <app-icon name="x" size="16" />
                  
                  {{ tr('Sin colección') }}
                </button>
              }
              @if (!collectionsService.collections().length) {
                <button type="button" class="menu-row" (click)="goToCollections()">
                  <app-icon name="folder" size="16" />
                  
                  {{ tr('Crear colección') }}
                </button>
              }
              <button type="button" class="menu-row" (click)="toggleFavorite(menu); closeMenu()">
                <app-icon name="star" size="16" />
                {{ menu.isFavorite ? tr('Quitar de favoritos') : tr('Añadir a favoritos') }}
              </button>
              <button type="button" class="menu-row" (click)="duplicateProject(menu.id)">
                <app-icon name="copy" size="16" />
                
                {{ tr('Duplicar') }}
              </button>
              @if (menu.status === 'ACTIVE') {
                <button type="button" class="menu-row" (click)="archiveProject(menu.id)">
                  <app-icon name="archive" size="16" />
                  
                  {{ tr('Archivar') }}
                </button>
                <button type="button" class="menu-row" (click)="trashProject(menu)">
                  <app-icon name="trash-2" size="16" />
                  
                  {{ tr('Eliminar') }}
                </button>
              }
              @if (menu.status === 'ARCHIVED') {
                <button type="button" class="menu-row" (click)="restoreProject(menu.id)">
                  <app-icon name="archive-restore" size="16" />
                  
                  {{ tr('Restaurar') }}
                </button>
                <button type="button" class="menu-row" (click)="trashProject(menu)">
                  <app-icon name="trash-2" size="16" />
                  
                  {{ tr('Eliminar') }}
                </button>
              }
              @if (menu.status === 'TRASHED') {
                <button type="button" class="menu-row" (click)="restoreProject(menu.id)">
                  <app-icon name="archive-restore" size="16" />
                  
                  {{ tr('Restaurar') }}
                </button>
                <button type="button" class="menu-row is-danger" (click)="deleteForeverProject(menu)">
                  <app-icon name="trash-2" size="16" />
                  
                  {{ tr('Eliminar definitivamente ahora') }}
                </button>
              }
            </div>
          }
          <section
            class="library-grid"
            data-scr-motion-node="panel"
            [class.is-list]="layout() === 'list'"
            [attr.aria-label]="tr('{p0} proyectos', {p0: (visibleProjects().length)})"
          >
            @for (project of visibleProjects(); track project.id; let cardIndex = $index) {
              <article
                class="project-card"
                data-scr-motion-node="card"
                [style.--project-accent]="project.primaryColor"
                [style.--scr-stagger]="(cardIndex * 38) + 'ms'"
              >
                <a class="card-cover" data-private-image [attr.aria-label]="tr('Abrir proyecto') + ': ' + project.title" [routerLink]="['/projects', project.id]">
                  <app-project-cover
                    [url]="projectCardImageUrl(project)"
                    [icon]="project.icon"
                    [tint]="project.primaryColor"
                    [style.view-transition-name]="'cover-' + project.id"
                  />

                  @if (project.status !== 'ACTIVE') {
                    <span class="cover-status">
                      <app-status-badge
                        [label]="statusLabel(project.status)"
                        [tone]="project.status === 'TRASHED' ? 'danger' : 'neutral'"
                      />
                    </span>
                  }
                </a>

                <div class="card-body" data-private>
                  <p class="card-kind">{{ formatLabel(project) }}</p>

                  <a class="card-title" [routerLink]="['/projects', project.id]">
                    <h3 [style.view-transition-name]="'project-title-' + project.id">{{ project.title }}</h3>
                  </a>

                  <p class="card-note scr-clamp-2">
                    {{ project.tagline || project.description || tr('Listo para tomar forma.') }}
                  </p>

                  @if (project.status === 'TRASHED') {
                    <p class="trash-retention">{{ trashRetentionLabel(project) }}</p>
                  }

                  <app-progress-bar
                    [value]="project.progress"
                    [label]="tr('Progreso')"
                    [showValue]="true"
                    [ariaLabel]="tr('Progreso de {p0}', {p0: (project.title)})"
                  />
                </div>

                <button
                  type="button"
                  class="card-favorite"
                  [class.is-on]="project.isFavorite"
                  [attr.aria-pressed]="project.isFavorite"
                  [attr.aria-label]="(project.isFavorite ? tr('Quitar de favoritos:') : tr('Marcar como favorito:')) + project.title"
                  (click)="toggleFavorite(project)"
                >
                  <app-icon name="star" size="16" />
                </button>

                <button
                  type="button"
                  class="card-menu" [disabled]="actionBusy()"
                  [class.is-open]="openMenuId() === project.id"
                  [attr.aria-expanded]="openMenuId() === project.id"
                  [attr.aria-label]="tr('Acciones de {p0}', {p0: (project.title)})"
                  (click)="toggleMenu(project.id, $event)"
                >
                  <app-icon name="ellipsis" size="16" />
                </button>

              </article>
            }
          </section>
          <app-ad-slot
            placement="LIBRARY_NATIVE"
            [afterItems]="visibleProjects().length"
            [minItems]="libraryAdMinItems"
          />
          @if (hasMore() || paginationError()) {
            <div class="library-more">
              @if (paginationError()) {
                <p class="error" role="alert">{{ tr(paginationError()) }}</p>
              }
              <button
                type="button"
                class="scr-button is-secondary"
                [disabled]="loadingMore()"
                (click)="loadMore()"
              >
                {{ loadingMore() ? tr('Cargando…') : tr('Cargar más proyectos') }}
              </button>
            </div>
          }
        }
      }

      @if (actionBusy()) { <p role="status">{{ tr('Guardando cambios…') }}</p> }
      @if (actionError(); as message) {
        <p class="error toast" role="alert">{{ message }}</p>
      }
    </div>
    </ion-content>
  `,
  styles: [`
    /* ion-content resolves its scroll area against a definite height, so the
       host has to be a bounded flex column — the same contract every other
       routed page in the app uses. */
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
    }

    ion-content {
      flex: 1 1 auto;
      width: 100%;
      min-height: 0;
    }

    /* overflow-x: clip rather than hidden — hidden would make this element a
       scroll container and steal the vertical scroll back from ion-content.
       The atmosphere layer below is inset -24px on both sides, so without this
       it widened the page and produced horizontal scroll on narrow phones. */
    .library { position:relative; isolation:isolate; display: grid; align-content: start; gap: var(--scr-space-4); overflow-x: clip; }
    .library > :not(.library-atmosphere) { position:relative; z-index:1; }
    .library-atmosphere{position:absolute;z-index:-1;inset:-24px -24px auto;height:236px;overflow:hidden;border-radius:0 0 var(--scr-radius-xl) var(--scr-radius-xl);opacity:.18;mask-image:linear-gradient(180deg,black 0%,transparent 94%);filter:saturate(.72) contrast(.9);pointer-events:none}

    /* Una sola barra: buscar, filtrar y ordenar viven juntos. */
    .library-tools {
      display: grid;
      grid-template-columns: minmax(200px, 1fr) auto auto minmax(170px, 220px);
      align-items: center;
      gap: var(--scr-space-2);
      padding: 8px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-sheen), color-mix(in srgb, var(--scr-panel-bg) 80%, transparent);
      box-shadow: var(--scr-elevation-1);
    }

    /* Entradas secundarias: compactas y a un lado, no cortando el flujo. */
    .library-secondary {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--scr-space-2);
    }

    .library-secondary app-project-team { flex: 0 1 auto; min-width: 0; }
    .library-secondary app-project-team:has(details[open]) { flex-basis: 100%; }
    .library-recover { gap: 8px; color: var(--scr-text-secondary); }

    .library-more { display: grid; justify-items: center; gap: var(--scr-space-2); padding: var(--scr-space-2) 0; }

    .library-tools .scr-button.is-on {
      border-color: var(--scr-violet-strong);
      background: var(--scr-violet-soft);
      color: var(--scr-accent-contrast);
    }

    .sort-field select {
      min-height: 42px;
      padding-right: 32px;
      border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
      font-size: var(--scr-type-small);
    }

    .status-row { display: flex; gap: var(--scr-space-1); }

    .status-tab {
      min-height: 34px;
      padding: 6px 12px;
      border: 0;
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--scr-text-muted);
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-medium);
    }

    .status-tab:hover { color: var(--scr-text-secondary); }
    .status-tab.is-active { background: var(--scr-panel-hover); color: var(--scr-text-primary); }

    .library-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
      gap: var(--scr-density-gap);
      margin-top: var(--scr-space-2);
    }

    .card-skeleton {
      aspect-ratio: 3 / 5;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-panel-bg);
      opacity: .55;
      animation: card-pulse 1.5s var(--scr-ease) infinite;
    }

    @keyframes card-pulse { 50% { opacity: .28; } }

    .project-card {
      --project-accent: var(--scr-primary);
      position: relative;
      isolation: isolate;
      overflow: hidden;
      display: grid;
      grid-template-rows: auto 1fr;
      gap: var(--scr-space-4);
      padding: 0 0 var(--scr-space-4);
      border: 0;
      border-bottom: 1px solid var(--scr-border-strong);
      border-radius: var(--scr-radius-lg);
      background: transparent;
      box-shadow: none;
      transition:
        transform var(--scr-duration) var(--scr-ease-out),
        border-color var(--scr-duration-fast) var(--scr-ease),
        box-shadow var(--scr-duration) var(--scr-ease-out);
    }



    @media (hover: hover) {
      .project-card:hover {
        transform: translateY(-2px);
        border-color: color-mix(in srgb, var(--project-accent) 42%, var(--scr-border-strong));
        box-shadow: none;
      }
      .project-card:hover .card-cover { transform: scale(1.018); }
      .project-card:hover .card-title h3 { color: color-mix(in srgb, var(--project-accent) 34%, var(--scr-text-primary)); }
    }

    .card-cover {
      position: relative;
      display: block;
      overflow: hidden;
      border-radius: calc(var(--scr-radius-lg) - 4px);
      box-shadow: 0 12px 28px rgba(0, 0, 0, .22);
      transition: transform var(--scr-duration) var(--scr-ease-out), box-shadow var(--scr-duration) var(--scr-ease-out);
    }

    .card-cover::after {
      content: '';
      position: absolute;
      inset: 0;
      border: 1px solid color-mix(in srgb, var(--project-accent) 22%, transparent);
      border-radius: inherit;
      background: linear-gradient(90deg, rgb(0 0 0 / .3), transparent 4%, rgb(255 255 255 / .14) 5%, transparent 7%);
      pointer-events: none;
    }

    .cover-status { position: absolute; left: 8px; bottom: 8px; }

    .card-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding-inline: 2px; }

    /* El progreso ancla al fondo del cuerpo: el espacio flexible queda entre
       la descripción y el progreso, así todas las cards de una fila
       presentan el bloque Progreso en el mismo punto vertical. */
    .card-body app-progress-bar { margin-top: auto; }

    .card-kind {
      color: var(--scr-accent-quiet);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-eyebrow);
      text-transform: uppercase;
    }

    .card-title { color: var(--scr-text-primary); }

    .card-title h3 {
      font-family: var(--scr-font-display);
      font-size: 1.2rem;
      font-weight: var(--scr-weight-semibold);
      line-height: 1.3;
      transition: color var(--scr-duration-fast) var(--scr-ease);
    }

    .card-note {
      min-height: 2.4em;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-micro);
      line-height: var(--scr-leading-normal);
    }

    .trash-retention { margin: 0; color: var(--scr-danger); font-size: var(--scr-type-micro); font-weight: 650; }

    .card-favorite {
      position: absolute;
      top: var(--scr-space-4);
      right: var(--scr-space-4);
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: var(--scr-radius-sm);
      background: var(--scr-overlay);
      color: var(--scr-text-secondary);
      backdrop-filter: var(--scr-glass-blur-soft);
    }

    .card-favorite { transition: transform var(--scr-duration-fast) var(--scr-ease-out), color var(--scr-duration-fast), background var(--scr-duration-fast); }
    .card-favorite:hover { transform: scale(1.08); color: var(--scr-text-primary); }
    .card-favorite:active { transform: scale(.92); }
    .card-favorite.is-on { color: var(--scr-gold); background: color-mix(in srgb, var(--scr-gold) 10%, var(--scr-overlay)); }
    .card-favorite.is-on app-icon { fill: currentColor; }

    /* Quick actions: mismo chip que el favorito, en la esquina libre. El
       panel va en flujo (la card tiene overflow hidden: nada flotante). */
    .card-menu {
      position: absolute;
      top: var(--scr-space-4);
      left: var(--scr-space-4);
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: var(--scr-radius-sm);
      background: var(--scr-overlay);
      color: var(--scr-text-secondary);
      backdrop-filter: var(--scr-glass-blur-soft);
      cursor: pointer;
    }

    .card-menu:hover { color: var(--scr-text-primary); }
    .card-menu.is-open { color: var(--scr-text-primary); }

    /* Popover único a nivel de página (lenguaje del .top-menu del Hub):
       fixed y anclado por TS, así nunca empuja la card ni rompe la grid.
       Ojo: .library > :not(...) (0,2,0) pisa a los hijos directos; sin el
       prefijo .library el popover y el backdrop perderían su fixed y las
       cards los taparían. */
    .library .card-menu-popover {
      position: fixed;
      z-index: 70;
      width: 232px;
      max-width: calc(100vw - 16px);
      max-height: min(70vh, 420px);
      overflow-y: auto;
      display: grid;
      gap: 2px;
      align-content: start;
      padding: 6px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: color-mix(in srgb, var(--scr-panel-bg) 88%, transparent);
      backdrop-filter: var(--scr-glass-blur);
      box-shadow: var(--scr-shadow-lg);
    }

    .menu-row {
      width: 100%;
      min-height: 40px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 0 10px;
      border: 0;
      border-radius: var(--scr-radius-sm);
      background: transparent;
      color: var(--scr-text-primary);
      font-size: var(--scr-type-small);
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }

    .menu-row:hover { background: var(--scr-panel-hover); }
    .menu-row.is-danger { color: var(--scr-danger); }

    .menu-label {
      margin: 2px 0 0;
      padding: 6px 10px 2px;
      color: var(--scr-text-secondary);
      font-size: .72rem;
      text-transform: uppercase;
      letter-spacing: .06em;
    }

    .library .menu-backdrop {
      position: fixed;
      inset: 0;
      z-index: 60;
      border: 0;
      background: transparent;
      cursor: default;
    }

    /* List layout: denser rows, cover demoted to a thumbnail. */
    .library-grid.is-list { grid-template-columns: 1fr; }

    .library-grid.is-list .project-card {
      grid-template-columns: 64px 1fr;
      grid-template-rows: auto;
      align-items: center;
      padding: var(--scr-space-3) var(--scr-space-4);
    }

    .library-grid.is-list .card-note { min-height: 0; }
    .library-grid.is-list .card-favorite { position: static; justify-self: end; background: transparent; }

    .toast {
      position: fixed;
      bottom: calc(20px + var(--scr-safe-bottom) + var(--scr-shell-nav-offset, 0px));
      left: 50%;
      z-index: 50;
      max-width: min(520px, calc(100% - 32px));
      box-shadow: var(--scr-shadow-lg);
      transform: translateX(-50%);
    }

    @media (max-width: 720px) {
      .library-tools { grid-template-columns: 1fr 1fr; }
      .library-tools app-search-field,
      .library-tools .sort-field { grid-column: 1 / -1; }
      .library { gap: 12px; }
      .library-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 0; }
      .project-card { gap: 9px; padding: 9px; }
      .card-cover { height: 116px; }
      .card-body { gap: 4px; }
      .card-note { min-height: 0; display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 1; }
      .card-kind { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .card-favorite { width: var(--scr-touch-target); height: var(--scr-touch-target); top: var(--scr-space-2); right: var(--scr-space-2); }
    }

    @media (prefers-reduced-motion: reduce) {
      .project-card,
      .card-cover,
      .card-title h3,
      .card-favorite { transition: none; }
      .project-card::after { display: none; }
    }

    @media (max-width: 380px) {
      .library-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
      .card-cover { height: 102px; }
      .project-card { padding: 7px; }
    }

    /* Quick actions en fila compacta y táctil en móvil (bloque propio). */
    .library-grid.is-list .project-card { grid-template-columns: 64px 1fr auto auto; }
    .library-grid.is-list .card-menu { position: static; }

    @media (max-width: 720px) {
      .card-menu { width: var(--scr-touch-target); height: var(--scr-touch-target); top: var(--scr-space-2); left: var(--scr-space-2); }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsHomePage implements OnInit, OnDestroy {
  readonly tr = uiText;

  private readonly repository = inject(ProjectRepository);
  private readonly router = inject(Router);
  private readonly motion = inject(ScriptoriaMotionService);
  readonly collectionsService = inject(CollectionsService);
  readonly projectCardImageUrl = projectCardImageUrl;

  readonly statusFilters = STATUS_FILTERS;
  readonly libraryAdMinItems = DEFAULT_MONETIZATION_CONFIG.projectsBeforeLibraryAd;

  readonly projects = signal<ProjectSummary[]>([]);
  readonly state = signal<ViewState>('loading');
  readonly error = signal('');
  readonly actionError = signal('');
  readonly actionBusy = signal(false);
  private menuOpener:HTMLElement|null=null;
  readonly status = signal<ProjectStatus>('ACTIVE');
  readonly sort = signal<ProjectSort>('UPDATED');
  readonly search = signal('');
  readonly favoritesOnly = signal(false);
  readonly format = signal('all');
  readonly layout = signal<LibraryLayout>(readStoredLayout());
  readonly hasMore = signal(false);
  readonly loadingMore = signal(false);
  /** Refresh de una acciÃ³n del menÃº sin desmontar la biblioteca visible. */
  readonly refreshing = signal(false);
  readonly paginationError = signal('');
  readonly total = signal<number | null>(null);
  readonly openMenuId = signal<string | null>(null);
  readonly menuAnchor = signal<{ top: number | null; bottom: number | null; left: number } | null>(null);

  /** El proyecto del menú único: la misma referencia de la lista, en vivo. */
  readonly menuProject = computed(() =>
    this.openMenuId() ? this.projects().find(item => item.id === this.openMenuId()) ?? null : null,
  );

  private searchTimer?: ReturnType<typeof setTimeout>;
  private loadRevision = 0;

  /** Format filtering is client-side over the already-loaded page. */
  readonly visibleProjects = computed(() => {
    const filter = FORMAT_FILTERS.find(item => item.key === this.format());
    if (!filter || !filter.types.length) return this.projects();
    return this.projects().filter(project => filter.types.includes(project.projectType));
  });

  /** Only offer format filters the library actually contains. */
  readonly formatChips = computed<FilterChip[]>(() => {
    const present = new Set(this.projects().map(project => project.projectType));
    return FORMAT_FILTERS.filter(
      filter => !filter.types.length || filter.types.some(type => present.has(type)),
    ).map(filter => ({
      key: filter.key,
      label: filter.label,
      count: filter.types.length
        ? this.projects().filter(project => filter.types.includes(project.projectType)).length
        : this.projects().length,
    }));
  });

  readonly subheading = computed(() => {
    const total = this.total() ?? this.projects().length;
    if (this.state() === 'loading') return 'Reuniendo tus universos…';
    if (!total) return 'Cada obra conserva su propia identidad, estructura y ritmo.';
    return total === 1 ? '1 obra en tu biblioteca.' : `${total} obras en tu biblioteca.`;
  });

  readonly canCreate = computed(() => this.status() === 'ACTIVE' && !this.search());

  ngOnInit(): void {
    void this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
  }

  async load(options: { readonly preserveCurrent?: boolean } = {}): Promise<void> {
    const revision = ++this.loadRevision;
    const preserveCurrent = options.preserveCurrent === true && this.projects().length > 0;
    if (preserveCurrent) this.refreshing.set(true);
    else this.state.set('loading');
    this.error.set('');
    this.paginationError.set('');
    this.hasMore.set(false);
    this.total.set(null);
    try {
      const page = await this.repository.listPage({
        status: this.status(),
        sort: this.sort(),
        search: this.search(),
        favoritesOnly: this.favoritesOnly(),
      }, { page: 0, pageSize: 24 });
      if (revision !== this.loadRevision) return;
      this.projects.set(page.items);
      this.hasMore.set(page.hasMore);
      this.total.set(page.total);
      this.state.set(page.items.length ? 'ready' : 'empty');
    } catch (error) {
      if (revision !== this.loadRevision) return;
      const message = humanError(error);
      if (preserveCurrent) {
        // La mutaciÃ³n puede haber terminado aunque falle el refresco.
        // Conservamos las tarjetas y mostramos un aviso recuperable.
        this.actionError.set(message);
        this.state.set(this.projects().length ? 'ready' : 'empty');
      } else {
        this.error.set(message);
        this.state.set('error');
      }
    } finally {
      if (revision === this.loadRevision) {
        this.refreshing.set(false);
        this.motion.refreshActivePage();
      }
    }
  }

  async loadMore(): Promise<void> {
    if (!this.hasMore() || this.loadingMore()) return;
    const revision = ++this.loadRevision;
    const nextPage = Math.floor(this.projects().length / 24);
    this.loadingMore.set(true);
    this.paginationError.set('');
    try {
      const page = await this.repository.listPage({
        status: this.status(),
        sort: this.sort(),
        search: this.search(),
        favoritesOnly: this.favoritesOnly(),
      }, { page: nextPage, pageSize: 24 });
      if (revision !== this.loadRevision) return;
      this.projects.update((items) => [...items, ...page.items]);
      this.hasMore.set(page.hasMore);
      this.total.set(page.total ?? this.total());
    } catch (error) {
      if (revision !== this.loadRevision) return;
      this.paginationError.set(humanError(error));
    } finally {
      if (revision === this.loadRevision) {
        this.loadingMore.set(false);
        this.motion.refreshActivePage();
      }
    }
  }

  onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.load(), 280);
  }

  onSort(event: Event): void {
    this.sort.set((event.target as HTMLSelectElement).value as ProjectSort);
    void this.load();
  }

  setStatus(status: ProjectStatus): void {
    if (this.status() === status) return;
    this.status.set(status);
    this.format.set('all');
    void this.load();
  }

  toggleFavorites(): void {
    this.favoritesOnly.update(value => !value);
    void this.load();
  }

  toggleLayout(): void {
    this.layout.update(value => (value === 'grid' ? 'list' : 'grid'));
    try {
      localStorage.setItem(LAYOUT_KEY, this.layout());
    } catch {
      /* private mode — the preference just does not persist */
    }
  }

  async toggleFavorite(project: ProjectSummary): Promise<void> {
    const next = !project.isFavorite;
    this.actionError.set('');
    this.projects.update(items =>
      items.map(item => (item.id === project.id ? { ...item, isFavorite: next } : item)),
    );
    try {
      await this.repository.setFavorite(project.id, next);
      if (this.favoritesOnly() && !next) await this.load({ preserveCurrent: true });
    } catch (error) {
      this.projects.update(items =>
        items.map(item => (item.id === project.id ? { ...item, isFavorite: !next } : item)),
      );
      this.actionError.set(humanError(error));
    }
  }

  /* ── Acciones rápidas de la tarjeta: solo delegan en flujos existentes ── */

  toggleMenu(projectId: string, event: Event): void {
    event.stopPropagation();
    if (!this.projects().some(project => project.id === projectId)) return;
    if (this.openMenuId() === projectId) {
      this.closeMenu();
      return;
    }
    this.openMenuId.set(projectId);
    this.menuAnchor.set(anchorFor(event));
    this.menuOpener=event.currentTarget as HTMLElement|null;
    requestAnimationFrame(()=>document.querySelector<HTMLElement>('.card-menu-popover a,.card-menu-popover button')?.focus());
  }

  closeMenu(): void {
    const restore=typeof document!=='undefined' && document.activeElement?.closest('.card-menu-popover');
    this.openMenuId.set(null);
    this.menuAnchor.set(null);
    if(restore&&this.menuOpener?.isConnected)this.menuOpener.focus({preventScroll:true});
  }

  onMenuFocusOut(event:FocusEvent):void {
    if(event.relatedTarget instanceof Node && !(event.currentTarget as HTMLElement).contains(event.relatedTarget))this.closeMenu();
  }

  /** Cierra el flotante si la lista se mueve o la ventana cambia. */
  closeMenuOnScroll(): void {
    if (this.openMenuId()) this.closeMenu();
  }

  projectCollectionId(projectId: string): string | null {
    return this.collectionsService.collections()
      .find(collection => collection.projectIds.includes(projectId))?.id ?? null;
  }

  editProject(projectId: string): void {
    this.closeMenu();
    void this.router.navigate(['/projects', projectId, 'settings']);
  }

  async duplicateProject(projectId: string): Promise<void> {
    if(this.actionBusy())return;
    this.closeMenu();
    this.actionError.set('');
    this.actionBusy.set(true);
    try {
      const newId = await this.repository.duplicate(projectId);
      await this.router.navigate(['/projects', newId]);
    } catch (error) {
      this.actionError.set(humanError(error));
    } finally {
      this.actionBusy.set(false);
    }
  }

  async archiveProject(projectId: string): Promise<void> {
    if(this.actionBusy())return;
    this.closeMenu();
    this.actionError.set('');
    this.actionBusy.set(true);
    try {
      await this.repository.setStatus(projectId, 'ARCHIVED',this.projects().find(project=>project.id===projectId)?.revisionToken);
      await this.load({ preserveCurrent: true });
    } catch (error) {
      this.actionError.set(humanError(error));
    } finally {
      this.actionBusy.set(false);
    }
  }

  async trashProject(project: ProjectSummary): Promise<void> {
    if(this.actionBusy())return;
    this.closeMenu();
    if (!confirm(uiText("¿Eliminar «{p0}»? Se moverá a la papelera durante 30 días.", {p0: (project.title)}))) return;
    this.actionError.set('');
    this.actionBusy.set(true);
    try {
      await this.repository.setStatus(project.id, 'TRASHED',project.revisionToken);
      await this.load({ preserveCurrent: true });
    } catch (error) {
      this.actionError.set(humanError(error));
    } finally {
      this.actionBusy.set(false);
    }
  }

  async restoreProject(projectId: string): Promise<void> {
    if(this.actionBusy())return;
    this.closeMenu();
    this.actionError.set('');
    this.actionBusy.set(true);
    try {
      await this.repository.setStatus(projectId, 'ACTIVE',this.projects().find(project=>project.id===projectId)?.revisionToken);
      await this.load({ preserveCurrent: true });
    } catch (error) {
      this.actionError.set(humanError(error));
    } finally {
      this.actionBusy.set(false);
    }
  }

  async deleteForeverProject(project: ProjectSummary): Promise<void> {
    if(this.actionBusy())return;
    this.closeMenu();
    const confirmation = prompt(
      uiText("Eliminar definitivamente «{p0}». Esta acción no se puede deshacer. Los borradores locales no sincronizados se conservan en Recuperación. Escribe \"ELIMINAR PROYECTO\" para confirmar:", {p0: (project.title)}),
    );
    if (confirmation !== 'ELIMINAR PROYECTO') return;
    this.actionError.set('');
    this.actionBusy.set(true);
    try {
      await this.repository.deleteForever(project.id,project.revisionToken);
      await this.load({ preserveCurrent: true });
    } catch (error) {
      this.actionError.set(humanError(error));
    } finally {
      this.actionBusy.set(false);
    }
  }

  moveToCollection(collectionId: string | null, projectId: string): void {
    this.closeMenu();
    if (collectionId === null) {
      const current = this.projectCollectionId(projectId);
      if (current) this.collectionsService.removeProject(current, projectId);
      return;
    }
    this.collectionsService.addProject(collectionId, projectId);
  }

  goToCollections(): void {
    this.closeMenu();
    void this.router.navigate(['/colecciones']);
  }

  formatLabel(project: ProjectSummary): string {
    return [typeTitle(project.projectType), project.primaryGenre].filter(Boolean).join(' · ');
  }

  statusLabel(status: ProjectStatus): string {
    if (status === 'ARCHIVED') return uiText("Archivado");
    if (status === 'TRASHED') return uiText("Papelera");
    return uiText("Activo");
  }

  trashRetentionLabel(project: ProjectSummary): string {
    const deletedAt = project.deletedAt;
    if (!deletedAt) return uiText("Se eliminará automáticamente tras 30 días en la papelera.");
    const expiration = new Date(deletedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    const remainingDays = Math.max(0, Math.ceil((expiration.getTime() - Date.now()) / 86_400_000));
    if (!remainingDays) return uiText("Se eliminará automáticamente en breve.");
    return remainingDays === 1
      ? 'Se eliminará automáticamente en 1 día.'
      : `Se eliminará automáticamente en ${remainingDays} días.`;
  }

  emptyHeading(): string {
    if (this.search()) return 'Sin coincidencias';
    if (this.status() === 'ARCHIVED') return 'No hay obras archivadas';
    if (this.status() === 'TRASHED') return 'La papelera está vacía';
    return 'Crea tu primer universo';
  }

  emptyMessage(): string {
    if (this.search()) return uiText("Prueba con otro título o cambia los filtros.");
    if (this.status() !== 'ACTIVE') return uiText("Los proyectos que muevas a este estado aparecerán aquí.");
    return uiText("Una novela, un manga, un guion o un mundo entero. Empieza por el formato.");
  }

  emptyIcon(): string {
    if (this.search()) return 'search';
    if (this.status() === 'ARCHIVED') return 'archive';
    if (this.status() === 'TRASHED') return 'trash-2';
    return 'sparkles';
  }

  emptyAsset(): 'emptyProjects' | null {
    return this.status() === 'ACTIVE' && !this.search() ? 'emptyProjects' : null;
  }
}

const LAYOUT_KEY = 'scriptoria.library-layout.v1';

function readStoredLayout(): LibraryLayout {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export interface MenuAnchor {
  readonly top: number | null;
  readonly bottom: number | null;
  readonly left: number;
}

const MENU_WIDTH = 232;
const MENU_EDGE = 8;
const MENU_MAX_HEIGHT = 380;

/**
 * Ancla el flotante al botón ⋯ sin salirse del viewport: alineado a su
 * izquierda con clamp lateral, debajo salvo que no quepa (entonces arriba).
 * Pura y testeable; `window` solo se lee aquí.
 */
export function anchorFor(event: Event): MenuAnchor {
  const rect = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect();
  const viewportWidth = typeof window === 'undefined' ? 360 : window.innerWidth;
  const viewportHeight = typeof window === 'undefined' ? 800 : window.innerHeight;
  const left = Math.max(
    MENU_EDGE,
    Math.min(rect?.left ?? MENU_EDGE, viewportWidth - MENU_WIDTH - MENU_EDGE),
  );
  const below = (rect?.bottom ?? 0) + MENU_EDGE;
  if (below + MENU_MAX_HEIGHT <= viewportHeight || (rect?.top ?? 0) < 200) {
    return { top: Math.round(below), bottom: null, left: Math.round(left) };
  }
  return { top: null, bottom: Math.round(viewportHeight - ((rect?.top ?? 0) - MENU_EDGE)), left: Math.round(left) };
}
