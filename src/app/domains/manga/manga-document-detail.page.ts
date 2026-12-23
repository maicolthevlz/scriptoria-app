import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { Subscription } from 'rxjs';

import { ProjectRepository, humanError } from '../../core/services';
import { resolveEditorExperience } from '../writing-engine/editor-experience.models';
import { SpecializedEditorIconComponent } from '../documents/specialized-editor-icon.component';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { DocumentStatus, NarrativeDocument } from '../documents/document.models';
import { NarrativeEntity } from '../entities/entity.models';
import {
  CraftPage,
  pageStats,
  reviewPage,
  summarizeCraft,
} from './manga-craft';
import { MangaMediaGalleryComponent } from './manga-media-gallery.component';
import {
  EMPTY_MANGA_PANEL,
  MANGA_ANGLE_PRESETS,
  MANGA_PAGE_LAYOUT_PRESETS,
  MANGA_PACING_PRESETS,
  MANGA_SHOT_PRESETS,
  MANGA_TYPE_LABELS,
  MangaPanelMetadata,
  defaultMangaMetadata,
  isMangaDocumentType,
  mergeMangaMetadata,
  panelPreviewLines,
  readMangaPageMetadata,
  readMangaPanelMetadata,
} from './manga.models';

@Component({
  standalone: true,
  styleUrls: ['./manga-editor-premium.scss'],
  imports: [AdvancedSectionComponent, 
    CommonModule,
    SpecializedEditorIconComponent,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonSpinner,
    MangaMediaGalleryComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page manga-detail" [attr.data-editor-experience]="editorExperience().key">
        <header class="detail-topbar">
          <a
            class="back-link"
            [routerLink]="['/projects', projectId, 'manga']"
            [queryParams]="document()?.parentId ? { parentId: document()!.parentId } : {}"
          >
            
            {{ tr('← Estructura') }}
          </a>

          <span
            class="save-state"
            [class.is-saving]="saveState() === 'saving'"
            [class.is-saved]="saveState() === 'saved'"
            [class.is-error]="saveState() === 'error'"
          >
            <span class="save-dot"></span>
            {{ saveLabel() }}
          </span>
        </header>

        <div class="center loading" *ngIf="loading()">
          <ion-spinner [attr.aria-label]="tr('Cargando ficha manga')" />
        </div>

        <section class="load-error" *ngIf="!loading() && error() && !document()">
          <div>
            <strong>{{ tr('No pudimos abrir este elemento.') }}</strong>
            <p>{{ tr(error()) }}</p>
          </div>
          <button type="button" class="secondary compact" (click)="retryLoad()">
            
            {{ tr('Reintentar') }}
          </button>
        </section>

        <ng-container *ngIf="document() as item">
          <section class="trash-notice" *ngIf="item.status === 'TRASHED'">
            <div>
              <strong>{{ tr('Este elemento está en la papelera.') }}</strong>
              <p>{{ tr('Restaúralo para volver a editarlo.') }}</p>
            </div>
            <button
              type="button"
              class="secondary"
              (click)="restore()"
            >
              
              {{ tr('Restaurar') }}
            </button>
          </section>

          <ng-container *ngIf="item.status !== 'TRASHED'">
            <section class="document-heading">
              <div class="medium-identity"><app-editor-mark [experienceKey]="editorExperience().key" /><strong>{{editorExperience().label}}</strong></div>
              <p class="eyebrow">{{ tr('{p0} de manga / cómic', {p0: (typeLabel(item))}) }}</p>

              <form [formGroup]="headerForm" class="header-form">
                <input
                  class="title-input"
                  formControlName="title"
                  maxlength="160"
                  [attr.aria-label]="tr('Título')"
                >

                <textarea
                  [attr.aria-label]="tr('Resumen')" formControlName="summary"
                  rows="2"
                  maxlength="1000"
                  [placeholder]="tr('Resumen o intención de este elemento')"
                ></textarea>

                <label class="status-field">
                  <span>{{ tr('Estado') }}</span>
                  <select formControlName="status">
                    <option value="IDEA">{{ tr('Idea') }}</option>
                    <option value="PLANNED">{{ tr('Planeado') }}</option>
                    <option value="DRAFT">{{ tr('Borrador') }}</option>
                    <option value="REVISION">{{ tr('Revisión') }}</option>
                    <option value="COMPLETE">{{ tr('Terminado') }}</option>
                    <option value="ARCHIVED">{{ tr('Archivado') }}</option>
                  </select>
                </label>
              </form>
            </section>

            <section
              *ngIf="error()"
              class="inline-error"
              role="status"
              aria-live="polite"
            >
              <span>{{ tr(error()) }}</span>
              <button type="button" class="quiet-button" (click)="dismissError()">
                
                {{ tr('Cerrar') }}
              </button>
            </section>

            <!-- ═══════════════════════════════════════════════════════════
                 PAGE — composición real de página
                 ═══════════════════════════════════════════════════════════ -->
            <section *ngIf="item.documentType === 'PAGE'" class="editor-card page-editor">
              <div class="section-title">
                <span>
                  <small>{{ tr('Composición') }}</small>
                  <h2>{{ tr('Ficha de página') }}</h2>
                </span>

                <a
                  [routerLink]="['/projects', projectId, 'manga']"
                  [queryParams]="{ parentId: item.id }"
                >
                  
                  {{ tr('Abrir viñetas →') }}
                </a>
              </div>

              <div class="page-workspace">
                <form [formGroup]="pageForm" class="field-grid page-fields">
                  <label>
                    <span>{{ tr('Número de página') }}</span>
                    <input
                      type="number"
                      min="1"
                      formControlName="pageNumber"
                    >
                  </label>

                  <label>
                    <span>{{ tr('Diseño') }}</span>
                    <input
                      formControlName="layout"
                      maxlength="120"
                      list="manga-layout-presets"
                      [placeholder]="tr('Retícula, splash, composición libre…')"
                    >
                    <datalist id="manga-layout-presets">
                      <option
                        *ngFor="let option of layoutPresets"
                        [value]="option"
                      ></option>
                    </datalist>
                  </label>

                  <scr-advanced-section [label]="tr('Ritmo de la página')"><label>
                    <span>{{ tr('Ritmo') }}</span>
                    <input
                      formControlName="pacing"
                      maxlength="160"
                      list="manga-pacing-presets"
                      [placeholder]="tr('Lento, equilibrado, dinámico…')"
                    >
                    <datalist id="manga-pacing-presets">
                      <option
                        *ngFor="let option of pacingPresets"
                        [value]="option"
                      ></option>
                    </datalist>
                  </label></scr-advanced-section>

                  <scr-advanced-section [label]="tr('Notas de producción')"><label class="wide">
                    <span>{{ tr('Notas de producción') }}</span>
                    <textarea
                      formControlName="productionNotes"
                      rows="4"
                      [placeholder]="tr('Composición, intención del giro, referencias para dibujo…')"
                    ></textarea>
                  </label></scr-advanced-section>
                </form>

                <aside class="craft-inspector" *ngIf="pageCraft() as craft">
                  <div class="craft-heading">
                    <small>{{ tr('Lectura editorial') }}</small>
                    <strong>{{ tr('Página {p0}', {p0: (craft.pageNumber)}) }}</strong>
                  </div>

                  <dl class="craft-stats" *ngIf="pageCraftStats() as stats">
                    <div>
                      <dt>{{ tr('Viñetas') }}</dt>
                      <dd>{{ stats.panelCount }}</dd>
                    </div>
                    <div>
                      <dt>{{ tr('Palabras') }}</dt>
                      <dd>{{ stats.wordCount }}</dd>
                    </div>
                    <div>
                      <dt>{{ tr('Ritmo') }}</dt>
                      <dd>{{ stats.rhythm }}</dd>
                    </div>
                    <div>
                      <dt>{{ tr('Avisos') }}</dt>
                      <dd>{{ pageIssues().length }}</dd>
                    </div>
                  </dl>

                  <div
                    class="craft-note"
                    [class.is-clear]="pageIssues().length === 0"
                  >
                    <strong>
                      {{ pageIssues().length ? tr('Para revisar') : tr('Sin avisos editoriales') }}
                    </strong>
                    <p>
                      {{
                        pageIssues().length
                          ? pageIssueSummary()
                          : tr('La página no supera los umbrales heurísticos actuales.')
                      }}
                    </p>
                  </div>
                </aside>
              </div>

              <div class="panel-heading">
                <div>
                  <strong>{{ tr('Viñetas') }}</strong>
                  <small>{{ tr('{p0} en esta página', {p0: (panels().length)}) }}</small>
                </div>

                <button
                  type="button"
                  class="secondary compact"
                  (click)="createPanel()"
                  [disabled]="creatingPanel()"
                >
                  {{ creatingPanel() ? tr('Creando…') : tr('+ Nueva viñeta') }}
                </button>
              </div>

              <div class="panel-strip" *ngIf="panels().length">
                <article
                  *ngFor="let panel of panels(); let index = index; trackBy: trackDocument"
                >
                  <a [routerLink]="['/projects', projectId, 'manga', panel.id]">
                    <span>{{ index + 1 }}</span>

                    <div class="panel-strip-copy">
                      <strong>{{ panel.title }}</strong>
                      <small>{{ panelPreview(panel) }}</small>
                    </div>
                  </a>

                  <div>
                    <button
                      type="button"
                      [attr.aria-label]="tr('Mover viñeta hacia arriba')"
                      (click)="movePanel(index, -1)"
                      [disabled]="index === 0 || reorderingPanels()"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      [attr.aria-label]="tr('Mover viñeta hacia abajo')"
                      (click)="movePanel(index, 1)"
                      [disabled]="index === panels().length - 1 || reorderingPanels()"
                    >
                      ↓
                    </button>
                  </div>
                </article>
              </div>

              <section class="empty-panels" *ngIf="!panels().length">
                <strong>{{ tr('Aún no hay viñetas.') }}</strong>
                <p>{{ tr('La página está lista. Añade la primera viñeta para empezar a componerla.') }}</p>
              </section>

              <section class="page-flow" *ngIf="panels().length">
                <div class="flow-heading">
                  <div>
                    <small>{{ tr('Vista de página individual') }}</small>
                    <h3>{{ tr('Flujo de lectura') }}</h3>
                  </div>
                  <span>{{ panels().length }} {{ panels().length === 1 ? tr('viñeta') : tr('viñetas') }}</span>
                </div>

                <a
                  *ngFor="let panel of panels(); let index = index; trackBy: trackDocument"
                  [routerLink]="['/projects', projectId, 'manga', panel.id]"
                >
                  <span>{{ index + 1 }}</span>

                  <div>
                    <strong>{{ panel.title }}</strong>

                    <p *ngFor="let line of panelLines(panel)">
                      {{ line }}
                    </p>

                    <p
                      *ngIf="!panelLines(panel).length"
                      class="muted"
                    >
                      
                      {{ tr('Viñeta aún sin descripción.') }}
                    </p>
                  </div>
                </a>
              </section>
            </section>

            <!-- ═══════════════════════════════════════════════════════════
                 PANEL — inspector de viñeta
                 ═══════════════════════════════════════════════════════════ -->
            <section *ngIf="item.documentType === 'PANEL'" class="editor-card panel-editor">
              <div class="section-title">
                <span>
                  <small>{{ tr('Dirección visual') }}</small>
                  <h2>{{ tr('Ficha de viñeta') }}</h2>
                </span>
              </div>

              <div class="panel-workspace">
                <form [formGroup]="panelForm" class="panel-fields">
                  <section class="field-section">
                    <header>
                      <small>{{ tr('Viñeta') }}</small>
                      <strong>{{ tr('Qué ocurre y cómo se ve') }}</strong>
                    </header>

                    <label class="wide">
                      <span>{{ tr('Descripción visual') }}</span>
                      <textarea
                        formControlName="visualDescription"
                        rows="4"
                        [placeholder]="tr('Qué se ve exactamente en la viñeta')"
                      ></textarea>
                    </label>

                    <label class="wide">
                      <span>{{ tr('Acción') }}</span>
                      <textarea
                        formControlName="action"
                        rows="3"
                        [placeholder]="tr('Movimiento, gesto o cambio')"
                      ></textarea>
                    </label>

                    <div class="two-fields">
                      <scr-advanced-section [label]="tr('Plano de cámara')"><label>
                        <span>{{ tr('Plano') }}</span>
                        <select formControlName="shot">
                          <option value="">{{ tr('Sin definir') }}</option>
                          <option
                            *ngFor="let option of shotPresets"
                            [value]="option"
                          >
                            {{ option }}
                          </option>
                        </select>
                      </label></scr-advanced-section>

                      <scr-advanced-section [label]="tr('Ángulo de cámara')"><label>
                        <span>{{ tr('Ángulo') }}</span>
                        <select formControlName="angle">
                          <option value="">{{ tr('Sin definir') }}</option>
                          <option
                            *ngFor="let option of anglePresets"
                            [value]="option"
                          >
                            {{ option }}
                          </option>
                        </select>
                      </label></scr-advanced-section>
                    </div>

                    <div class="two-fields">
                      <label>
                        <span>{{ tr('Lugar') }}</span>
                        <select formControlName="placeId">
                          <option value="">{{ tr('Sin lugar vinculado') }}</option>
                          <option
                            *ngFor="let place of places()"
                            [value]="place.id"
                          >
                            {{ place.name }}
                          </option>
                        </select>
                      </label>

                      <scr-advanced-section [label]="tr('Iluminación')"><label>
                        <span>{{ tr('Iluminación') }}</span>
                        <input
                          formControlName="lighting"
                          maxlength="240"
                          [placeholder]="tr('Contraluz, neón, penumbra…')"
                        >
                      </label></scr-advanced-section>
                    </div>

                    <label class="wide">
                      <span>{{ tr('Fondo') }}</span>
                      <input
                        formControlName="background"
                        maxlength="240"
                        [placeholder]="tr('Entorno, detalle del escenario o tratamiento')"
                      >
                    </label>
                  </section>

                  <section class="field-section">
                    <header>
                      <small>{{ tr('Texto') }}</small>
                      <strong>{{ tr('Lo que se lee dentro de la viñeta') }}</strong>
                    </header>

                    <label class="wide">
                      <span>{{ tr('Diálogo') }}</span>
                      <textarea
                        formControlName="dialogue"
                        rows="3"
                        [placeholder]="tr('Una línea por bocadillo cuando sea útil')"
                      ></textarea>
                    </label>

                    <label class="wide">
                      <span>{{ tr('Pensamiento') }}</span>
                      <textarea
                        formControlName="thought"
                        rows="3"
                      ></textarea>
                    </label>

                    <label class="wide">
                      <span>{{ tr('Narración / cartela') }}</span>
                      <textarea
                        formControlName="narration"
                        rows="3"
                      ></textarea>
                    </label>

                    <label class="wide">
                      <span>{{ tr('Efectos de sonido / SFX') }}</span>
                      <input
                        formControlName="soundEffects"
                        maxlength="300"
                        [placeholder]="tr('BUM, CRASH, tic…')"
                      >
                    </label>
                  </section>

                  <fieldset class="character-picker">
                    <legend>{{ tr('Personajes visibles') }}</legend>

                    <label *ngFor="let character of characters()">
                      <input
                        type="checkbox"
                        [checked]="hasCharacter(character.id)"
                        (change)="toggleCharacter(character.id, $event)"
                      >
                      <span>{{ character.name }}</span>
                    </label>

                    <p
                      class="muted"
                      *ngIf="!characters().length"
                    >
                      
                      {{ tr('No hay personajes activos en el proyecto.') }}
                    </p>
                  </fieldset>
                </form>

                <aside class="panel-preview-wrap">
                  <div class="preview-heading">
                    <div>
                      <small>{{ tr('Previsualización') }}</small>
                      <strong>{{ tr('Lectura de viñeta') }}</strong>
                    </div>
                    <span>{{ tr('{p0} pal.', {p0: (panelWordTotal())}) }}</span>
                  </div>

                  <article class="panel-preview" [attr.aria-label]="tr('Previsualización de viñeta')">
                    <div class="preview-stage">
                      <small
                        *ngIf="panelForm.controls.shot.value || panelForm.controls.angle.value"
                      >
                        {{ panelForm.controls.shot.value }}
                        <ng-container
                          *ngIf="panelForm.controls.shot.value && panelForm.controls.angle.value"
                        >
                          ·
                        </ng-container>
                        {{ panelForm.controls.angle.value }}
                      </small>

                      <p>
                        {{
                          panelForm.controls.visualDescription.value ||
                          panelForm.controls.action.value ||
                          tr('La previsualización aparecerá mientras completas la ficha.')
                        }}
                      </p>

                      <strong *ngIf="panelForm.controls.soundEffects.value">
                        {{ panelForm.controls.soundEffects.value }}
                      </strong>
                    </div>

                    <blockquote *ngIf="panelForm.controls.dialogue.value">
                      {{ panelForm.controls.dialogue.value }}
                    </blockquote>

                    <p
                      class="thought"
                      *ngIf="panelForm.controls.thought.value"
                    >
                      {{ panelForm.controls.thought.value }}
                    </p>

                    <p
                      class="narration"
                      *ngIf="panelForm.controls.narration.value"
                    >
                      {{ panelForm.controls.narration.value }}
                    </p>
                  </article>

                  <div
                    class="density-note"
                    [class.is-warning]="panelWordTotal() > 35"
                  >
                    <strong>{{ tr('Densidad de texto') }}</strong>
                    <p>
                      {{
                        panelWordTotal() > 35
                          ? tr('Esta viñeta supera el umbral editorial de 35 palabras. Revisa cuánto espacio ocupará el texto.')
                          : tr('La densidad textual está dentro del umbral editorial actual.')
                      }}
                    </p>
                  </div>
                </aside>
              </div>
            </section>

            <!-- ARC / VOLUME / CHAPTER -->
            <section
              *ngIf="item.documentType !== 'PAGE' && item.documentType !== 'PANEL'"
              class="editor-card simple-card"
            >
              <h2>
                {{ tr('{p0} dentro de este {p1}', {p0: (childrenLabel(item)), p1: (typeLabel(item))}) }}</h2>

              <p class="muted">
                
                {{ tr('Usa la estructura para crear, ordenar y abrir los elementos dependientes.') }}
              </p>

              <a
                class="primary link-button"
                [routerLink]="['/projects', projectId, 'manga']"
                [queryParams]="{ parentId: item.id }"
              >
                
                {{ tr('Abrir estructura') }}
              </a>
            </section>

            <app-manga-media-gallery
              *ngIf="item.documentType === 'PAGE' || item.documentType === 'PANEL'"
              [projectId]="projectId"
              [documentId]="documentId"
            />

            <div class="bottom-actions">
              <button
                type="button"
                class="secondary"
                (click)="saveNow()"
                [disabled]="saveState() === 'saving' || headerForm.invalid"
              >
                
                {{ tr('Guardar ahora') }}
              </button>

              <button
                type="button"
                class="danger-button"
                (click)="trash()"
              >
                
                {{ tr('Mover a la papelera') }}
              </button>
            </div>
          </ng-container>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
    }

    ion-content {
      flex: 1 1 auto;
      min-height: 0;
    }

    .manga-detail {
      width: min(100%, 1180px);
      margin-inline: auto;
      padding-bottom: 32px;
    }

    .detail-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }

    .back-link {
      color: var(--scr-primary-dark);
      font-weight: var(--scr-weight-bold);
      text-decoration: none;
    }

    .save-state {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 30px;
      padding: 4px 9px;
      border: 1px solid var(--scr-border);
      border-radius: 999px;
      color: var(--scr-muted);
      font-size: .76rem;
      font-variant-numeric: tabular-nums;
    }

    .save-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
    }

    .save-state.is-saving {
      color: var(--scr-primary-dark);
    }

    .save-state.is-saved {
      color: var(--scr-success);
    }

    .save-state.is-error {
      color: var(--scr-danger);
    }

    .loading {
      min-height: 260px;
    }

    .load-error,
    .inline-error {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 14px;
      border: 1px solid color-mix(in srgb, var(--scr-danger) 42%, var(--scr-border));
      border-radius: var(--scr-radius-lg);
      background: color-mix(in srgb, var(--scr-danger) 7%, var(--scr-surface));
    }

    .load-error p {
      margin: 4px 0 0;
      color: var(--scr-muted);
    }

    .inline-error {
      margin-bottom: 14px;
      color: var(--scr-danger);
    }

    .trash-notice {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 18px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-xl);
      background: var(--scr-surface);
    }

    .trash-notice > div {
      display: grid;
      gap: 4px;
    }

    .trash-notice p {
      margin: 0;
      color: var(--scr-muted);
      font-size: .8rem;
    }

    .document-heading {
      margin-bottom: 16px;
    }

    .eyebrow {
      margin: 0 0 6px;
      color: var(--scr-primary-dark);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-bold);
      letter-spacing: .1em;
      text-transform: uppercase;
    }

    .header-form {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 190px;
      gap: 10px;
    }

    .header-form .title-input,
    .header-form textarea {
      grid-column: 1 / -1;
    }

    .title-input {
      border: 0;
      border-bottom: 1px solid var(--scr-border);
      border-radius: 0;
      padding: 4px 0 8px;
      background: transparent;
      color: inherit;
      font-family: var(--scr-font-display, Georgia, serif);
      font-size: clamp(1.8rem, 5vw, 3rem);
      font-weight: var(--scr-weight-bold);
      line-height: 1.08;
    }

    .header-form textarea {
      min-height: 68px;
      resize: vertical;
    }

    .status-field {
      grid-column: 2;
      display: grid;
      gap: 5px;
    }

    .header-form select,
    .field-grid select,
    .panel-fields select {
      width: 100%;
      min-height: 44px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      padding: 9px 11px;
      background: var(--scr-surface);
      color: var(--ion-text-color);
    }

    .editor-card {
      display: grid;
      gap: 16px;
      margin-top: 14px;
      padding: 16px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-xl);
      background: var(--scr-surface);
    }

    .section-title,
    .panel-heading,
    .preview-heading,
    .flow-heading {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }

    .section-title > span,
    .panel-heading > div,
    .preview-heading > div {
      display: grid;
      gap: 3px;
    }

    .section-title small,
    .panel-heading small,
    .preview-heading small,
    .field-section header small,
    .craft-heading small,
    .flow-heading small {
      color: var(--scr-muted);
      font-size: var(--scr-type-eyebrow);
      font-weight: var(--scr-weight-bold);
      letter-spacing: .07em;
      text-transform: uppercase;
    }

    .section-title h2 {
      margin: 0;
    }

    .section-title a {
      color: var(--scr-primary-dark);
      font-weight: var(--scr-weight-bold);
    }

    .page-workspace {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 260px;
      gap: 14px;
      align-items: start;
    }

    .field-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .field-grid label,
    .panel-fields label {
      display: grid;
      gap: 5px;
      min-width: 0;
    }

    .field-grid label > span,
    .panel-fields label > span,
    .status-field > span {
      color: var(--scr-muted);
      font-size: .76rem;
      font-weight: var(--scr-weight-bold);
    }

    .field-grid .wide {
      grid-column: 1 / -1;
    }

    .field-grid input,
    .field-grid textarea,
    .panel-fields input,
    .panel-fields textarea {
      width: 100%;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-soft);
      color: inherit;
    }

    .field-grid input,
    .panel-fields input {
      min-height: 44px;
      padding: 9px 11px;
    }

    .field-grid textarea,
    .panel-fields textarea {
      padding: 10px 11px;
      resize: vertical;
    }

    .craft-inspector {
      position: sticky;
      top: 12px;
      overflow: hidden;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-soft);
    }

    .craft-heading {
      display: grid;
      gap: 3px;
      padding: 12px;
      border-bottom: 1px solid var(--scr-border);
    }

    .craft-heading strong {
      font-family: var(--scr-font-display, serif);
    }

    .craft-stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      margin: 0;
    }

    .craft-stats > div {
      display: grid;
      gap: 2px;
      padding: 10px 12px;
      border-right: 1px solid var(--scr-border);
      border-bottom: 1px solid var(--scr-border);
    }

    .craft-stats > div:nth-child(2n) {
      border-right: 0;
    }

    .craft-stats dt {
      color: var(--scr-muted);
      font-size: .7rem;
    }

    .craft-stats dd {
      margin: 0;
      font-weight: var(--scr-weight-bold);
      text-transform: capitalize;
    }

    .craft-note {
      display: grid;
      gap: 4px;
      padding: 12px;
      color: var(--scr-primary-dark);
    }

    .craft-note.is-clear {
      color: var(--scr-success);
    }

    .craft-note p {
      margin: 0;
      color: var(--scr-muted);
      font-size: .76rem;
      line-height: 1.45;
    }

    .panel-strip {
      display: grid;
      gap: 8px;
    }

    .panel-strip article {
      display: grid;
      grid-template-columns: 1fr auto;
      overflow: hidden;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-soft);
    }

    .panel-strip a {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 10px;
      align-items: center;
      padding: 10px 12px;
      color: var(--ion-text-color);
      text-decoration: none;
    }

    .panel-strip a > span {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: var(--scr-radius-md);
      background: var(--scr-surface);
      font-weight: var(--scr-weight-bold);
    }

    .panel-strip-copy {
      display: grid;
      gap: 2px;
      min-width: 0;
    }

    .panel-strip a small {
      overflow: hidden;
      color: var(--scr-muted);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .panel-strip article > div {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }

    .panel-strip button {
      width: 44px;
      border: 0;
      border-left: 1px solid var(--scr-border);
      background: var(--scr-surface);
      color: var(--scr-primary-dark);
    }

    .empty-panels {
      display: grid;
      gap: 4px;
      padding: 18px;
      border: 1px dashed var(--scr-border);
      border-radius: var(--scr-radius-lg);
      text-align: center;
    }

    .empty-panels p {
      margin: 0;
      color: var(--scr-muted);
      font-size: .8rem;
    }

    .page-flow {
      display: grid;
      gap: 10px;
      margin-top: 2px;
      padding: 14px;
      border: 1px dashed var(--scr-border);
      border-radius: var(--scr-radius-xl);
      background: var(--scr-surface-soft);
    }

    .flow-heading h3 {
      margin: 2px 0 0;
    }

    .flow-heading > span {
      color: var(--scr-muted);
      font-size: .76rem;
    }

    .page-flow > a {
      display: grid;
      grid-template-columns: 38px minmax(0, 1fr);
      gap: 12px;
      min-height: 112px;
      padding: 12px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface);
      color: var(--ion-text-color);
      text-decoration: none;
    }

    .page-flow > a > span {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-md);
      font-weight: var(--scr-weight-bold);
    }

    .page-flow p {
      margin: .38rem 0 0;
      white-space: pre-wrap;
    }

    .panel-workspace {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(280px, 38%);
      gap: 14px;
      align-items: start;
    }

    .panel-fields {
      display: grid;
      gap: 12px;
      min-width: 0;
    }

    .field-section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 11px;
      padding: 13px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-soft);
    }

    .field-section header {
      display: grid;
      gap: 3px;
      margin-bottom: 2px;
    }

    .field-section header strong {
      font-family: var(--scr-font-display, serif);
    }

    .two-fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .character-picker {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 0;
      padding: 12px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-soft);
    }

    .character-picker legend {
      width: 100%;
      margin-bottom: 4px;
      font-weight: var(--scr-weight-bold);
    }

    .character-picker label {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 8px 10px;
      border: 1px solid var(--scr-border);
      border-radius: 999px;
      background: var(--scr-surface);
    }

    .character-picker input {
      width: auto;
      min-height: auto;
    }

    .panel-preview-wrap {
      position: sticky;
      top: 12px;
      display: grid;
      gap: 10px;
      min-width: 0;
    }

    .preview-heading {
      padding-inline: 2px;
    }

    .preview-heading > span {
      color: var(--scr-muted);
      font-size: .76rem;
      font-variant-numeric: tabular-nums;
    }

    .panel-preview {
      display: grid;
      gap: 9px;
      padding: 12px;
      border: 2px solid color-mix(in srgb, var(--ion-text-color) 72%, var(--scr-border));
      background: color-mix(in srgb, var(--scr-surface) 94%, white);
      color: var(--ion-text-color);
    }

    .preview-stage {
      position: relative;
      display: grid;
      place-items: center;
      min-height: 260px;
      padding: 26px;
      border: 1px solid var(--ion-text-color);
      background:
        repeating-linear-gradient(
          -45deg,
          transparent,
          transparent 8px,
          color-mix(in srgb, var(--scr-border) 32%, transparent) 8px,
          color-mix(in srgb, var(--scr-border) 32%, transparent) 9px
        );
      text-align: center;
    }

    .preview-stage small {
      position: absolute;
      top: 8px;
      left: 8px;
      max-width: calc(100% - 16px);
      overflow: hidden;
      padding: 3px 6px;
      background: var(--scr-surface);
      text-overflow: ellipsis;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .preview-stage p {
      white-space: pre-wrap;
    }

    .preview-stage strong {
      font-size: clamp(1.4rem, 5vw, 2.5rem);
      transform: rotate(-5deg);
    }

    .panel-preview blockquote {
      justify-self: end;
      max-width: 82%;
      margin: 0;
      padding: 9px 14px;
      border: 1px solid var(--ion-text-color);
      border-radius: 50%;
      background: var(--scr-surface);
      white-space: pre-wrap;
    }

    .panel-preview .thought {
      justify-self: start;
      margin: 0;
      padding: 8px 12px;
      border: 1px dashed var(--ion-text-color);
      border-radius: var(--scr-radius-xl);
      white-space: pre-wrap;
    }

    .panel-preview .narration {
      margin: 0;
      padding: 8px 12px;
      border: 1px solid var(--ion-text-color);
      background: var(--scr-surface-soft);
      white-space: pre-wrap;
    }

    .density-note {
      display: grid;
      gap: 4px;
      padding: 11px 12px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-surface-soft);
      color: var(--scr-success);
    }

    .density-note.is-warning {
      color: var(--scr-primary-dark);
    }

    .density-note p {
      margin: 0;
      color: var(--scr-muted);
      font-size: .76rem;
      line-height: 1.45;
    }

    .simple-card .link-button {
      display: inline-grid;
      place-items: center;
      width: max-content;
    }

    .bottom-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 16px;
    }

    .quiet-button {
      min-height: 34px;
      padding: 5px 9px;
      border: 1px solid var(--scr-border);
      border-radius: var(--scr-radius-md);
      background: var(--scr-surface-soft);
      color: inherit;
      font-weight: var(--scr-weight-bold);
    }

    @media (max-width: 960px) {
      .page-workspace {
        grid-template-columns: minmax(0, 1fr) 220px;
      }

      .panel-workspace {
        grid-template-columns: minmax(0, 1fr) minmax(250px, 36%);
      }
    }

    @media (max-width: 767px) {
      .manga-detail {
        padding-inline: 12px;
      }

      .page-workspace,
      .panel-workspace {
        grid-template-columns: 1fr;
      }

      .craft-inspector,
      .panel-preview-wrap {
        position: static;
      }

      .craft-inspector {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: stretch;
      }

      .craft-heading,
      .craft-note {
        align-content: center;
      }

      .craft-stats {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }

      .craft-stats > div {
        border-bottom: 0;
      }

      .field-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .panel-preview-wrap {
        grid-row: 1;
      }

      .preview-stage {
        min-height: 220px;
      }
    }

    @media (max-width: 560px) {
      .detail-topbar,
      .section-title,
      .panel-heading,
      .preview-heading,
      .flow-heading {
        align-items: flex-start;
      }

      .header-form,
      .field-grid,
      .two-fields {
        grid-template-columns: 1fr;
      }

      .header-form .title-input,
      .header-form textarea,
      .status-field,
      .field-grid .wide {
        grid-column: auto;
      }

      .craft-inspector {
        display: block;
      }

      .craft-stats {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .craft-stats > div {
        border-bottom: 1px solid var(--scr-border);
      }

      .bottom-actions {
        grid-template-columns: 1fr;
      }

      .panel-strip a small {
        max-width: 210px;
      }

      .load-error,
      .inline-error,
      .trash-notice {
        display: grid;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      * {
        scroll-behavior: auto !important;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MangaDocumentDetailPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  private readonly projects = inject(ProjectRepository);
  readonly editorExperience = signal(resolveEditorExperience({projectType:'MANGA'}));
  projectId: string;
  documentId: string;

  readonly document = signal<NarrativeDocument | null>(null);
  readonly characters = signal<NarrativeEntity[]>([]);
  readonly places = signal<NarrativeEntity[]>([]);
  readonly selectedCharacterIds = signal<string[]>([]);
  readonly panels = signal<NarrativeDocument[]>([]);

  readonly loading = signal(true);
  readonly creatingPanel = signal(false);
  readonly reorderingPanels = signal(false);
  readonly saveState = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  readonly error = signal('');

  readonly headerForm;
  readonly pageForm;
  readonly panelForm;

  readonly shotPresets = MANGA_SHOT_PRESETS;
  readonly anglePresets = MANGA_ANGLE_PRESETS;
  readonly layoutPresets = MANGA_PAGE_LAYOUT_PRESETS;
  readonly pacingPresets = MANGA_PACING_PRESETS;

  private readonly subscriptions = new Subscription();

  private initialized = false;
  private saveTimer?: ReturnType<typeof setTimeout>;
  private saving = false;
  private saveQueued = false;
  private revision = 0;
  private routeRevision = 0;

  readonly pageCraft = computed<CraftPage | null>(() => {
    const current = this.document();

    if (!current || current.documentType !== 'PAGE') {
      return null;
    }

    const page = readMangaPageMetadata(current.metadata);

    return {
      id: current.id,
      title: current.title,
      pageNumber: page.pageNumber ?? 1,
      panels: this.panels().map(panel =>
        readMangaPanelMetadata(panel.metadata),
      ),
    };
  });

  readonly pageCraftStats = computed(() => {
    const craft = this.pageCraft();
    return craft ? pageStats(craft) : null;
  });

  readonly pageIssues = computed(() => {
    const craft = this.pageCraft();
    return craft ? reviewPage(craft) : [];
  });

  readonly pageIssueSummary = computed(() =>
    summarizeCraft(this.pageIssues()),
  );

  readonly panelWordTotal = computed(() => {
    const panel = this.panelForm.getRawValue();

    return [
      panel.dialogue,
      panel.thought,
      panel.narration,
    ]
      .join(' ')
      .trim()
      .split(/\s+/u)
      .filter(Boolean)
      .length;
  });

  constructor(
    private readonly route: ActivatedRoute,
    fb: FormBuilder,
    private readonly documents: DocumentRepository,
    private readonly entities: EntityRepository,
    private readonly router: Router,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.documentId = route.snapshot.paramMap.get('documentId') ?? '';

    this.headerForm = fb.nonNullable.group({
      title: ['', [Validators.required, Validators.maxLength(160)]],
      summary: [''],
      status: ['IDEA' as DocumentStatus],
    });

    this.pageForm = fb.nonNullable.group({
      pageNumber: [1],
      layout: [''],
      pacing: [''],
      productionNotes: [''],
    });

    this.panelForm = fb.nonNullable.group({
      ...EMPTY_MANGA_PANEL,
      characterIds: [[] as string[]],
      placeId: [''],
    });

    this.subscriptions.add(
      this.headerForm.valueChanges.subscribe(() => this.changed()),
    );

    this.subscriptions.add(
      this.pageForm.valueChanges.subscribe(() => this.changed()),
    );

    this.subscriptions.add(
      this.panelForm.valueChanges.subscribe(() => this.changed()),
    );
  }

  ngOnInit(): void {
    this.subscriptions.add(
      this.route.paramMap.subscribe(params => {
        const projectId = params.get('projectId') ?? '';
        const documentId = params.get('documentId') ?? '';

        if (!projectId || !documentId) {
          this.error.set(uiText("No se pudo identificar el documento manga."));
          this.loading.set(false);
          return;
        }

        if (
          this.document() &&
          projectId === this.projectId &&
          documentId === this.documentId
        ) {
          return;
        }

        this.activateDocument(projectId, documentId);
        void this.refreshEditorExperience(projectId);
      }),
    );
  }

  ngOnDestroy(): void {
    this.routeRevision++;
    clearTimeout(this.saveTimer);
    this.subscriptions.unsubscribe();

    /*
     * Best effort: saveNow captura documento + formularios antes de su primer
     * await, por lo que destruir la vista después no cambia el snapshot.
     */
    if (
      this.initialized &&
      this.revision > 0 &&
      this.saveState() !== 'saved'
    ) {
      void this.saveNow();
    }
  }

  private async refreshEditorExperience(projectId: string): Promise<void> {
    try {
      const {project} = await this.projects.get(projectId);
      if (projectId === this.projectId) this.editorExperience.set(resolveEditorExperience(project));
    } catch { /* Preserve the last known studio during offline access. */ }
  }

  retryLoad(): void {
    if (!this.projectId || !this.documentId) {
      return;
    }

    void this.loadDocument(this.projectId, this.documentId);
  }

  dismissError(): void {
    this.error.set('');
  }

  private activateDocument(
    projectId: string,
    documentId: string,
  ): void {
    /*
     * Si el usuario entra en otra viñeta desde la misma vista, el documento
     * anterior merece un último intento de guardado antes de reemplazar forms.
     */
    if (
      this.document() &&
      this.initialized &&
      this.revision > 0 &&
      this.saveState() !== 'saved'
    ) {
      clearTimeout(this.saveTimer);
      void this.saveNow();
    }

    this.projectId = projectId;
    this.documentId = documentId;

    void this.loadDocument(projectId, documentId);
  }

  private async loadDocument(
    projectId: string,
    documentId: string,
  ): Promise<void> {
    const routeRevision = ++this.routeRevision;

    clearTimeout(this.saveTimer);

    this.initialized = false;
    this.revision = 0;
    this.saveQueued = false;

    this.loading.set(true);
    this.error.set('');
    this.saveState.set('idle');

    this.document.set(null);
    this.characters.set([]);
    this.places.set([]);
    this.selectedCharacterIds.set([]);
    this.panels.set([]);

    try {
      const document = await this.documents.get(projectId, documentId);

      if (
        !this.routeIsCurrent(routeRevision, projectId, documentId)
      ) {
        return;
      }

      if (!isMangaDocumentType(document.documentType)) {
        throw new Error('Este documento no pertenece al estudio manga.');
      }

      this.document.set(document);

      this.headerForm.setValue(
        {
          title: document.title,
          summary: document.summary ?? '',
          status: document.status,
        },
        { emitEvent: false },
      );

      if (document.documentType === 'PAGE') {
        const page = readMangaPageMetadata(document.metadata);

        this.pageForm.setValue(
          {
            pageNumber: page.pageNumber ?? 1,
            layout: page.layout,
            pacing: page.pacing,
            productionNotes: page.productionNotes,
          },
          { emitEvent: false },
        );

        const panels = await this.listPanels(
          projectId,
          documentId,
          routeRevision,
        );

        if (
          !this.routeIsCurrent(routeRevision, projectId, documentId)
        ) {
          return;
        }

        this.panels.set(panels);
      } else if (document.documentType === 'PANEL') {
        const [panel, allEntities] = await Promise.all([
          Promise.resolve(readMangaPanelMetadata(document.metadata)),
          this.listEntities(projectId, routeRevision, documentId),
        ]);

        if (
          !this.routeIsCurrent(routeRevision, projectId, documentId)
        ) {
          return;
        }

        this.characters.set(
          allEntities.filter(item => item.typeKey === 'CHARACTER'),
        );

        this.places.set(
          allEntities.filter(item => item.typeKey === 'PLACE'),
        );

        this.selectedCharacterIds.set(panel.characterIds);

        this.panelForm.setValue(
          {
            ...panel,
            characterIds: panel.characterIds,
            placeId: panel.placeId ?? '',
          },
          { emitEvent: false },
        );
      }

      this.initialized = true;
    } catch (error) {
      if (
        this.routeIsCurrent(routeRevision, projectId, documentId)
      ) {
        this.document.set(null);
        this.panels.set([]);
        this.characters.set([]);
        this.places.set([]);
        this.selectedCharacterIds.set([]);
        this.error.set(humanError(error));
      }
    } finally {
      if (
        this.routeIsCurrent(routeRevision, projectId, documentId)
      ) {
        this.loading.set(false);
      }
    }
  }

  changed(): void {
    if (!this.initialized) {
      return;
    }

    this.revision++;
    this.saveState.set('idle');

    clearTimeout(this.saveTimer);

    this.saveTimer = setTimeout(
      () => void this.saveNow(),
      1200,
    );
  }

  hasCharacter(id: string): boolean {
    return this.selectedCharacterIds().includes(id);
  }

  toggleCharacter(
    id: string,
    event: Event,
  ): void {
    const checked = (event.target as HTMLInputElement).checked;

    this.selectedCharacterIds.update(ids =>
      checked
        ? [...new Set([...ids, id])]
        : ids.filter(value => value !== id),
    );

    this.panelForm.controls.characterIds.setValue(
      this.selectedCharacterIds(),
    );
  }

  async saveNow(): Promise<void> {
    const current = this.document();

    if (!current || this.headerForm.invalid) {
      return;
    }

    if (this.saving) {
      this.saveQueued = true;
      return;
    }

    /*
     * Capturamos TODO antes del primer await.
     *
     * Si la ruta cambia durante el request, la operación sigue guardando el
     * documento que realmente originó el autosave, no los forms del siguiente.
     */
    const capturedRevision = this.revision;
    const header = this.headerForm.getRawValue();

    let metadata = current.metadata;

    if (current.documentType === 'PAGE') {
      const page = this.pageForm.getRawValue();

      metadata = mergeMangaMetadata(
        metadata,
        {
          ...page,
          pageNumber:
            Number(page.pageNumber) > 0
              ? Math.floor(Number(page.pageNumber))
              : null,
        },
      );
    } else if (current.documentType === 'PANEL') {
      const panel = this.panelForm.getRawValue();

      metadata = mergeMangaMetadata(
        metadata,
        {
          ...panel,
          characterIds: [...this.selectedCharacterIds()],
          placeId: panel.placeId || null,
        },
      );
    }

    const payload = {
      projectId: current.projectId,
      documentId: current.id,
      expectedVersion: current.version,
      title: header.title,
      summary: header.summary,
      contentJson: current.contentJson,
      plainText: current.plainText,
      status: header.status,
      writingStatus: current.writingStatus,
      metadata,
    };

    this.saving = true;
    this.saveState.set('saving');
    this.error.set('');

    try {
      const saved = await this.documents.save(payload);

      /*
       * Solo actualizamos UI si seguimos mirando el mismo documento.
       * El guardado anterior puede terminar después de navegar a otra viñeta.
       */
      if (this.document()?.id === current.id) {
        this.document.set(saved);

        this.saveState.set(
          capturedRevision === this.revision
            ? 'saved'
            : 'idle',
        );
      }
    } catch (error) {
      if (this.document()?.id === current.id) {
        this.error.set(this.conflictMessage(error));
        this.saveState.set('error');
      }
    } finally {
      this.saving = false;

      if (this.document()?.id !== current.id) {
        /*
         * La navegación ya cambió de documento. Si el nuevo documento recibió
         * cambios mientras la operación anterior seguía viva, conservamos la
         * cola y la vaciamos ahora que el bloqueo global de guardado se libera.
         */
        const shouldFlush = this.saveQueued;
        this.saveQueued = false;

        if (shouldFlush && this.initialized) {
          void this.saveNow();
        }

        return;
      }

      if (
        this.saveQueued ||
        capturedRevision !== this.revision
      ) {
        this.saveQueued = false;
        void this.saveNow();
      }
    }
  }

  async createPanel(): Promise<void> {
    const page = this.document();

    if (
      !page ||
      page.documentType !== 'PAGE' ||
      this.creatingPanel()
    ) {
      return;
    }

    this.creatingPanel.set(true);
    this.error.set('');

    try {
      /*
       * Guarda cambios de composición antes de abandonar la página.
       */
      if (
        this.revision > 0 &&
        this.saveState() !== 'saved'
      ) {
        await this.saveNow();
      }

      const panel = await this.documents.create({
        projectId: this.projectId,
        parentId: page.id,
        documentType: 'PANEL',
        title: `Viñeta ${this.panels().length + 1}`,
        metadata: defaultMangaMetadata(
          'PANEL',
          this.panels().length,
        ),
      });

      await this.router.navigate([
        '/projects',
        this.projectId,
        'manga',
        panel.id,
      ]);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.creatingPanel.set(false);
    }
  }

  async movePanel(
    index: number,
    direction: -1 | 1,
  ): Promise<void> {
    const target = index + direction;

    if (
      target < 0 ||
      target >= this.panels().length ||
      this.reorderingPanels()
    ) {
      return;
    }

    const previous = this.panels();
    const next = [...previous];

    [next[index], next[target]] = [
      next[target],
      next[index],
    ];

    this.panels.set(next);
    this.reorderingPanels.set(true);
    this.error.set('');

    try {
      await this.documents.reorder(
        this.projectId,
        this.documentId,
        'PANEL',
        next.map(item => item.id),
      );
    } catch (error) {
      this.panels.set(previous);
      this.error.set(humanError(error));
    } finally {
      this.reorderingPanels.set(false);
    }
  }

  async trash(): Promise<void> {
    const current = this.document();

    if (
      !current ||
      !confirm(uiText("¿Mover “{p0}” a la papelera?", {p0: (current.title)}))
    ) {
      return;
    }

    this.error.set('');

    try {
      await this.documents.moveToTrash(
        this.projectId,
        current.id,
        current.version,
      );

      await this.router.navigate(
        ['/projects', this.projectId, 'manga'],
        {
          queryParams: current.parentId
            ? { parentId: current.parentId }
            : {},
        },
      );
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  async restore(): Promise<void> {
    this.error.set('');

    try {
      const current=this.document();if(!current)return;
      await this.documents.restore(
        this.projectId,
        this.documentId,
        current.version,
      );

      /*
       * Recargamos forms y status desde repository. Hacer solo document.set()
       * deja headerForm.status con el estado TRASHED anterior.
       */
      await this.loadDocument(
        this.projectId,
        this.documentId,
      );
    } catch (error) {
      this.error.set(humanError(error));
    }
  }

  typeLabel(document: NarrativeDocument): string {
    return isMangaDocumentType(document.documentType)
      ? MANGA_TYPE_LABELS[document.documentType].singular
      : document.documentType;
  }

  childrenLabel(document: NarrativeDocument): string {
    return ({
      ARC: 'Volúmenes',
      VOLUME: 'Capítulos',
      CHAPTER: 'Páginas',
    } as Record<string, string>)[document.documentType] ?? 'Elementos';
  }

  panelPreview(panel: NarrativeDocument): string {
    return (
      panelPreviewLines(
        readMangaPanelMetadata(panel.metadata),
      )[0] ?? 'Sin descripción visual'
    );
  }

  panelLines(panel: NarrativeDocument): string[] {
    return panelPreviewLines(
      readMangaPanelMetadata(panel.metadata),
    );
  }

  saveLabel(): string {
    switch (this.saveState()) {
      case 'saving':
        return 'Guardando…';
      case 'saved':
        return uiText("Guardado");
      case 'error':
        return uiText("Sin guardar");
      default:
        return this.revision > 0
          ? 'Cambios pendientes'
          : 'Sin cambios';
    }
  }

  trackDocument(
    _index: number,
    document: NarrativeDocument,
  ): string {
    return document.id;
  }

  private async listPanels(
    projectId: string,
    documentId: string,
    routeRevision: number,
  ): Promise<NarrativeDocument[]> {
    const items: NarrativeDocument[] = [];
    let page = 0;
    let hasMore = true;

    while (hasMore && page < 200) {
      if (
        !this.routeIsCurrent(
          routeRevision,
          projectId,
          documentId,
        )
      ) {
        return items;
      }

      const result = await this.documents.list({
        projectId,
        parentId: documentId,
        documentType: 'PANEL',
        page,
        pageSize: 50,
      });

      if (
        !this.routeIsCurrent(
          routeRevision,
          projectId,
          documentId,
        )
      ) {
        return items;
      }

      items.push(...result.items);
      hasMore = result.hasMore;
      page++;
    }

    return items;
  }

  private async listEntities(
    projectId: string,
    routeRevision: number,
    documentId: string,
  ): Promise<NarrativeEntity[]> {
    const items: NarrativeEntity[] = [];
    let page = 0;
    let hasMore = true;

    while (hasMore && page < 200) {
      if (
        !this.routeIsCurrent(
          routeRevision,
          projectId,
          documentId,
        )
      ) {
        return items;
      }

      const result = await this.entities.list({
        projectId,
        status: 'ACTIVE',
        page,
        pageSize: 50,
      });

      if (
        !this.routeIsCurrent(
          routeRevision,
          projectId,
          documentId,
        )
      ) {
        return items;
      }

      items.push(...result.items);
      hasMore = result.hasMore;
      page++;
    }

    return items;
  }

  private routeIsCurrent(
    revision: number,
    projectId: string,
    documentId: string,
  ): boolean {
    return (
      revision === this.routeRevision &&
      projectId === this.projectId &&
      documentId === this.documentId
    );
  }

  private conflictMessage(error: unknown): string {
    const message =
      error instanceof Error
        ? error.message
        : String(error);

    return message
      .toLowerCase()
      .includes('version conflict')
      ? 'Este elemento cambió en otra sesión. Tus cambios siguen aquí; recarga antes de guardar de nuevo.'
      : humanError(error);
  }
}
