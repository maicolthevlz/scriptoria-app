import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { ProjectRepository, humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { FieldDefinitionRepository } from '../../data/repositories/field-definition.repository';
import { MediaRepository } from '../../data/repositories/media.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ProjectModule } from '../../shared/models';
import { coerceCustomFieldValue, fieldDefinitionOptions } from '../entities/field-definition.models';
import { EntityTypeDefinition, FieldDefinition, NarrativeEntity } from '../entities/entity.models';
import { OfflineMediaUploadQueued } from '../offline/offline.models';
import { ProjectModuleService } from './project-module.service';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

@Component({
  standalone: true,
  imports: [LocalizedDatePipe, AdvancedSectionComponent, CommonModule, DatePipe, ReactiveFormsModule, RouterLink, IonContent, IonSpinner, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page entity-detail">
        <header class="topbar">
          <a class="back-link" [routerLink]="['/projects', projectId, 'modules', moduleId, 'entities']" (click)="releaseFocus()">
            <app-icon name="chevron-left" [size]="19" />
            {{ module()?.name || tr('Módulo') }}
          </a>
          <button type="button" class="favorite-button" *ngIf="entity() as current" (click)="toggleFavorite()" [disabled]="favoriteBusy()">
            <app-icon name="star" [size]="18" />
            {{ current.isFavorite ? tr('Favorito') : tr('Marcar favorito') }}
          </button>
        </header>

        <div class="center" *ngIf="loading()">
          <ion-spinner [attr.aria-label]="tr('Cargando ficha')" />
        </div>
        <p class="error" role="alert" *ngIf="error()">{{ tr(error()) }}</p>
        <p class="muted" role="status" *ngIf="status()">{{ tr(status()) }}</p>

        <ng-container *ngIf="!loading() && module() as currentModule">
          <section class="detail-heading" [style.border-color]="currentModule.color">
            <span class="module-icon" [style.background]="currentModule.color"><app-icon [name]="currentModule.icon" [size]="27" /></span>
            <div>
              <p class="eyebrow">
                {{ isNew() ? tr('Nueva ficha') : entityType()?.singularName }}
              </p>
              <h1>
                {{ isNew() ? 'Crear ' + singularName().toLocaleLowerCase('es') : entity()?.name }}
              </h1>
              <small *ngIf="entity() as current">{{ tr('Última edición {p0}', {p0: (current.updatedAt | scrDate: 'medium')}) }}</small>
            </div>
          </section>

          <form class="entity-form" [formGroup]="basicForm" (ngSubmit)="save()">
            <section class="form-section basic-section">
              <div class="section-title">
                <span><app-icon name="file-pen-line" [size]="20" /></span>
                <div>
                  <h2>{{ tr('Información básica') }}</h2>
                  <p>{{ tr('La identidad principal de esta ficha.') }}</p>
                </div>
              </div>
              <div class="field-grid">
                <label>{{ tr('Nombre *') }}<input formControlName="name" maxlength="120" [placeholder]="tr('Nombre del {p0}', {p0: (singularName().toLocaleLowerCase('es'))})" /></label>
                <label>{{ tr('Subtítulo') }}<input formControlName="subtitle" maxlength="160" [placeholder]="tr('Rol, categoría o contexto breve')" /></label>
                <label class="full">{{ tr('Descripción breve') }}<textarea formControlName="summary" maxlength="1000" rows="4" [placeholder]="tr('Resume lo esencial para reconocer esta ficha')"></textarea></label>
              </div>
            </section>

            <section class="form-section" *ngIf="fields().length">
              <div class="section-title">
                <span><app-icon name="sliders-horizontal" [size]="20" /></span>
                <div>
                  <h2>{{ tr('Campos del módulo') }}</h2>
                  <p>{{ tr('Estos campos pertenecen a {p0} y se guardan con la entidad.', {p0: (currentModule.name)}) }}</p>
                </div>
              </div>

              <div class="dynamic-fields">
                <ng-template #moduleField let-field><div class="dynamic-field">
                  <label [attr.for]="controlId(field)"> {{ field.label }}<span *ngIf="field.isRequired"> *</span> </label>
                  <small *ngIf="field.description">{{ field.description }}</small>

                  <ng-container [ngSwitch]="field.fieldType">
                    <textarea *ngSwitchCase="'LONG_TEXT'" [id]="controlId(field)" rows="5" [value]="displayValue(field)" [placeholder]="field.placeholder || ''" (input)="setScalar(field, $event)"></textarea>
                    <textarea *ngSwitchCase="'RICH_TEXT'" [id]="controlId(field)" rows="7" [value]="displayValue(field)" [placeholder]="field.placeholder || ''" (input)="setScalar(field, $event)"></textarea>

                    <label *ngSwitchCase="'BOOLEAN'" class="boolean-control" [attr.for]="controlId(field)">
                      <input [id]="controlId(field)" type="checkbox" [checked]="valueFor(field) === true" (change)="setBoolean(field, $event)" />
                      <span>{{ valueFor(field) === true ? tr('Sí') : tr('No') }}</span>
                    </label>

                    <select *ngSwitchCase="'SINGLE_SELECT'" [id]="controlId(field)" [value]="displayValue(field)" (change)="setScalar(field, $event)">
                      <option value="">{{ tr('Sin seleccionar') }}</option>
                      <option *ngFor="let option of optionsFor(field)" [value]="option">
                        {{ option }}
                      </option>
                    </select>

                    <select *ngSwitchCase="'MULTI_SELECT'" [id]="controlId(field)" multiple (change)="setMultiple(field, $event)">
                      <option *ngFor="let option of optionsFor(field)" [value]="option" [selected]="isSelected(field, option)">
                        {{ option }}
                      </option>
                    </select>

                    <div *ngSwitchCase="'CHECKLIST'" class="checklist" [id]="controlId(field)">
                      <label *ngFor="let option of optionsFor(field)">
                        <input type="checkbox" [checked]="isSelected(field, option)" (change)="toggleChecklist(field, option, $event)" />
                        <span>{{ option }}</span>
                      </label>
                    </div>

                    <input *ngSwitchCase="'NUMBER'" [id]="controlId(field)" type="number" [value]="displayValue(field)" [placeholder]="field.placeholder || ''" (input)="setScalar(field, $event)" />
                    <input *ngSwitchCase="'RATING'" [id]="controlId(field)" type="number" [min]="numericBoundary(field, 'min', 0)" [max]="numericBoundary(field, 'max', 5)" step="1" [value]="displayValue(field)" (input)="setScalar(field, $event)" />
                    <div *ngSwitchCase="'RANGE'" class="range-control">
                      <input [id]="controlId(field)" type="range" [min]="numericBoundary(field, 'min', 0)" [max]="numericBoundary(field, 'max', 100)" [value]="displayValue(field) || numericBoundary(field, 'min', 0)" (input)="setScalar(field, $event)" />
                      <output>{{ displayValue(field) || numericBoundary(field, 'min', 0) }}</output>
                    </div>
                    <input *ngSwitchCase="'DATE'" [id]="controlId(field)" type="date" [value]="displayValue(field)" (input)="setScalar(field, $event)" />
                    <input *ngSwitchCase="'FICTIONAL_DATE'" [id]="controlId(field)" type="text" [value]="displayValue(field)" [placeholder]="field.placeholder || tr('Ejemplo: día 12 de la Era Solar')" (input)="setScalar(field, $event)" />
                    <input *ngSwitchCase="'COLOR'" [id]="controlId(field)" type="color" [value]="displayValue(field) || '#b85c34'" (input)="setScalar(field, $event)" />
                    <input *ngSwitchCase="'URL'" [id]="controlId(field)" type="url" inputmode="url" [value]="displayValue(field)" [placeholder]="field.placeholder || tr('https://')" (input)="setScalar(field, $event)" />
                    <input *ngSwitchCase="'TAGS'" [id]="controlId(field)" type="text" [value]="displayValue(field)" [placeholder]="field.placeholder || tr('Separa las etiquetas con comas')" (change)="setScalar(field, $event)" />

                    <select *ngSwitchCase="'ENTITY_REFERENCE'" [id]="controlId(field)" [value]="displayValue(field)" (change)="setScalar(field, $event)">
                      <option value="">{{ tr('Ninguna referencia') }}</option>
                      <option *ngFor="let option of referencesFor(field)" [value]="option.id">
                        {{ option.name }}
                      </option>
                    </select>

                    <select *ngSwitchCase="'ENTITY_REFERENCE_LIST'" [id]="controlId(field)" multiple (change)="setMultiple(field, $event)">
                      <option *ngFor="let option of referencesFor(field)" [value]="option.id" [selected]="isSelected(field, option.id)">
                        {{ option.name }}
                      </option>
                    </select>

                    <div *ngSwitchCase="'IMAGE'" class="image-field">
                      <img *ngIf="imageUrl(field) as source" [src]="source" [alt]="tr('Imagen de {p0}', {p0: (field.label)})" loading="lazy" />
                      <div class="image-placeholder" *ngIf="!imageUrl(field)"><app-icon name="image" [size]="28" /><span>{{ tr('Sin imagen') }}</span></div>
                      <div class="image-actions">
                        <label class="upload-button" [attr.for]="controlId(field)">
                          <app-icon name="upload" [size]="17" />
                          {{ imageUrl(field) ? tr('Reemplazar') : tr('Elegir imagen') }}
                        </label>
                        <input class="file-input" [id]="controlId(field)" type="file" accept="image/jpeg,image/png,image/webp" (change)="selectImage(field, $event)" />
                        <button type="button" class="remove-image" *ngIf="imageUrl(field)" (click)="removeImage(field)"><app-icon name="image-off" [size]="17" />  {{ tr('Quitar') }}</button>
                      </div>
                    </div>

                    <input *ngSwitchDefault [id]="controlId(field)" type="text" [value]="displayValue(field)" [placeholder]="field.placeholder || ''" (input)="setScalar(field, $event)" />
                  </ng-container>
                </div></ng-template>
                <ng-container *ngFor="let field of essentialFields(); trackBy:trackField"><ng-container [ngTemplateOutlet]="moduleField" [ngTemplateOutletContext]="{$implicit:field}" /></ng-container>
                <scr-advanced-section *ngIf="optionalFields().length" [label]="tr('Más campos del módulo')"><ng-container *ngFor="let field of optionalFields();trackBy:trackField"><ng-container [ngTemplateOutlet]="moduleField" [ngTemplateOutletContext]="{$implicit:field}" /></ng-container></scr-advanced-section>
              </div>
            </section>

            <section class="empty-fields" *ngIf="!fields().length">
              <app-icon name="blocks" [size]="26" />
              <div>
                <strong>{{ tr('Este módulo todavía no tiene campos propios.') }}</strong>
                <p>{{ tr('Puedes añadirlos desde la configuración del módulo.') }}</p>
              </div>
              <a class="secondary inline-link" [routerLink]="['/projects', projectId, 'modules', moduleId, 'edit']">{{ tr('Configurar campos') }}</a>
            </section>

            <p class="validation-error" role="alert" *ngIf="validationError()">
              {{ tr(validationError()) }}
            </p>
            <div class="save-bar">
              <span [class.error-state]="saveState() === 'error'" aria-live="polite">{{ saveStateLabel() }}</span>
              <button class="primary save-button" [disabled]="basicForm.invalid || saveState() === 'saving'">
                <app-icon name="save" [size]="18" />
                {{ saveState() === 'saving' ? tr('Guardando…') : isNew() ? tr('Crear ficha') : tr('Guardar cambios') }}
              </button>
            </div>
          </form>

          <button type="button" class="danger-button trash-button" *ngIf="entity()" (click)="trash()"><app-icon name="trash-2" [size]="18" />  {{ tr('Mover a la papelera') }}</button>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .entity-detail {
        max-width: 940px;
        margin-inline: auto;
      }
      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .back-link,
      .favorite-button {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 44px;
      }
      .back-link {
        color: var(--scr-primary-dark);
      }
      .favorite-button {
        width: auto;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface);
        color: var(--scr-primary-dark);
        padding: 8px 12px;
        font-weight: var(--scr-weight-bold);
      }
      .detail-heading {
        display: flex;
        align-items: center;
        gap: 14px;
        margin: 14px 0 22px;
        padding: 18px;
        border: 1px solid var(--scr-border);
        border-left-width: 5px;
        border-radius: var(--scr-radius-xl);
        background: var(--scr-surface);
      }
      .module-icon {
        display: grid;
        place-items: center;
        flex: 0 0 auto;
        width: 52px;
        height: 52px;
        border-radius: var(--scr-radius-lg);
        color: #fff;
      }
      .detail-heading h1 {
        margin: 0.12rem 0;
      }
      .detail-heading small {
        color: var(--scr-muted);
      }
      .entity-form {
        display: grid;
        gap: 16px;
      }
      .form-section {
        display: grid;
        gap: 18px;
        padding: 20px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-xl);
        background: var(--scr-surface);
      }
      .section-title {
        display: flex;
        align-items: flex-start;
        gap: 11px;
      }
      .section-title > span {
        display: grid;
        place-items: center;
        width: 38px;
        height: 38px;
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface-soft);
        color: var(--scr-primary-dark);
      }
      .section-title h2,
      .section-title p {
        margin: 0;
      }
      .section-title p {
        margin-top: 4px;
        color: var(--scr-muted);
        font-size: 0.88rem;
      }
      .field-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 15px;
      }
      .field-grid label,
      .dynamic-field {
        display: grid;
        gap: 7px;
        font-weight: 750;
      }
      .field-grid .full {
        grid-column: 1/-1;
      }
      .dynamic-fields {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
      }
      .dynamic-field {
        align-content: start;
        padding: 15px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface-soft);
      }
      .dynamic-field > small {
        margin-top: -3px;
        color: var(--scr-muted);
        font-size: 0.77rem;
        font-weight: var(--scr-weight-regular);
        line-height: var(--scr-leading-snug);
      }
      .dynamic-field input,
      .dynamic-field select,
      .dynamic-field textarea {
        margin-top: auto;
      }
      .dynamic-field select[multiple] {
        min-height: 122px;
      }
      .boolean-control {
        display: flex;
        align-items: center;
        gap: 9px;
        min-height: 49px;
        padding: 12px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface);
        font-weight: var(--scr-weight-bold);
      }
      .boolean-control input {
        width: 22px;
        min-height: 22px;
        margin: 0;
      }
      .checklist {
        display: grid;
        gap: 9px;
        padding: 12px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-md);
        background: var(--scr-surface);
      }
      .checklist label {
        display: flex;
        align-items: center;
        gap: 8px;
        font-weight: var(--scr-weight-semibold);
      }
      .checklist input {
        width: 20px;
        min-height: 20px;
        margin: 0;
      }
      .range-control {
        display: grid;
        grid-template-columns: 1fr auto;
        align-items: center;
        gap: 10px;
        min-height: 49px;
      }
      .range-control input {
        padding: 0;
      }
      .range-control output {
        min-width: 42px;
        text-align: right;
      }
      .image-field {
        display: grid;
        gap: 10px;
      }
      .image-field img,
      .image-placeholder {
        width: 100%;
        height: 190px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        object-fit: cover;
        background: var(--scr-surface);
      }
      .image-placeholder {
        display: grid;
        place-items: center;
        align-content: center;
        gap: 7px;
        color: var(--scr-muted);
      }
      .image-actions {
        display: flex;
        gap: 8px;
      }
      .upload-button,
      .remove-image {
        display: inline-flex;
        flex: 1;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 44px;
        padding: 8px;
        border-radius: var(--scr-radius-md);
        font-size: 0.82rem;
        font-weight: var(--scr-weight-bold);
        cursor: pointer;
      }
      .upload-button {
        background: var(--scr-primary);
        color: #fff;
      }
      .remove-image {
        border: 1px solid var(--scr-border);
        background: var(--scr-surface);
        color: var(--scr-danger, #b4233c);
      }
      .file-input {
        position: absolute !important;
        width: 1px !important;
        height: 1px !important;
        min-height: 0 !important;
        padding: 0 !important;
        opacity: 0;
        pointer-events: none;
      }
      .empty-fields {
        display: flex;
        align-items: center;
        gap: 13px;
        padding: 18px;
        border: 1px dashed var(--scr-border);
        border-radius: var(--scr-radius-xl);
        background: var(--scr-surface);
      }
      .empty-fields > app-icon {
        color: var(--scr-primary-dark);
      }
      .empty-fields div {
        flex: 1;
      }
      .empty-fields p {
        margin: 3px 0 0;
        color: var(--scr-muted);
      }
      .inline-link {
        display: inline-grid;
        place-items: center;
        width: auto;
        min-height: 44px;
        padding: 8px 13px;
      }
      .validation-error {
        margin: 0;
        padding: 12px 14px;
        border-radius: var(--scr-radius-md);
        background: color-mix(in srgb, var(--scr-danger, #b4233c) 9%, transparent);
        color: var(--scr-danger, #b4233c);
      }
      .save-bar {
        position: sticky;
        bottom: 12px;
        z-index: 2;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        padding: 12px 14px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        background: color-mix(in srgb, var(--scr-surface) 92%, transparent);
        box-shadow: 0 12px 34px rgba(20, 15, 31, 0.12);
        backdrop-filter: var(--scr-glass-blur);
      }
      .save-bar > span {
        color: var(--scr-muted);
        font-size: 0.82rem;
      }
      .save-bar .error-state {
        color: var(--scr-danger, #b4233c);
      }
      .save-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        width: auto;
      }
      .trash-button {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        margin-top: 20px;
      }
      @media (max-width: 700px) {
        .dynamic-fields,
        .field-grid {
          grid-template-columns: 1fr;
        }
        .field-grid .full {
          grid-column: auto;
        }
        .empty-fields {
          align-items: flex-start;
          flex-wrap: wrap;
        }
        .empty-fields .inline-link {
          width: 100%;
        }
      }
      @media (max-width: 480px) {
        .favorite-button {
          font-size: 0;
        }
        .favorite-button app-icon {
          font-size: initial;
        }
        .form-section {
          padding: 16px;
        }
        .save-bar {
          display: grid;
        }
        .save-button {
          width: 100%;
          order: -1;
        }
        .image-actions {
          display: grid;
        }
        .detail-heading {
          padding: 15px;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleEntityDetailPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  essentialFields(){return this.fields().filter((field,index)=>field.isRequired || index<3);}
  optionalFields(){return this.fields().filter((field,index)=>!field.isRequired && index>=3);}

  readonly projectId: string;
  readonly moduleId: string;
  entityId: string;
  readonly module = signal<ProjectModule | null>(null);
  readonly entityType = signal<EntityTypeDefinition | null>(null);
  readonly entity = signal<NarrativeEntity | null>(null);
  readonly fields = signal<FieldDefinition[]>([]);
  readonly values = signal<Record<string, unknown>>({});
  readonly referenceValues = signal<Record<string, NarrativeEntity[]>>({});
  readonly mediaUrls = signal<Record<string, string>>({});
  readonly previewUrls = signal<Record<string, string>>({});
  readonly loading = signal(true);
  readonly saveState = signal<SaveState>('idle');
  readonly favoriteBusy = signal(false);
  readonly validationError = signal('');
  readonly error = signal('');
  readonly status = signal('');
  private trashBusy = false;
  readonly basicForm;
  private readonly pendingImages = new Map<string, File>();
  private readonly removedImageIds = new Set<string>();
  private readonly dirtyFieldKeys = new Set<string>();

  constructor(
    route: ActivatedRoute,
    formBuilder: FormBuilder,
    private readonly projects: ProjectRepository,
    private readonly entities: EntityRepository,
    private readonly fieldDefinitions: FieldDefinitionRepository,
    private readonly media: MediaRepository,
    private readonly router: Router,
    private readonly moduleService: ProjectModuleService,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.moduleId = route.snapshot.paramMap.get('moduleId') ?? '';
    this.entityId = route.snapshot.paramMap.get('entityId') ?? 'new';
    this.basicForm = formBuilder.nonNullable.group({
      name: ['', [Validators.required, Validators.maxLength(120)]],
      subtitle: ['', Validators.maxLength(160)],
      summary: ['', Validators.maxLength(1000)],
    });
    if (this.entityId === 'new') {
      this.basicForm.patchValue({
        name: route.snapshot.queryParamMap.get('name') ?? '',
        summary: route.snapshot.queryParamMap.get('summary') ?? '',
      });
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      const workspace = await this.projects.get(this.projectId);
      const modules = await this.moduleService.ensureRuntimeModules(this.projectId, workspace.modules);
      const module = modules.find((candidate) => candidate.id === this.moduleId);
      if (!module) throw new Error('El módulo solicitado no existe en este proyecto.');
      if (!module.entityTypeId) throw new Error('Este módulo no usa fichas dinámicas.');
      const types = await this.entities.listTypes(this.projectId);
      const entityType = types.find((candidate) => candidate.id === module.entityTypeId);
      if (!entityType) throw new Error('No se encontró la definición de contenido del módulo.');
      this.module.set(module);
      this.entityType.set(entityType);

      const definitions = await this.fieldDefinitions.list({
        entityTypeId: entityType.id,
      });
      this.fields.set(definitions.sort((left, right) => left.position - right.position));
      if (this.isNew()) this.values.set(this.defaultValues(definitions));

      if (!this.isNew()) {
        const entity = await this.entities.get(this.projectId, this.entityId, {
          typeKey: entityType.typeKey,
        });
        if (entity.entityTypeId !== entityType.id) throw new Error('La ficha no pertenece a este módulo.');
        this.entity.set(entity);
        this.basicForm.setValue({
          name: entity.name,
          subtitle: entity.subtitle ?? '',
          summary: entity.summary ?? '',
        });
        this.values.set(this.cloneData(entity.data));
      }

      await Promise.all([this.loadReferences(definitions, types), this.entityId !== 'new' ? this.reloadMedia() : Promise.resolve()]);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy(): void {
    for (const source of Object.values(this.previewUrls())) URL.revokeObjectURL(source);
  }

  isNew(): boolean {
    return !this.entity() && this.entityId === 'new';
  }
  singularName(): string {
    return this.entityType()?.singularName ?? 'Elemento';
  }
  trackField(_index: number, field: FieldDefinition): string {
    return field.id;
  }
  controlId(field: FieldDefinition): string {
    return `module-field-${field.id}`;
  }
  valueFor(field: FieldDefinition): unknown {
    return this.values()[field.fieldKey];
  }

  displayValue(field: FieldDefinition): string | number {
    const value = this.valueFor(field);
    if (Array.isArray(value)) return value.join(', ');
    return typeof value === 'string' || typeof value === 'number' ? value : '';
  }

  optionsFor(field: FieldDefinition): string[] {
    return fieldDefinitionOptions(field);
  }
  referencesFor(field: FieldDefinition): NarrativeEntity[] {
    return this.referenceValues()[field.id] ?? [];
  }

  isSelected(field: FieldDefinition, option: string): boolean {
    const value = this.valueFor(field);
    return Array.isArray(value) && value.some((candidate) => String(candidate) === option);
  }

  numericBoundary(field: FieldDefinition, key: 'min' | 'max', fallback: number): number {
    const value = Number(field.validation[key]);
    return Number.isFinite(value) ? value : fallback;
  }

  setScalar(field: FieldDefinition, event: Event): void {
    const raw = (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
    this.setValue(field.fieldKey, coerceCustomFieldValue(field.fieldType, raw));
  }

  setBoolean(field: FieldDefinition, event: Event): void {
    this.setValue(field.fieldKey, (event.target as HTMLInputElement).checked);
  }

  setMultiple(field: FieldDefinition, event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.setValue(
      field.fieldKey,
      Array.from(select.selectedOptions, (option) => option.value),
    );
  }

  toggleChecklist(field: FieldDefinition, option: string, event: Event): void {
    const current = new Set(Array.isArray(this.valueFor(field)) ? (this.valueFor(field) as unknown[]) : []);
    if ((event.target as HTMLInputElement).checked) current.add(option);
    else current.delete(option);
    this.setValue(
      field.fieldKey,
      Array.from(current, (value) => String(value)),
    );
  }

  selectImage(field: FieldDefinition, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (!file) return;
    const existingPreview = this.previewUrls()[field.fieldKey];
    if (existingPreview) URL.revokeObjectURL(existingPreview);
    const preview = URL.createObjectURL(file);
    this.pendingImages.set(field.fieldKey, file);
    this.previewUrls.update((urls) => ({ ...urls, [field.fieldKey]: preview }));
    this.validationError.set('');
    this.saveState.set('idle');
  }

  removeImage(field: FieldDefinition): void {
    const currentId = this.valueFor(field);
    if (typeof currentId === 'string' && currentId) this.removedImageIds.add(currentId);
    const preview = this.previewUrls()[field.fieldKey];
    if (preview) URL.revokeObjectURL(preview);
    this.pendingImages.delete(field.fieldKey);
    this.previewUrls.update((urls) => {
      const next = { ...urls };
      delete next[field.fieldKey];
      return next;
    });
    this.setValue(field.fieldKey, null);
  }

  imageUrl(field: FieldDefinition): string {
    const preview = this.previewUrls()[field.fieldKey];
    if (preview) return preview;
    const mediaId = this.valueFor(field);
    return typeof mediaId === 'string' ? (this.mediaUrls()[mediaId] ?? '') : '';
  }

  async save(): Promise<void> {
    this.basicForm.markAllAsTouched();
    this.validationError.set('');
    if (this.basicForm.invalid || this.saveState() === 'saving') return;
    this.normalizeValues();
    const missing = this.fields().find((field) => field.isRequired && this.fieldIsEmpty(field));
    if (missing) {
      this.validationError.set(uiText("Completa el campo obligatorio “{p0}”.", {p0: (missing.label)}));
      return;
    }
    const type = this.entityType();
    if (!type) return;
    this.saveState.set('saving');
    this.error.set('');
    this.status.set('');
    const basic = this.basicForm.getRawValue();
    const nextData = this.cloneData(this.values());
    const uploadedIds: string[] = [];
    let queuedUploads = 0;
    let uploadedReferencesPersisted = false;
    let target = this.entity();
    try {
      if (!target) {
        target = await this.entities.create({
          projectId: this.projectId,
          entityTypeId: type.id,
          typeKey: type.typeKey,
          name: basic.name,
          subtitle: basic.subtitle,
          summary: basic.summary,
          data: nextData,
        });
        this.entityId = target.id;
        this.entity.set(target);
        await this.router.navigate(['/projects', this.projectId, 'modules', this.moduleId, 'entities', target.id], { replaceUrl: true });
      }

      for (const field of this.fields()) {
        const file = this.pendingImages.get(field.fieldKey);
        if (!file) continue;
        const previousId = nextData[field.fieldKey];
        let mediaId: string;
        try {
          const asset = await this.media.upload({
            projectId: this.projectId,
            entityId: target.id,
            file,
            title: `${field.label} · ${basic.name}`,
            category: 'OTHER',
            altText: `${field.label} de ${basic.name}`,
            metadata: {
              dynamicFieldKey: field.fieldKey,
              moduleId: this.moduleId,
            },
          });
          mediaId = asset.id;
          uploadedIds.push(asset.id);
        } catch (error) {
          if (!(error instanceof OfflineMediaUploadQueued)) throw error;
          mediaId = error.uploadId;
          queuedUploads++;
        }
        nextData[field.fieldKey] = mediaId;
        this.dirtyFieldKeys.add(field.fieldKey);
        if (typeof previousId === 'string' && previousId) this.removedImageIds.add(previousId);
      }

      if (this.dirtyFieldKeys.size) {
        const dataPatch = Object.fromEntries([...this.dirtyFieldKeys].map((key) => [key, nextData[key] ?? null]));
        target = await this.entities.patchData(this.projectId, target.id, dataPatch, { typeKey: type.typeKey });
        uploadedReferencesPersisted = true;
      }
      target = await this.entities.update(this.projectId, target.id, {
        name: basic.name,
        subtitle: basic.subtitle,
        summary: basic.summary,
      });
      this.entity.set(target);
      this.values.set(this.cloneData(target.data));
      this.dirtyFieldKeys.clear();
      this.clearPendingPreviews();

      const referencedIds = new Set(Object.values(nextData).filter((value): value is string => typeof value === 'string'));
      const obsoleteIds = Array.from(this.removedImageIds).filter((id) => !referencedIds.has(id));
      const cleanup = await Promise.allSettled(obsoleteIds.map((id) => this.media.delete(this.projectId, id)));
      this.removedImageIds.clear();
      if (queuedUploads === 0) await this.reloadMedia();
      this.saveState.set('saved');
      if (queuedUploads > 0) {
        this.status.set(uiText("{p0} guardada{p1} en este dispositivo y se subirá{p2} al recuperar la conexión.", {p0: (queuedUploads === 1 ? 'Una imagen quedó' : `${queuedUploads} imágenes quedaron`), p1: (queuedUploads === 1 ? '' : 's'), p2: (queuedUploads === 1 ? '' : 'n')}));
      }
      if (cleanup.some((result) => result.status === 'rejected')) this.error.set(uiText("La ficha quedó guardada, pero una imagen antigua no pudo limpiarse. Puedes volver a intentarlo desde la galería."));
    } catch (error) {
      if (!uploadedReferencesPersisted) await Promise.allSettled(uploadedIds.map((id) => this.media.delete(this.projectId, id)));
      this.error.set(humanError(error));
      this.saveState.set('error');
    }
  }

  async toggleFavorite(): Promise<void> {
    const current = this.entity();
    if (!current || this.favoriteBusy()) return;
    this.favoriteBusy.set(true);
    this.error.set('');
    try {
      this.entity.set(
        await this.entities.update(this.projectId, current.id, {
          isFavorite: !current.isFavorite,
        }),
      );
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.favoriteBusy.set(false);
    }
  }

  async trash(): Promise<void> {
    const current = this.entity();
    if (!current || this.trashBusy || !confirm(uiText("¿Mover “{p0}” a la papelera? Podrás restaurarlo desde el módulo.", {p0: (current.name)}))) return;
    this.trashBusy = true;
    this.error.set('');
    try {
      await this.entities.moveToTrash(this.projectId, current.id);
      await this.router.navigate(['/projects', this.projectId, 'modules', this.moduleId, 'entities'], { replaceUrl: true });
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.trashBusy = false;
    }
  }

  saveStateLabel(): string {
    if (this.saveState() === 'saving') return uiText("Guardando ficha e imágenes…");
    if (this.saveState() === 'saved') return uiText("Todos los cambios están guardados");
    if (this.saveState() === 'error') return uiText("No se pudieron guardar todos los cambios");
    return '';
  }

  private setValue(fieldKey: string, value: unknown): void {
    this.values.update((values) => ({ ...values, [fieldKey]: value }));
    this.dirtyFieldKeys.add(fieldKey);
    this.validationError.set('');
    this.saveState.set('idle');
  }

  private fieldIsEmpty(field: FieldDefinition): boolean {
    if (field.fieldType === 'IMAGE' && this.pendingImages.has(field.fieldKey)) return false;
    const value = this.valueFor(field);
    return value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
  }

  private async loadReferences(definitions: readonly FieldDefinition[], types: readonly EntityTypeDefinition[]): Promise<void> {
    const referenceFields = definitions.filter((field) => field.fieldType === 'ENTITY_REFERENCE' || field.fieldType === 'ENTITY_REFERENCE_LIST');
    if (!referenceFields.length) return;
    const results = await Promise.all(
      referenceFields.map(async (field) => {
        const requestedType = typeof field.validation['targetType'] === 'string' ? field.validation['targetType'] : null;
        const candidates = requestedType ? types.filter((type) => type.typeKey === requestedType) : types;
        const pages = await Promise.all(
          candidates.map(async (type) => ({
            type,
            items: await this.allEntitiesForType(type),
          })),
        );
        const options = pages.flatMap(({ type, items }) => items.filter((entity) => entity.entityTypeId === type.id && entity.id !== this.entityId));
        return [field.id, options] as const;
      }),
    );
    this.referenceValues.set(Object.fromEntries(results));
  }

  private async reloadMedia(): Promise<void> {
    if (!this.entityId || this.entityId === 'new') return;
    const assets = await this.media.list({
      projectId: this.projectId,
      entityId: this.entityId,
    });
    this.mediaUrls.set(Object.fromEntries(assets.map((asset) => [asset.id, asset.signedUrl])));
  }

  private clearPendingPreviews(): void {
    for (const source of Object.values(this.previewUrls())) URL.revokeObjectURL(source);
    this.previewUrls.set({});
    this.pendingImages.clear();
  }

  private cloneData(data: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]));
  }

  private defaultValues(definitions: readonly FieldDefinition[]): Record<string, unknown> {
    const entries: [string, unknown][] = [];
    for (const field of definitions) {
      if (field.fieldType === 'BOOLEAN') entries.push([field.fieldKey, false]);
      if (field.fieldType === 'COLOR') entries.push([field.fieldKey, '#b85c34']);
      if (field.fieldType === 'RANGE') entries.push([field.fieldKey, this.numericBoundary(field, 'min', 0)]);
    }
    return Object.fromEntries(entries);
  }

  private normalizeValues(): void {
    for (const field of this.fields()) {
      const current = this.valueFor(field);
      if (current === undefined || current === null || current === '') continue;
      if (field.fieldType === 'ENTITY_REFERENCE' || field.fieldType === 'ENTITY_REFERENCE_LIST') {
        const allowed = new Set(this.referencesFor(field).map((entity) => entity.id));
        if (field.fieldType === 'ENTITY_REFERENCE') {
          if (typeof current !== 'string' || !allowed.has(current)) this.setValue(field.fieldKey, null);
        } else if (Array.isArray(current)) {
          const valid = current.filter((value) => typeof value === 'string' && allowed.has(value));
          if (valid.length !== current.length) this.setValue(field.fieldKey, valid);
        }
        continue;
      }
      if (field.fieldType === 'SINGLE_SELECT' || field.fieldType === 'MULTI_SELECT' || field.fieldType === 'CHECKLIST') {
        const allowed = new Set(this.optionsFor(field));
        if (field.fieldType === 'SINGLE_SELECT') {
          if (typeof current !== 'string' || !allowed.has(current)) this.setValue(field.fieldKey, null);
        } else {
          const values = Array.isArray(current) ? current : [];
          const valid = values.filter((value) => typeof value === 'string' && allowed.has(value));
          if (valid.length !== values.length || !Array.isArray(current)) this.setValue(field.fieldKey, valid);
        }
        continue;
      }
      if (field.fieldType === 'IMAGE') {
        if (!this.pendingImages.has(field.fieldKey) && (typeof current !== 'string' || !this.mediaUrls()[current])) this.setValue(field.fieldKey, null);
        continue;
      }
      const normalized = coerceCustomFieldValue(field.fieldType, current);
      if (JSON.stringify(normalized) !== JSON.stringify(current)) this.setValue(field.fieldKey, normalized);
    }
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  private async allEntitiesForType(type: EntityTypeDefinition): Promise<NarrativeEntity[]> {
    const items: NarrativeEntity[] = [];
    for (let page = 0; page < 100; page++) {
      const result = await this.entities.list({
        projectId: this.projectId,
        typeKey: type.typeKey,
        status: 'ACTIVE',
        page,
        pageSize: 50,
      });
      items.push(...result.items);
      if (!result.hasMore) return items;
    }
    return items;
  }
}
