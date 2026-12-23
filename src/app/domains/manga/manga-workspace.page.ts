import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { Subscription } from 'rxjs';
import { ProjectRepository, humanError } from '../../core/services';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { NarrativeDocument } from '../documents/document.models';
import { CraftPage, ReadingDirection } from './manga-craft';
import { MangaSpreadBoardComponent } from './manga-spread-board.component';
import { resolveEditorExperience } from '../writing-engine/editor-experience.models';
import { SpecializedEditorIconComponent } from '../documents/specialized-editor-icon.component';
import {
  MANGA_TYPE_LABELS,
  MangaDocumentType,
  defaultMangaMetadata,
  isMangaDocumentType,
  nextMangaDocumentType,
  panelPreviewLines,
  readMangaPageMetadata,
  MangaPanelMetadata,
  readMangaPanelMetadata,
} from './manga.models';

@Component({
  standalone: true,
  styleUrls: ['./manga-editor-premium.scss'],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonSpinner,
    MangaSpreadBoardComponent,
    SpecializedEditorIconComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page manga-page" [attr.data-editor-experience]="editorMedium() === 'comic' ? 'COMIC' : 'MANGA'">
        <header class="studio-topbar">
          <div class="studio-topbar-copy">
            <a class="back-link" [routerLink]="['/projects', projectId]">{{ tr('← Proyecto') }}</a>
            <div>
              <p class="eyebrow">{{ tr('Producción secuencial · {p0}', {p0: (editorMedium())}) }}</p>
            <h1><app-editor-mark [experienceKey]="editorMedium() === 'comic' ? 'COMIC' : 'MANGA'" /> {{ editorTitle() }}</h1>
              <p class="muted intro">
                
                {{ tr('Arcos, volúmenes, capítulos, páginas y viñetas en un mismo estudio.') }}
              </p>
            </div>
          </div>

          <button
            type="button"
            class="primary compact"
            *ngIf="childType() && !creating()"
            (click)="creating.set(true)"
          >
            {{ tr('+ Crear {p0}', {p0: (childSingular())}) }}</button>
        </header>

        <nav class="breadcrumbs" [attr.aria-label]="tr('Jerarquía manga')">
          <button type="button" (click)="goTo(null)">{{ tr('Obra') }}</button>
          <ng-container *ngFor="let crumb of breadcrumbs(); trackBy: trackDocument">
            <span>›</span>
            <button type="button" (click)="goTo(crumb.id)">{{ crumb.title }}</button>
          </ng-container>
        </nav>

        <section class="context-card" *ngIf="parent() as current">
          <span>
            <small>{{ typeLabel(current.documentType) }}</small>
            <strong>{{ current.title }}</strong>
            <p *ngIf="current.summary">{{ current.summary }}</p>
          </span>
          <a [routerLink]="detailRoute(current)">{{ tr('Editar ficha') }}</a>
        </section>

        <form
          *ngIf="creating()"
          [formGroup]="form"
          (ngSubmit)="create()"
          class="quick-create"
        >
          <div class="quick-create-heading">
            <div>
              <p class="eyebrow">{{ tr('Añadir a la estructura') }}</p>
              <h2>{{ tr('Nuevo {p0}', {p0: (childSingular())}) }}</h2>
            </div>
            <button type="button" class="quiet-button" (click)="cancelCreate()">{{ tr('Cerrar') }}</button>
          </div>

          <label>
            
            {{ tr('Título') }}
            <input formControlName="title" maxlength="160">
          </label>

          <label>
            
            {{ tr('Resumen opcional') }}
            <textarea formControlName="summary" rows="3" maxlength="1000"></textarea>
          </label>

          <div class="actions">
            <button type="button" class="secondary" (click)="cancelCreate()">{{ tr('Cancelar') }}</button>
            <button class="primary" [disabled]="form.invalid || saving()">
              {{ saving() ? tr('Creando…') : tr('Crear') }}
            </button>
          </div>
        </form>

        <div class="center loading" *ngIf="loading()">
          <ion-spinner [attr.aria-label]="tr('Cargando estructura')" />
        </div>

        <section class="error-state" *ngIf="!loading() && error()">
          <div>
            <strong>{{ tr('No pudimos cargar esta parte del manga.') }}</strong>
            <p>{{ tr(error()) }}</p>
          </div>
          <button type="button" class="secondary compact" (click)="retry()">{{ tr('Reintentar') }}</button>
        </section>

        <ng-container *ngIf="!loading() && !error()">
          <ng-container *ngIf="childType() as type">
            <section class="studio-toolbar">
              <div>
                <small>{{ typeLabel(type) }}</small>
                <h2>{{ typePlural() }}</h2>
              </div>

              <label class="studio-search">
                <span>{{ tr('Buscar') }}</span>
                <input
                  type="search"
                  [value]="search()"
                  (input)="setSearch($event)"
                  [placeholder]="tr('Buscar {p0}', {p0: (typePlural().toLocaleLowerCase())})"
                >
              </label>
            </section>

            <!--
              Cuando el nivel actual contiene páginas, la pantalla deja de ser una
              simple lista y se convierte en un estudio: navegación a la izquierda,
              mesa de luz en el centro y contexto de producción a la derecha.
              Todo sigue alimentado por NarrativeDocument y metadata reales.
            -->
            @if (childType() === 'PAGE') {
              <section class="manga-studio">
                <aside class="studio-rail" [attr.aria-label]="tr('Páginas del capítulo')">
                  <div class="rail-heading">
                    <div>
                      <small>{{ tr('Estructura') }}</small>
                      <strong>{{ tr('Páginas') }}</strong>
                    </div>
                    <span>{{ items().length }}</span>
                  </div>

                  <div class="rail-list" *ngIf="items().length">
                    <article
                      class="rail-item"
                      *ngFor="let item of items(); let index = index; trackBy: trackDocument"
                    >
                      <button type="button" class="rail-open" (click)="openItem(item)">
                        <span class="rail-number">{{ displayNumber(item, index) }}</span>
                        <span class="rail-copy">
                          <strong>{{ item.title }}</strong>
                          <small>{{ statusLabel(item.status) }}</small>
                        </span>
                      </button>

                      <div class="rail-actions">
                        <a [routerLink]="detailRoute(item)" [attr.aria-label]="tr('Editar página')">{{ tr('Editar') }}</a>
                        <button
                          type="button"
                          [attr.aria-label]="tr('Mover página hacia arriba')"
                          (click)="move(index, -1)"
                          [disabled]="!canReorder() || index === 0 || reordering()"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          [attr.aria-label]="tr('Mover página hacia abajo')"
                          (click)="move(index, 1)"
                          [disabled]="!canReorder() || index === items().length - 1 || reordering()"
                        >
                          ↓
                        </button>
                      </div>
                    </article>
                  </div>

                  <div class="rail-empty" *ngIf="!items().length">
                    <strong>{{ search() ? tr('Sin resultados') : tr('Aún no hay páginas') }}</strong>
                    <p>
                      {{
                        search()
                          ? tr('Prueba otra búsqueda.')
                          : tr('Crea la primera página para empezar a componer el capítulo.')
                      }}
                    </p>
                  </div>
                </aside>

                <section class="studio-canvas">
                  <div class="canvas-heading">
                    <div>
                      <small>{{ tr('Mesa de luz') }}</small>
                      <h2>{{ tr('Dobles páginas') }}</h2>
                    </div>

                    <button
                      type="button"
                      class="quiet-button"
                      *ngIf="craftPages().length"
                      (click)="showBoard.set(!showBoard())"
                    >
                      {{ showBoard() ? tr('Ocultar') : tr('Mostrar') }}
                    </button>
                  </div>

                  @if (craftPages().length && !search().trim()) {
                    @if (showBoard()) {
                      <app-manga-spread-board
                        [pages]="craftPages()"
                        [direction]="readingDirection()"
                        (open)="openPage($event)"
                      />
                    } @else {
                      <div class="canvas-placeholder">
                        <strong>{{ tr('Mesa de luz oculta') }}</strong>
                        <p>{{ tr('Vuelve a mostrarla cuando quieras revisar el ritmo entre páginas.') }}</p>
                      </div>
                    }
                  } @else {
                    <div class="canvas-placeholder">
                      <strong>
                        {{ search().trim() ? tr('La mesa de luz se pausa durante la búsqueda') : tr('Todavía no hay páginas para componer') }}
                      </strong>
                      <p>
                        {{
                          search().trim()
                            ? tr('Limpia la búsqueda para volver a ver las dobles páginas.')
                            : tr('Crea páginas y Scriptoria irá formando la lectura del capítulo.')
                        }}
                      </p>
                    </div>
                  }
                </section>

                <aside class="studio-inspector">
                  <div class="inspector-section">
                    <small>{{ tr('Lectura') }}</small>
                    <strong>{{ readingDirection() === 'RTL' ? tr('Derecha → izquierda') : tr('Izquierda → derecha') }}</strong>
                    <p>
                      {{
                        readingDirection() === 'RTL'
                          ? tr('Dirección de lectura de manga.')
                          : tr('Dirección de lectura de cómic occidental.')
                      }}
                    </p>
                  </div>

                  <div class="inspector-section">
                    <small>{{ tr('Producción') }}</small>
                    <dl>
                      <div>
                        <dt>{{ tr('Páginas') }}</dt>
                        <dd>{{ items().length }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Vista') }}</dt>
                        <dd>{{ showBoard() ? tr('Dobles') : tr('Lista') }}</dd>
                      </div>
                      <div>
                        <dt>{{ tr('Orden') }}</dt>
                        <dd>{{ canReorder() ? tr('Editable') : tr('Búsqueda activa') }}</dd>
                      </div>
                    </dl>
                  </div>

                  <button
                    type="button"
                    class="primary inspector-create"
                    *ngIf="!creating()"
                    (click)="creating.set(true)"
                  >
                    
                    {{ tr('+ Nueva página') }}
                  </button>
                </aside>
              </section>
            } @else if (childType() === 'PANEL') {
              <!--
                Una página abierta se trata como un tablero de viñetas. La edición
                profunda sigue viviendo en la ficha existente: no duplicamos el
                editor de metadata ni inventamos persistencia paralela.
              -->
              <section class="panel-studio">
                <aside class="panel-page-card" *ngIf="parent() as currentPage">
                  <small>{{ tr('Página actual') }}</small>
                  <strong>
                    {{ tr('Página {p0}', {p0: (pageNumber(currentPage) ?? '—')}) }}</strong>
                  <span>{{ currentPage.title }}</span>
                  <p *ngIf="currentPage.summary">{{ currentPage.summary }}</p>
                  <a class="secondary compact" [routerLink]="detailRoute(currentPage)">{{ tr('Editar página') }}</a>
                </aside>

                <section class="panel-canvas">
                  <div class="canvas-heading">
                    <div>
                      <small>{{ tr('Canvas de página') }}</small>
                      <h2>{{ tr('Viñetas') }}</h2>
                    </div>
                    <span class="panel-count">{{ items().length }} {{ items().length === 1 ? tr('viñeta') : tr('viñetas') }}</span>
                  </div>

                  <div class="panel-grid" *ngIf="items().length">
                    <article
                      class="panel-card"
                      *ngFor="let item of items(); let index = index; trackBy: trackDocument"
                    >
                      <button class="panel-open" type="button" (click)="openItem(item)">
                        <span class="panel-index">{{ tr('Viñeta {p0}', {p0: (index + 1)}) }}</span>
                        <strong>{{ item.title }}</strong>

                        <span class="panel-preview" *ngIf="preview(item).length; else noPanelPreview">
                          <em *ngFor="let line of preview(item)">{{ line }}</em>
                        </span>

                        <ng-template #noPanelPreview>
                          <span class="panel-preview is-empty">{{ tr('Sin contenido de previsualización.') }}</span>
                        </ng-template>
                      </button>

                      <div class="panel-card-actions">
                        <a [routerLink]="detailRoute(item)">{{ tr('Editar') }}</a>
                        <button
                          type="button"
                          (click)="move(index, -1)"
                          [disabled]="!canReorder() || index === 0 || reordering()"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          (click)="move(index, 1)"
                          [disabled]="!canReorder() || index === items().length - 1 || reordering()"
                        >
                          ↓
                        </button>
                        <button type="button" class="danger-link" (click)="trash(item)">{{ tr('Papelera') }}</button>
                      </div>
                    </article>
                  </div>

                  <div class="empty studio-empty" *ngIf="!items().length">
                    <h2>{{ search() ? tr('Sin resultados') : tr('Aún no hay viñetas') }}</h2>
                    <p class="muted">
                      {{
                        search()
                          ? tr('Prueba otra búsqueda.')
                          : tr('Añade la primera viñeta para comenzar a construir la página.')
                      }}
                    </p>
                  </div>
                </section>

                <aside class="studio-inspector">
                  <div class="inspector-section">
                    <small>{{ tr('Página') }}</small>
                    <strong>{{ items().length }} {{ items().length === 1 ? tr('viñeta') : tr('viñetas') }}</strong>
                    <p>{{ tr('Selecciona una viñeta para editar diálogo, narración, SFX y metadata visual.') }}</p>
                  </div>

                  <div class="inspector-section inspector-tools">
                    <small>{{ tr('Herramientas') }}</small>
                    <span>{{ tr('Viñeta') }}</span>
                    <span>{{ tr('Diálogo') }}</span>
                    <span>{{ tr('Narración') }}</span>
                    <span>{{ tr('SFX') }}</span>
                    <span>{{ tr('Fondo') }}</span>
                    <span>{{ tr('Personajes') }}</span>
                  </div>

                  <button
                    type="button"
                    class="primary inspector-create"
                    *ngIf="!creating()"
                    (click)="creating.set(true)"
                  >
                    
                    {{ tr('+ Nueva viñeta') }}
                  </button>
                </aside>
              </section>
            } @else {
              <!--
                ARC / VOLUME / CHAPTER mantienen la jerarquía existente.
                Solo cambia la composición visual; create/reorder/trash siguen siendo
                exactamente los mismos flujos.
              -->
              <section class="structure-shell">
                <div class="empty" *ngIf="!items().length">
                  <h2>{{ search() ? tr('Sin resultados') : 'Aún no hay ' + typePlural().toLocaleLowerCase() }}</h2>
                  <p class="muted">
                    {{
                      search()
                        ? tr('Prueba otra búsqueda.')
                        : tr('Crea el primer elemento para continuar la estructura.')
                    }}
                  </p>
                </div>

                <div class="manga-list" *ngIf="items().length">
                  <article *ngFor="let item of items(); let index = index; trackBy: trackDocument">
                    <button class="item-main" type="button" (click)="openItem(item)">
                      <span class="number">{{ displayNumber(item, index) }}</span>
                      <span class="item-copy">
                        <small>{{ typeLabel(item.documentType) }} · {{ statusLabel(item.status) }}</small>
                        <strong>{{ item.title }}</strong>
                        <p *ngIf="item.summary">{{ item.summary }}</p>
                      </span>
                      <span class="chevron">›</span>
                    </button>

                    <div class="item-actions">
                      <a [routerLink]="detailRoute(item)">{{ tr('Editar') }}</a>
                      <button
                        type="button"
                        (click)="move(index, -1)"
                        [disabled]="!canReorder() || index === 0 || reordering()"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        (click)="move(index, 1)"
                        [disabled]="!canReorder() || index === items().length - 1 || reordering()"
                      >
                        ↓
                      </button>
                      <button type="button" class="danger-link" (click)="trash(item)">{{ tr('Papelera') }}</button>
                    </div>
                  </article>
                </div>
              </section>
            }
          </ng-container>

          <section class="finished" *ngIf="!childType()">
            <h2>{{ tr('Fin de la jerarquía') }}</h2>
            <p class="muted">{{ tr('Las viñetas se editan desde su ficha individual.') }}</p>
          </section>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    :host{
      display:flex;
      flex-direction:column;
      width:100%;
      height:100%;
      min-height:0;
    }

    ion-content{
      flex:1 1 auto;
      min-height:0;
    }

    .manga-page{
      width:min(100%,1440px);
      margin-inline:auto;
      padding-bottom:32px;
    }

    .studio-topbar{
      display:flex;
      align-items:flex-end;
      justify-content:space-between;
      gap:20px;
      margin-bottom:10px;
    }

    .studio-topbar-copy{
      display:flex;
      align-items:flex-start;
      gap:18px;
      min-width:0;
    }

    .back-link{
      flex:none;
      margin-top:4px;
      color:var(--scr-primary-dark);
      font-weight:var(--scr-weight-bold);
      text-decoration:none;
    }

    .studio-topbar h1{
      margin:2px 0 4px;
      font-family:var(--scr-font-display,serif);
      letter-spacing:-.02em;
    }

    .intro{
      max-width:680px;
      margin:0;
    }

    .eyebrow{
      margin:0;
      color:var(--scr-primary-dark);
      font-size:var(--scr-type-eyebrow);
      font-weight:var(--scr-weight-bold);
      letter-spacing:.12em;
      text-transform:uppercase;
    }

    .breadcrumbs{
      display:flex;
      align-items:center;
      gap:5px;
      overflow:auto;
      margin:16px 0 12px;
      padding-bottom:4px;
      scrollbar-width:none;
    }

    .breadcrumbs::-webkit-scrollbar{display:none}

    .breadcrumbs button{
      flex:0 0 auto;
      min-height:36px;
      padding:6px 9px;
      border:0;
      border-radius:var(--scr-radius-md);
      background:transparent;
      color:var(--scr-primary-dark);
      font-weight:var(--scr-weight-bold);
    }

    .breadcrumbs button:hover{
      background:var(--scr-surface-soft);
    }

    .breadcrumbs span{color:var(--scr-muted)}

    .context-card{
      display:flex;
      justify-content:space-between;
      align-items:center;
      gap:14px;
      margin-bottom:14px;
      padding:12px 14px;
      border:1px solid var(--scr-border);
      border-radius:var(--scr-radius-lg);
      background:var(--scr-surface);
    }

    .context-card span{display:grid;gap:3px;min-width:0}
    .context-card small,
    .studio-toolbar small,
    .canvas-heading small,
    .rail-heading small,
    .inspector-section small,
    .panel-page-card small,
    .item-copy small{
      color:var(--scr-primary-dark);
      font-size:var(--scr-type-eyebrow);
      font-weight:var(--scr-weight-bold);
      letter-spacing:.08em;
      text-transform:uppercase;
    }

    .context-card p{
      margin:0;
      overflow:hidden;
      color:var(--scr-muted);
      text-overflow:ellipsis;
      white-space:nowrap;
    }

    .context-card a{
      flex:0 0 auto;
      color:var(--scr-primary-dark);
      font-weight:var(--scr-weight-bold);
    }

    .quick-create{
      display:grid;
      grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) auto;
      gap:12px;
      align-items:end;
      margin:14px 0;
      padding:14px;
      border:1px solid color-mix(in srgb,var(--scr-primary-dark) 42%,var(--scr-border));
      border-radius:var(--scr-radius-xl);
      background:var(--scr-surface);
    }

    .quick-create-heading{
      display:flex;
      align-items:flex-start;
      justify-content:space-between;
      gap:12px;
      grid-column:1/-1;
    }

    .quick-create-heading h2{
      margin:2px 0 0;
    }

    .quick-create label{
      display:grid;
      gap:5px;
      color:var(--scr-muted);
      font-size:.78rem;
      font-weight:var(--scr-weight-bold);
    }

    .quick-create input,
    .quick-create textarea,
    .studio-search input{
      width:100%;
      border:1px solid var(--scr-border);
      border-radius:var(--scr-radius-md);
      background:var(--scr-surface-soft);
      color:inherit;
    }

    .quick-create input,
    .studio-search input{
      min-height:42px;
      padding:8px 10px;
    }

    .quick-create textarea{
      min-height:76px;
      padding:9px 10px;
      resize:vertical;
    }

    .quick-create .actions{
      display:flex;
      gap:8px;
      align-items:center;
    }

    .studio-toolbar{
      display:flex;
      align-items:end;
      justify-content:space-between;
      gap:16px;
      margin:16px 0 12px;
    }

    .studio-toolbar h2,
    .canvas-heading h2{
      margin:2px 0 0;
    }

    .studio-search{
      display:grid;
      gap:4px;
      width:min(100%,300px);
      color:var(--scr-muted);
      font-size:.75rem;
      font-weight:var(--scr-weight-bold);
    }

    .loading{
      display:grid;
      place-items:center;
      min-height:220px;
    }

    .error-state{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:16px;
      margin:16px 0;
      padding:14px;
      border:1px solid color-mix(in srgb,var(--scr-danger) 44%,var(--scr-border));
      border-radius:var(--scr-radius-lg);
      background:color-mix(in srgb,var(--scr-danger) 8%,var(--scr-surface));
    }

    .error-state p{
      margin:4px 0 0;
      color:var(--scr-muted);
    }

    .manga-studio{
      display:grid;
      grid-template-columns:220px minmax(0,1fr) 230px;
      gap:12px;
      min-height:560px;
      align-items:start;
    }

    .studio-rail,
    .studio-canvas,
    .studio-inspector,
    .panel-page-card,
    .panel-canvas{
      min-width:0;
      border:1px solid var(--scr-border);
      border-radius:var(--scr-radius-xl);
      background:var(--scr-surface);
    }

    .studio-rail,
    .studio-inspector,
    .panel-page-card{
      position:sticky;
      top:12px;
    }

    .studio-rail{
      overflow:hidden;
    }

    .rail-heading{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:10px;
      padding:12px;
      border-bottom:1px solid var(--scr-border);
      background:var(--scr-surface-soft);
    }

    .rail-heading > div{
      display:grid;
      gap:2px;
    }

    .rail-heading > span{
      display:grid;
      place-items:center;
      min-width:28px;
      height:28px;
      padding-inline:7px;
      border:1px solid var(--scr-border);
      border-radius:999px;
      color:var(--scr-muted);
      font-size:.75rem;
      font-variant-numeric:tabular-nums;
    }

    .rail-list{
      display:grid;
      max-height:650px;
      overflow:auto;
    }

    .rail-item + .rail-item{
      border-top:1px solid var(--scr-border);
    }

    .rail-open{
      display:grid;
      grid-template-columns:auto minmax(0,1fr);
      gap:9px;
      width:100%;
      padding:10px;
      border:0;
      background:transparent;
      color:inherit;
      text-align:left;
    }

    .rail-open:hover{
      background:var(--scr-surface-soft);
    }

    .rail-number{
      display:grid;
      place-items:center;
      width:32px;
      height:32px;
      border:1px solid color-mix(in srgb,var(--scr-primary-dark) 38%,var(--scr-border));
      border-radius:var(--scr-radius-md);
      color:var(--scr-primary-dark);
      font-weight:var(--scr-weight-bold);
      font-variant-numeric:tabular-nums;
    }

    .rail-copy{
      display:grid;
      gap:2px;
      min-width:0;
    }

    .rail-copy strong,
    .rail-copy small{
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
    }

    .rail-copy small{
      color:var(--scr-muted);
      font-size:var(--scr-type-nano);
    }

    .rail-actions{
      display:grid;
      grid-template-columns:1fr 38px 38px;
      border-top:1px solid color-mix(in srgb,var(--scr-border) 70%,transparent);
    }

    .rail-actions a,
    .rail-actions button{
      display:grid;
      place-items:center;
      min-height:36px;
      border:0;
      border-right:1px solid var(--scr-border);
      background:var(--scr-surface-soft);
      color:var(--scr-primary-dark);
      font-size:.72rem;
      font-weight:var(--scr-weight-bold);
    }

    .rail-actions button:last-child{
      border-right:0;
    }

    .rail-empty{
      display:grid;
      gap:5px;
      padding:18px 12px;
      text-align:center;
    }

    .rail-empty p{
      margin:0;
      color:var(--scr-muted);
      font-size:.78rem;
    }

    .studio-canvas,
    .panel-canvas{
      padding:12px;
    }

    .canvas-heading{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:12px;
      margin-bottom:10px;
    }

    .canvas-placeholder{
      display:grid;
      place-items:center;
      align-content:center;
      min-height:420px;
      padding:28px;
      border:1px dashed var(--scr-border);
      border-radius:var(--scr-radius-lg);
      color:var(--scr-muted);
      text-align:center;
    }

    .canvas-placeholder strong{
      color:inherit;
      font-family:var(--scr-font-display,serif);
      font-size:1rem;
    }

    .canvas-placeholder p{
      max-width:42ch;
      margin:6px 0 0;
    }

    .studio-inspector{
      display:grid;
      gap:0;
      overflow:hidden;
    }

    .inspector-section{
      display:grid;
      gap:6px;
      padding:13px;
      border-bottom:1px solid var(--scr-border);
    }

    .inspector-section > strong{
      font-family:var(--scr-font-display,serif);
    }

    .inspector-section p{
      margin:0;
      color:var(--scr-muted);
      font-size:.78rem;
      line-height:1.45;
    }

    .inspector-section dl{
      display:grid;
      gap:7px;
      margin:0;
    }

    .inspector-section dl > div{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:10px;
      padding-top:7px;
      border-top:1px solid var(--scr-border);
    }

    .inspector-section dt{
      color:var(--scr-muted);
      font-size:.75rem;
    }

    .inspector-section dd{
      margin:0;
      font-size:.75rem;
      font-weight:var(--scr-weight-bold);
      text-align:right;
    }

    .inspector-tools{
      grid-template-columns:repeat(2,minmax(0,1fr));
    }

    .inspector-tools small{
      grid-column:1/-1;
    }

    .inspector-tools span{
      min-width:0;
      padding:7px 8px;
      border:1px solid var(--scr-border);
      border-radius:var(--scr-radius-md);
      background:var(--scr-surface-soft);
      color:var(--scr-muted);
      font-size:.72rem;
      text-align:center;
    }

    .inspector-create{
      margin:12px;
    }

    .panel-studio{
      display:grid;
      grid-template-columns:190px minmax(0,1fr) 230px;
      gap:12px;
      align-items:start;
    }

    .panel-page-card{
      display:grid;
      gap:7px;
      padding:13px;
    }

    .panel-page-card > strong{
      font-family:var(--scr-font-display,serif);
      font-size:1.15rem;
    }

    .panel-page-card > span{
      color:var(--scr-muted);
      font-size:.78rem;
    }

    .panel-page-card p{
      margin:0;
      color:var(--scr-muted);
      font-size:.78rem;
      line-height:1.45;
    }

    .panel-count{
      flex:none;
      color:var(--scr-muted);
      font-size:.76rem;
      font-variant-numeric:tabular-nums;
    }

    .panel-grid{
      display:grid;
      grid-template-columns:repeat(2,minmax(0,1fr));
      gap:10px;
    }

    .panel-card{
      min-width:0;
      overflow:hidden;
      border:1px solid var(--scr-border);
      border-radius:var(--scr-radius-lg);
      background:var(--scr-surface-soft);
    }

    .panel-open{
      display:grid;
      gap:6px;
      width:100%;
      min-height:150px;
      padding:12px;
      border:0;
      background:transparent;
      color:inherit;
      text-align:left;
    }

    .panel-open:hover{
      background:color-mix(in srgb,var(--scr-primary-dark) 6%,transparent);
    }

    .panel-index{
      color:var(--scr-primary-dark);
      font-size:.7rem;
      font-weight:var(--scr-weight-bold);
      letter-spacing:.06em;
      text-transform:uppercase;
    }

    .panel-preview{
      display:grid;
      gap:3px;
      margin-top:auto;
    }

    .panel-preview em{
      overflow:hidden;
      color:var(--scr-muted);
      font-size:.74rem;
      font-style:normal;
      text-overflow:ellipsis;
      white-space:nowrap;
    }

    .panel-preview.is-empty{
      color:var(--scr-muted);
      font-size:.74rem;
    }

    .panel-card-actions{
      display:grid;
      grid-template-columns:1fr 38px 38px 1fr;
      border-top:1px solid var(--scr-border);
    }

    .panel-card-actions a,
    .panel-card-actions button{
      display:grid;
      place-items:center;
      min-height:38px;
      border:0;
      border-right:1px solid var(--scr-border);
      background:var(--scr-surface);
      color:var(--scr-primary-dark);
      font-size:.72rem;
      font-weight:var(--scr-weight-bold);
    }

    .panel-card-actions .danger-link{
      border-right:0;
      color:var(--scr-danger);
    }

    .structure-shell{
      max-width:960px;
    }

    .manga-list{
      display:grid;
      grid-template-columns:repeat(2,minmax(0,1fr));
      gap:10px;
    }

    .manga-list article{
      min-width:0;
      overflow:hidden;
      border:1px solid var(--scr-border);
      border-radius:var(--scr-radius-xl);
      background:var(--scr-surface);
    }

    .item-main{
      display:grid;
      grid-template-columns:auto 1fr auto;
      align-items:start;
      gap:12px;
      width:100%;
      min-height:96px;
      padding:14px;
      border:0;
      background:transparent;
      color:var(--ion-text-color);
      text-align:left;
    }

    .item-main:hover{
      background:var(--scr-surface-soft);
    }

    .number{
      display:grid;
      place-items:center;
      width:38px;
      height:38px;
      border-radius:var(--scr-radius-md);
      background:var(--scr-surface-soft);
      color:var(--scr-primary-dark);
      font-weight:var(--scr-weight-bold);
      font-variant-numeric:tabular-nums;
    }

    .item-copy{
      display:grid;
      gap:4px;
      min-width:0;
    }

    .item-copy p,
    .item-copy em{
      margin:0;
      overflow:hidden;
      color:var(--scr-muted);
      font-size:.8rem;
      text-overflow:ellipsis;
      white-space:nowrap;
    }

    .item-copy em{font-style:normal}
    .chevron{color:var(--scr-primary-dark);font-size:1.5rem}

    .item-actions{
      display:grid;
      grid-template-columns:1fr 44px 44px 1fr;
      border-top:1px solid var(--scr-border);
    }

    .item-actions a,
    .item-actions button{
      display:grid;
      place-items:center;
      min-height:40px;
      border:0;
      border-right:1px solid var(--scr-border);
      background:var(--scr-surface-soft);
      color:var(--scr-primary-dark);
      font-size:.74rem;
      font-weight:var(--scr-weight-bold);
    }

    .item-actions .danger-link{
      border-right:0;
      color:var(--scr-danger);
    }

    .empty,
    .finished{
      margin-top:16px;
      padding:24px;
      border:1px dashed var(--scr-border);
      border-radius:var(--scr-radius-xl);
      text-align:center;
    }

    .studio-empty{
      margin:0;
      min-height:280px;
      display:grid;
      align-content:center;
    }

    .finished{
      max-width:720px;
    }

    .quiet-button{
      min-height:36px;
      padding:6px 10px;
      border:1px solid var(--scr-border);
      border-radius:var(--scr-radius-md);
      background:var(--scr-surface-soft);
      color:var(--scr-primary-dark);
      font-weight:var(--scr-weight-bold);
    }

    button:disabled{
      cursor:not-allowed;
      opacity:.5;
    }

    @media(max-width:1180px){
      .manga-studio{
        grid-template-columns:190px minmax(0,1fr);
      }

      .manga-studio > .studio-inspector{
        position:static;
        grid-column:1/-1;
        grid-template-columns:repeat(3,minmax(0,1fr));
      }

      .manga-studio > .studio-inspector .inspector-section{
        border-right:1px solid var(--scr-border);
        border-bottom:0;
      }

      .manga-studio > .studio-inspector .inspector-create{
        align-self:center;
      }

      .panel-studio{
        grid-template-columns:170px minmax(0,1fr);
      }

      .panel-studio > .studio-inspector{
        position:static;
        grid-column:1/-1;
        grid-template-columns:1fr 2fr auto;
      }

      .panel-studio > .studio-inspector .inspector-section{
        border-right:1px solid var(--scr-border);
        border-bottom:0;
      }
    }

    @media(max-width:767px){
      .manga-page{
        padding-inline:12px;
      }

      .studio-topbar{
        align-items:stretch;
      }

      .studio-topbar-copy{
        display:grid;
        gap:8px;
      }

      .studio-topbar > .primary{
        align-self:flex-start;
      }

      .context-card{
        align-items:flex-start;
      }

      .quick-create{
        grid-template-columns:1fr;
      }

      .quick-create-heading{
        grid-column:auto;
      }

      .studio-toolbar{
        display:grid;
        align-items:stretch;
      }

      .studio-search{
        width:100%;
      }

      .manga-studio,
      .panel-studio{
        grid-template-columns:1fr;
      }

      .studio-rail,
      .studio-inspector,
      .panel-page-card{
        position:static;
      }

      .studio-rail{
        display:grid;
      }

      .rail-heading{
        padding:10px 12px;
      }

      .rail-list{
        grid-auto-flow:column;
        grid-auto-columns:minmax(170px,72%);
        max-height:none;
        overflow-x:auto;
        overflow-y:hidden;
        scroll-snap-type:x proximity;
        scrollbar-width:none;
      }

      .rail-list::-webkit-scrollbar{
        display:none;
      }

      .rail-item{
        border-top:0 !important;
        border-right:1px solid var(--scr-border);
        scroll-snap-align:start;
      }

      .studio-canvas{
        min-height:0;
      }

      .canvas-placeholder{
        min-height:260px;
      }

      .manga-studio > .studio-inspector,
      .panel-studio > .studio-inspector{
        display:grid;
        grid-template-columns:1fr;
      }

      .manga-studio > .studio-inspector .inspector-section,
      .panel-studio > .studio-inspector .inspector-section{
        border-right:0;
        border-bottom:1px solid var(--scr-border);
      }

      .panel-grid,
      .manga-list{
        grid-template-columns:1fr;
      }

      .panel-open{
        min-height:120px;
      }
    }

    @media(max-width:520px){
      .studio-topbar{
        display:grid;
      }

      .studio-topbar > .primary{
        width:100%;
      }

      .context-card{
        display:grid;
      }

      .context-card a{
        justify-self:start;
      }

      .item-actions,
      .panel-card-actions{
        grid-template-columns:1fr 42px 42px 1fr;
      }

      .error-state{
        display:grid;
      }
    }

    @media(prefers-reduced-motion:reduce){
      *{
        scroll-behavior:auto !important;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MangaWorkspacePage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;

  readonly parentId = signal<string | null>(null);
  readonly parent = signal<NarrativeDocument | null>(null);
  readonly breadcrumbs = signal<NarrativeDocument[]>([]);
  readonly childType = signal<MangaDocumentType | null>('ARC');
  readonly items = signal<NarrativeDocument[]>([]);

  readonly creating = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly reordering = signal(false);
  readonly search = signal('');
  readonly error = signal('');
  readonly showBoard = signal(true);

  readonly form;

  private readonly subscription = new Subscription();
  private readonly projects = inject(ProjectRepository);

  private searchTimer?: ReturnType<typeof setTimeout>;
  private request = 0;
  private itemsRequest = 0;

  /** Viñetas por página, usadas por la mesa de luz para representar la mancha. */
  private readonly panelsByPage = signal<ReadonlyMap<string, MangaPanelMetadata[]>>(new Map());
  private readonly projectType = signal<string>('');

  readonly readingDirection = computed<ReadingDirection>(
    () => this.projectType() === 'MANGA' ? 'RTL' : 'LTR',
  );

  editorMedium(): string {
    return this.projectType() === 'COMIC' ? 'comic' : 'manga';
  }

  editorTitle(): string {
    return this.projectType() === 'COMIC' ? uiText('Editor de comic') : uiText('Editor de manga');
  }

  readonly craftPages = computed<CraftPage[]>(() => {
    const panels = this.panelsByPage();

    return this.items()
      .filter(item => item.documentType === 'PAGE')
      .map((item, index) => ({
        id: item.id,
        title: item.title,
        pageNumber: readMangaPageMetadata(item.metadata).pageNumber ?? index + 1,
        panels: panels.get(item.id) ?? [],
      }));
  });

  constructor(
    private readonly route: ActivatedRoute,
    fb: FormBuilder,
    private readonly documents: DocumentRepository,
    private readonly router: Router,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';

    this.form = fb.nonNullable.group({
      title: ['', [Validators.required, Validators.maxLength(160)]],
      summary: [''],
    });
  }

  ngOnInit(): void {
    void this.loadProjectType();

    this.subscription.add(
      this.route.queryParamMap.subscribe(params => {
        /*
          Un cambio de parentId invalida búsqueda y peticiones del nivel anterior.
          Así un debounce viejo no puede disparar una carga sobre el nuevo contexto.
        */
        clearTimeout(this.searchTimer);
        this.searchTimer = undefined;
        this.itemsRequest++;

        this.search.set('');
        this.parentId.set(params.get('parentId'));
        this.creating.set(false);

        void this.reloadContext();
      }),
    );
  }

  ngOnDestroy(): void {
    this.request++;
    this.itemsRequest++;
    clearTimeout(this.searchTimer);
    this.subscription.unsubscribe();
  }

  private async loadProjectType(): Promise<void> {
    try {
      const result = await this.projects.get(this.projectId);
      this.projectType.set(resolveEditorExperience(result.project).key);
    } catch {
      // Fallback seguro: si no conocemos el tipo, usamos lectura occidental.
      this.projectType.set('');
    }
  }

  async goTo(parentId: string | null): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: parentId ? { parentId } : {},
      replaceUrl: false,
    });
  }

  async openItem(item: NarrativeDocument): Promise<void> {
    if (item.documentType === 'PANEL') {
      await this.router.navigate(this.detailRoute(item));
      return;
    }

    await this.goTo(item.id);
  }

  async openPage(pageId: string): Promise<void> {
    await this.goTo(pageId);
  }

  retry(): void {
    void this.reloadContext();
  }

  setSearch(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.search.set(value);

    clearTimeout(this.searchTimer);

    /*
      Capturamos el contexto actual. Si el usuario navega antes de que termine el
      debounce, la búsqueda antigua se descarta en vez de ejecutarse en otra rama.
    */
    const contextVersion = this.request;
    const contextParentId = this.parentId();
    const contextType = this.childType();

    this.searchTimer = setTimeout(() => {
      if (
        contextVersion !== this.request ||
        contextParentId !== this.parentId() ||
        contextType !== this.childType()
      ) {
        return;
      }

      void this.loadItems(contextVersion);
    }, 280);
  }

  cancelCreate(): void {
    this.creating.set(false);
    this.form.reset();
  }

  async create(): Promise<void> {
    const type = this.childType();

    if (!type || this.form.invalid || this.saving()) {
      return;
    }

    this.saving.set(true);
    this.error.set('');

    try {
      const value = this.form.getRawValue();

      const created = await this.documents.create({
        projectId: this.projectId,
        parentId: this.parentId(),
        documentType: type,
        title: value.title,
        summary: value.summary,
        metadata: defaultMangaMetadata(type, this.items().length),
      });

      this.form.reset();
      this.creating.set(false);
      this.search.set('');

      await this.loadItems();

      if (type === 'PANEL') {
        await this.router.navigate(this.detailRoute(created));
      }
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.saving.set(false);
    }
  }

  async move(index: number, direction: -1 | 1): Promise<void> {
    const target = index + direction;

    if (
      !this.canReorder() ||
      target < 0 ||
      target >= this.items().length ||
      this.reordering()
    ) {
      return;
    }

    const previous = this.items();
    const next = [...previous];
    [next[index], next[target]] = [next[target], next[index]];

    this.items.set(next);
    this.reordering.set(true);
    this.error.set('');

    try {
      await this.documents.reorder(
        this.projectId,
        this.parentId(),
        this.childType()!,
        next.map(item => item.id),
      );

      if (this.childType() === 'PAGE') {
        // CraftPages deriva de items(): no hace falta reconstruir otra fuente de verdad.
        this.items.set([...next]);
      }
    } catch (error) {
      this.items.set(previous);
      this.error.set(humanError(error));
    } finally {
      this.reordering.set(false);
    }
  }

  async trash(item: NarrativeDocument): Promise<void> {
    if (!confirm(uiText("¿Mover “{p0}” y ocultarlo de esta estructura?", {p0: (item.title)}))) {
      return;
    }

    this.error.set('');

    try {
      await this.documents.moveToTrash(this.projectId, item.id,item.version);
      this.items.update(items => items.filter(candidate => candidate.id !== item.id));

      if (item.documentType === 'PAGE') {
        const next = new Map(this.panelsByPage());
        next.delete(item.id);
        this.panelsByPage.set(next);
      }
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  detailRoute(item: NarrativeDocument): string[] {
    return ['/projects', this.projectId, 'manga', item.id];
  }

  displayNumber(item: NarrativeDocument, index: number): number {
    return item.documentType === 'PAGE'
      ? readMangaPageMetadata(item.metadata).pageNumber ?? index + 1
      : index + 1;
  }

  pageNumber(item: NarrativeDocument): number | null {
    if (item.documentType !== 'PAGE') {
      return null;
    }

    return readMangaPageMetadata(item.metadata).pageNumber ?? null;
  }

  preview(item: NarrativeDocument): string[] {
    return panelPreviewLines(readMangaPanelMetadata(item.metadata)).slice(0, 2);
  }

  typeLabel(type: string): string {
    return isMangaDocumentType(type) ? MANGA_TYPE_LABELS[type].singular : type;
  }

  typePlural(): string {
    const type = this.childType();
    return type ? MANGA_TYPE_LABELS[type].plural : '';
  }

  childSingular(): string {
    const type = this.childType();
    return type ? MANGA_TYPE_LABELS[type].singular : 'elemento';
  }

  statusLabel(status: string): string {
    return ({
      IDEA: 'Idea',
      PLANNED: 'Planeado',
      DRAFT: 'Borrador',
      REVISION: 'Revisión',
      COMPLETE: 'Terminado',
    } as Record<string, string>)[status] ?? status;
  }

  canReorder(): boolean {
    return !this.search().trim();
  }

  trackDocument(_index: number, document: NarrativeDocument): string {
    return document.id;
  }

  private async reloadContext(): Promise<void> {
    const version = ++this.request;

    /*
      Invalida cualquier listado/panel load del contexto anterior antes de
      comenzar la nueva navegación.
    */
    this.itemsRequest++;
    this.loading.set(true);
    this.error.set('');
    this.items.set([]);
    this.panelsByPage.set(new Map());

    try {
      const parentId = this.parentId();

      if (!parentId) {
        this.parent.set(null);
        this.breadcrumbs.set([]);
        this.childType.set('ARC');
      } else {
        const ancestors: NarrativeDocument[] = [];
        const visited = new Set<string>();

        let current: NarrativeDocument | null = await this.documents.get(
          this.projectId,
          parentId,
        );

        while (current) {
          if (!isMangaDocumentType(current.documentType)) {
            throw new Error('Este documento no pertenece a la estructura manga.');
          }

          if (visited.has(current.id)) {
            throw new Error('La jerarquía manga contiene un ciclo.');
          }

          visited.add(current.id);
          ancestors.unshift(current);

          if (ancestors.length > 5) {
            throw new Error('La jerarquía manga contiene una profundidad inválida.');
          }

          current = current.parentId
            ? await this.documents.get(this.projectId, current.parentId)
            : null;

          if (version !== this.request) {
            return;
          }
        }

        const parent = ancestors[ancestors.length - 1];

        if (!parent) {
          throw new Error('No pudimos resolver el contexto manga solicitado.');
        }

        this.parent.set(parent);
        this.breadcrumbs.set(ancestors);
        this.childType.set(
          nextMangaDocumentType(parent.documentType as MangaDocumentType),
        );
      }

      if (version === this.request) {
        await this.loadItems(version);
      }
    } catch (error) {
      if (version === this.request) {
        this.items.set([]);
        this.panelsByPage.set(new Map());
        this.error.set(humanError(error));
      }
    } finally {
      if (version === this.request) {
        this.loading.set(false);
      }
    }
  }

  private async loadItems(contextVersion = this.request): Promise<void> {
    const listVersion = ++this.itemsRequest;
    const type = this.childType();

    if (!type) {
      this.items.set([]);
      this.panelsByPage.set(new Map());
      return;
    }

    const result: NarrativeDocument[] = [];
    let page = 0;
    let hasMore = true;

    try {
      while (hasMore && page < 200) {
        const batch = await this.documents.list({
          projectId: this.projectId,
          parentId: this.parentId(),
          documentType: type,
          search: this.search(),
          page,
          pageSize: 50,
        });

        /*
          DocumentRepository no expone AbortSignal aquí, así que cancelamos de
          forma cooperativa: una navegación/búsqueda nueva evita seguir
          solicitando páginas del listado viejo.
        */
        if (
          contextVersion !== this.request ||
          listVersion !== this.itemsRequest
        ) {
          return;
        }

        result.push(...batch.items);
        hasMore = batch.hasMore;
        page++;
      }

      if (
        contextVersion === this.request &&
        listVersion === this.itemsRequest
      ) {
        this.items.set(result);

        if (type === 'PAGE') {
          void this.loadPanels(result, listVersion);
        } else {
          this.panelsByPage.set(new Map());
        }
      }
    } catch (error) {
      if (
        contextVersion === this.request &&
        listVersion === this.itemsRequest
      ) {
        this.items.set([]);
        this.panelsByPage.set(new Map());
        this.error.set(humanError(error));
      }
    }
  }

  /**
   * Carga las viñetas de las páginas visibles para la mesa de luz.
   *
   * El repositorio solo filtra por un parentId, por lo que seguimos necesitando
   * una consulta por página. Las hacemos en lotes pequeños para evitar una
   * ráfaga de decenas de requests simultáneas y detenemos la carga si cambia el
   * contexto.
   */
  private async loadPanels(
    pages: readonly NarrativeDocument[],
    listVersion = this.itemsRequest,
  ): Promise<void> {
    if (!pages.length) {
      this.panelsByPage.set(new Map());
      return;
    }

    const contextVersion = this.request;
    const entries: Array<[string, MangaPanelMetadata[]]> = [];
    const concurrency = 6;

    for (let start = 0; start < pages.length; start += concurrency) {
      if (
        contextVersion !== this.request ||
        listVersion !== this.itemsRequest
      ) {
        return;
      }

      const chunk = pages.slice(start, start + concurrency);

      const chunkEntries = await Promise.all(
        chunk.map(async (page): Promise<[string, MangaPanelMetadata[]]> => {
          try {
            const result = await this.documents.list({
              projectId: this.projectId,
              parentId: page.id,
              documentType: 'PANEL',
              page: 0,
              pageSize: 50,
            });

            return [
              page.id,
              result.items.map(item => readMangaPanelMetadata(item.metadata)),
            ];
          } catch {
            /*
              La mesa de luz es una vista auxiliar. Una página que no pudo cargar
              viñetas se representa vacía sin tumbar el workspace completo.
            */
            return [page.id, []];
          }
        }),
      );

      if (
        contextVersion !== this.request ||
        listVersion !== this.itemsRequest
      ) {
        return;
      }

      entries.push(...chunkEntries);
    }

    this.panelsByPage.set(new Map(entries));
  }
}
