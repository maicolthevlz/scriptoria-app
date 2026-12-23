import {uiText} from '../../shared/i18n/ui-locale';
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { ProjectSummary, humanError, projectCardImageUrl } from '../../core/services';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ConnectionStateComponent } from '../../shared/design-system/connection-state.component';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import {
  PageHeaderComponent,
  ProjectCoverComponent,
  SearchFieldComponent,
} from '../../shared/design-system/primitives';
import { CollectionsService } from './collections.service';
import { COLLECTION_COLORS, COLLECTION_ICONS } from './collections.models';

/**
 * Colecciones: carpetas locales para agrupar proyectos de la Biblioteca.
 *
 * Habla el lenguaje visual de Biblioteca sin tocarla: PageHeader,
 * SearchField, EmptyState, ProjectCover, app-icon y las clases globales
 * `.scr-button` / `.scr-icon-button` / `.scr-page`. Las tarjetas propias
 * (`collection-card`) son CSS mínimo con tokens globales.
 */
@Component({
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    IonContent,
    ScriptoriaIconComponent,
    ConnectionStateComponent,
    EmptyStateComponent,
    PageHeaderComponent,
    ProjectCoverComponent,
    SearchFieldComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
    <div class="scr-page collections">
      <app-page-header
        [heading]="tr('Colecciones')"
        [eyebrow]="tr('Tu biblioteca')"
        icon="folder"
        [subheading]="subheading()"
      >
        <button type="button" class="scr-button is-primary" (click)="toggleCreate()">
          <app-icon name="plus" size="16" />
          
          {{ tr('Nueva colección') }}
        </button>
      </app-page-header>

      @if (creating()) {
        <section class="collection-form" [attr.aria-label]="tr('Nueva colección')">
          <app-search-field
            [value]="draftName()"
            [placeholder]="tr('Nombre de la colección…')"
            (valueChange)="draftName.set($event)"
          />
          <div class="form-row">
            <div class="dot-row" role="radiogroup" [attr.aria-label]="tr('Color')">
              @for (color of colors; track color) {
                <button
                  type="button"
                  class="color-dot"
                  [style.background]="color"
                  [class.is-on]="draftColor() === color"
                  [attr.aria-label]="tr('Color {p0}', {p0: (color)})"
                  [attr.aria-pressed]="draftColor() === color"
                  (click)="draftColor.set(color)"
                ></button>
              }
            </div>
            <label class="icon-pick">
              <span class="scr-visually-hidden">{{ tr('Icono') }}</span>
              <select [ngModel]="draftIcon()" (ngModelChange)="draftIcon.set($event)">
                @for (icon of icons; track icon) {
                  <option [value]="icon">{{ icon }}</option>
                }
              </select>
            </label>
          </div>
          @if (formError()) {
            <p class="form-error" role="alert">{{ tr(formError()) }}</p>
          }
          <div class="form-actions">
            <button type="button" class="scr-button is-primary" [disabled]="!draftName().trim()" (click)="create()">
              
              {{ tr('Crear colección') }}
            </button>
            <button type="button" class="scr-button is-ghost" (click)="toggleCreate()">{{ tr('Cancelar') }}</button>
          </div>
        </section>
      }

      @if (service.collections().length) {
        <div class="collections-tools">
          <app-search-field
            [value]="search()"
            [placeholder]="tr('Buscar colecciones…')"
            (valueChange)="search.set($event)"
          />
        </div>

        @if (visibleCollections().length) {
          <section class="collections-grid" [attr.aria-label]="tr('{p0} colecciones', {p0: (visibleCollections().length)})">
            @for (collection of visibleCollections(); track collection.id) {
              <article
                class="collection-card"
                [class.is-selected]="service.selectedId() === collection.id"
                [style.--collection-accent]="collection.color"
              >
                <button type="button" class="card-main" (click)="select(collection.id)" [attr.aria-label]="tr('Abrir {p0}', {p0: (collection.name)})">
                  <span class="card-icon"><app-icon [name]="collection.icon" size="20" /></span>
                  <span class="card-copy">
                    <strong>{{ collection.name }}</strong>
                    <small>{{ countLabel(collection.projectIds.length) }}</small>
                  </span>
                  <app-icon name="chevron-right" size="16" />
                </button>
                @if (renamingId() === collection.id) {
                  <div class="rename-row">
                    <app-search-field
                      [value]="renameDraft()"
                      [placeholder]="tr('Nuevo nombre…')"
                      (valueChange)="renameDraft.set($event)"
                    />
                    <button type="button" class="scr-button is-primary" [disabled]="!renameDraft().trim()" (click)="confirmRename(collection.id)">{{ tr('Guardar') }}</button>
                    <button type="button" class="scr-button is-ghost" (click)="renamingId.set(null)">{{ tr('Cancelar') }}</button>
                  </div>
                } @else {
                  <div class="card-actions">
                    <button type="button" class="scr-button is-ghost" (click)="startRename(collection.id, collection.name)">{{ tr('Renombrar') }}</button>
                    <button type="button" class="scr-button is-ghost is-danger-ghost" (click)="removeCollection(collection.id, collection.name)">{{ tr('Eliminar') }}</button>
                  </div>
                }
              </article>
            }
          </section>
        } @else {
          <app-empty-state
            [heading]="tr('Sin coincidencias')"
            [message]="tr('Prueba con otro nombre.')"
            icon="search"
            [compact]="true"
          />
        }
      } @else if (!creating()) {
        <app-empty-state
          [heading]="tr('Agrupa tus universos')"
          [message]="tr('Las colecciones son carpetas para tu biblioteca: sagas, estados o antojos. Tus proyectos siempre se conservan.')"
          icon="folder"
          [actionLabel]="tr('Crear mi primera colección')"
          (action)="toggleCreate()"
        />
      }

      @if (service.selected(); as selected) {
        <section class="collection-detail" [attr.aria-label]="tr('Contenido de {p0}', {p0: (selected.name)})">
          <div class="detail-head">
            <button type="button" class="scr-button is-ghost" (click)="service.selectedId.set(null)">
              
              {{ tr('Todas las colecciones') }}
            </button>
            <h2>{{ selected.name }}</h2>
            <p>{{ countLabel(selected.projectIds.length) }}</p>
          </div>

          @if (service.moveNotice(); as notice) {
            <p class="move-notice" role="status">
              {{ notice }}
              <button type="button" class="scr-button is-ghost" (click)="service.moveNotice.set(null)">{{ tr('Entendido') }}</button>
            </p>
          }

          @if (service.libraryState() === 'error') {
            <app-connection-state
              [heading]="tr('La biblioteca necesita conexión')"
              [message]="service.libraryError()"
              [showRetry]="true"
              (retry)="service.loadLibrary()"
            />
          } @else {
            @if (members().length) {
              <ul class="member-list">
                @for (member of members(); track member.id; let i = $index) {
                  <li class="member-row">
                    @if (member.project; as project) {
                      <span class="member-cover">
                        <app-project-cover [url]="projectCardImageUrl(project)" [icon]="project.icon" [tint]="project.primaryColor" />
                      </span>
                      <span class="member-copy">
                        <a [routerLink]="['/projects', project.id]"><strong>{{ project.title }}</strong></a>
                        <small>{{ project.projectType }}</small>
                      </span>
                      <span class="order-buttons">
                        <button type="button" class="scr-icon-button" [disabled]="i === 0" [attr.aria-label]="tr('Subir en la colección')" (click)="service.moveProject(selected.id, project.id, -1)">
                          <app-icon name="chevron-up" size="16" />
                        </button>
                        <button type="button" class="scr-icon-button" [disabled]="i === members().length - 1" [attr.aria-label]="tr('Bajar en la colección')" (click)="service.moveProject(selected.id, project.id, 1)">
                          <app-icon name="chevron-down" size="16" />
                        </button>
                      </span>
                      <button type="button" class="scr-button is-ghost" (click)="service.removeProject(selected.id, project.id)">{{ tr('Quitar') }}</button>
                    } @else {
                      <span class="member-copy">
                        <strong>{{ tr('Proyecto no disponible') }}</strong>
                        <small>{{ tr('Se eliminó o aún no sincroniza.') }}</small>
                      </span>
                      <button type="button" class="scr-button is-ghost" (click)="service.removeProject(selected.id, member.id)">{{ tr('Quitar') }}</button>
                    }
                  </li>
                }
              </ul>
            } @else {
              <app-empty-state
                [heading]="tr('Colección vacía')"
                [message]="tr('Añade proyectos de tu biblioteca con el buscador de abajo.')"
                icon="book-open"
                [compact]="true"
              />
            }

            <div class="add-row">
              <app-search-field
                [value]="pickerSearch()"
                [placeholder]="tr('Añadir proyecto…')"
                (valueChange)="pickerSearch.set($event)"
              />
            </div>
            @if (availableToAdd().length) {
              <ul class="member-list">
                @for (project of availableToAdd().slice(0, 8); track project.id) {
                  <li class="member-row">
                    <span class="member-cover">
                      <app-project-cover [url]="projectCardImageUrl(project)" [icon]="project.icon" [tint]="project.primaryColor" />
                    </span>
                    <span class="member-copy">
                      <a [routerLink]="['/projects', project.id]"><strong>{{ project.title }}</strong></a>
                      <small>{{ project.projectType }}</small>
                    </span>
                    <button type="button" class="scr-button is-secondary" (click)="service.addProject(selected.id, project.id)">
                      {{ ownerOf(project.id) ? tr('Mover aquí') : tr('Añadir') }}
                    </button>
                  </li>
                }
              </ul>
            } @else if (pickerSearch()) {
              <p class="picker-empty">{{ tr('Sin coincidencias en tu biblioteca.') }}</p>
            }
          }
        </section>
      }
    </div>
    </ion-content>
  `,
  styles: [`
    .collections-tools { margin-bottom: var(--scr-space-4); max-width: 420px; }
    .collections-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--scr-space-3); }
    .collection-card {
      display: grid; gap: var(--scr-space-2); padding: var(--scr-space-4);
      border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-md);
      background: var(--scr-surface-subtle);
      border-top: 3px solid var(--collection-accent);
      box-shadow: var(--scr-contact-shadow);
    }
    .collection-card.is-selected { border-color: var(--collection-accent); background:var(--scr-surface-selected); }
    .card-main {
      display: flex; align-items: center; gap: var(--scr-space-3); min-width: 0;
      border: 0; background: none; color: inherit; padding: 0; cursor: pointer; text-align: left;
    }
    .card-icon {
      display: grid; flex: none; place-items: center; width: 40px; height: 40px;
      border-radius: var(--scr-radius-sm); color: var(--collection-accent);
      background: color-mix(in srgb, var(--collection-accent) 14%, transparent);
    }
    .card-copy { display: grid; gap: 2px; min-width: 0; flex: 1; }
    .card-copy strong { font:600 1.1rem/1.4 var(--scr-font-editorial); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .card-copy small { color: var(--scr-text-secondary); }
    .card-main > app-icon:last-child { color: var(--scr-text-muted); flex: none; }
    .card-actions, .rename-row { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); }
    .is-danger-ghost { color: var(--scr-danger, #dd6b6b); }
    .collection-form {
      display: grid; gap: var(--scr-space-3); margin-bottom: var(--scr-space-4);
      padding: var(--scr-space-4); border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-md); background: var(--scr-panel-bg); max-width: 560px;
    }
    .form-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--scr-space-3); }
    .dot-row { display: flex; gap: var(--scr-space-2); }
    .color-dot {
      width: 28px; height: 28px; border-radius: 50%; border: 2px solid transparent;
      background: none; cursor: pointer; padding: 0;
    }
    .color-dot.is-on { border-color: var(--scr-text-primary); }
    .icon-pick select { min-height: 40px; }
    .form-error { color: var(--scr-danger, #dd6b6b); font-size: var(--scr-type-small); margin: 0; }
    .form-actions { display: flex; flex-wrap: wrap; gap: var(--scr-space-2); }
    .collection-detail { margin-top: var(--scr-space-6); display: grid; gap: var(--scr-space-3); }
    .detail-head { display: grid; gap: 2px; justify-items: start; }
    .detail-head h2 { margin: 0; font-size: 1.2rem; }
    .detail-head p { margin: 0; color: var(--scr-text-secondary); font-size: var(--scr-type-small); }
    .member-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--scr-space-2); }
    .member-row {
      display: flex; align-items: center; gap: var(--scr-space-3);
      padding: var(--scr-space-2) var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-md);
      background: var(--scr-panel-bg);
    }
    .member-cover { width: 52px; flex: none; }
    .member-copy { display: grid; gap: 2px; min-width: 0; flex: 1; }
    .member-copy a { color: inherit; text-decoration: none; }
    .member-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .member-copy small { color: var(--scr-text-secondary); }
    .order-buttons { display: flex; flex: none; gap: 2px; }
    .move-notice {
      display: flex; flex-wrap: wrap; align-items: center; gap: var(--scr-space-2);
      margin: 0; padding: var(--scr-space-2) var(--scr-space-3);
      border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-md);
      background: var(--scr-panel-inset); font-size: var(--scr-type-small);
    }
    .add-row { max-width: 420px; }
    .picker-empty { color: var(--scr-text-secondary); font-size: var(--scr-type-small); }
  `],
})
export class CollectionsPage implements OnInit {
  readonly tr = uiText;

  readonly projectCardImageUrl = projectCardImageUrl;
  readonly colors = COLLECTION_COLORS;
  readonly icons = COLLECTION_ICONS;

  readonly service = inject(CollectionsService);

  readonly search = signal('');
  readonly creating = signal(false);
  readonly draftName = signal('');
  readonly draftColor = signal(COLLECTION_COLORS[0] ?? '#b85c34');
  readonly draftIcon = signal(COLLECTION_ICONS[0] ?? 'folder');
  readonly formError = signal('');
  readonly renamingId = signal<string | null>(null);
  readonly renameDraft = signal('');
  readonly pickerSearch = signal('');

  ngOnInit(): void {
    this.service.reload();
    void this.service.loadLibrary();
  }

  readonly subheading = computed(() => {
    const total = this.service.collections().length;
    if (!total) return uiText('Agrupa tus universos por saga, estado o antojo.');
    const projects = this.service.totalProjects();
    const works = projects === 1 ? uiText('1 obra organizada') : uiText('{p0} obras organizadas', {p0: projects});
    return total === 1 ? uiText('1 colección · {p0}.', {p0: works}) : uiText('{p0} colecciones · {p1}.', {p0: total, p1: works});
  });

  readonly visibleCollections = computed(() => {
    const query = this.search().trim().toLowerCase();
    const items = this.service.collections();
    if (!query) return items;
    return items.filter(c => c.name.toLowerCase().includes(query));
  });

  readonly members = computed(() => {
    const selected = this.service.selected();
    return selected ? this.service.membersOf(selected) : [];
  });

  readonly availableToAdd = computed(() => {
    const selected = this.service.selected();
    if (!selected) return [] as ProjectSummary[];
    const inside = new Set(selected.projectIds);
    const query = this.pickerSearch().trim().toLowerCase();
    return this.service.library().filter(p =>
      !inside.has(p.id) && (!query || p.title.toLowerCase().includes(query)),
    );
  });

  toggleCreate(): void {
    this.creating.update(v => !v);
    this.formError.set('');
  }

  create(): void {
    try {
      const created = this.service.create(this.draftName(), this.draftColor(), this.draftIcon());
      if (!created) {
        this.formError.set(uiText("Ponle un nombre a la colección."));
        return;
      }
      this.draftName.set('');
      this.creating.set(false);
      this.formError.set('');
    } catch (error) {
      this.formError.set(humanError(error));
    }
  }

  select(id: string): void {
    this.service.selectedId.set(id);
    this.pickerSearch.set('');
  }

  startRename(id: string, name: string): void {
    this.renamingId.set(id);
    this.renameDraft.set(name);
  }

  confirmRename(id: string): void {
    this.service.rename(id, this.renameDraft());
    this.renamingId.set(null);
  }

  removeCollection(id: string, name: string): void {
    if (!confirm(uiText("¿Eliminar la colección «{p0}»? Tus proyectos se conservan en la biblioteca.", {p0: (name)}))) return;
    this.service.remove(id);
  }

  countLabel(count: number): string {
    if (!count) return uiText("Sin obras");
    return count === 1 ? '1 obra' : `${count} obras`;
  }

  /** Nombre de la otra colección que contiene el proyecto, si existe. */
  ownerOf(projectId: string): string | null {
    const mine = this.service.selectedId();
    return this.service.collections()
      .find(c => c.id !== mine && c.projectIds.includes(projectId))?.name ?? null;
  }
}
