import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { ProjectRepository, humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { FieldDefinitionRepository } from '../../data/repositories/field-definition.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ProjectWorkspaceStateService } from '../../shared/layout/project-workspace-state.service';
import { ModuleCardSize, ModuleViewMode, ProjectModule } from '../../shared/models';
import {
  buildCustomFieldKey,
  fieldTypeNeedsOptions,
  moveFieldDefinition,
  normalizeCustomFieldOptions,
} from '../entities/field-definition.models';
import { EntityTypeDefinition, FieldDefinition, FieldType } from '../entities/entity.models';
import { ProjectModuleService } from './project-module.service';
import { MODULE_CATEGORIES, ModuleCategory, moduleCategory } from './module-template.catalog';

interface FieldTypeOption { value: FieldType; label: string; }

const FIELD_TYPES: readonly FieldTypeOption[] = [
  { value: 'SHORT_TEXT', get label(){return uiText("Texto corto");} },
  { value: 'LONG_TEXT', get label(){return uiText("Texto largo");} },
  { value: 'RICH_TEXT', get label(){return uiText("Texto enriquecido");} },
  { value: 'NUMBER', get label(){return uiText("Número");} },
  { value: 'DATE', get label(){return uiText("Fecha");} },
  { value: 'FICTIONAL_DATE', get label(){return uiText("Fecha ficticia");} },
  { value: 'BOOLEAN', get label(){return uiText("Sí / no");} },
  { value: 'SINGLE_SELECT', get label(){return uiText("Selección");} },
  { value: 'MULTI_SELECT', get label(){return uiText("Selección múltiple");} },
  { value: 'TAGS', get label(){return uiText("Etiquetas");} },
  { value: 'IMAGE', get label(){return uiText("Imagen");} },
  { value: 'ENTITY_REFERENCE', get label(){return uiText("Referencia a entidad");} },
  { value: 'ENTITY_REFERENCE_LIST', get label(){return uiText("Múltiples referencias");} },
  { value: 'URL', get label(){return uiText("Enlace");} },
  { value: 'COLOR', get label(){return uiText("Color");} },
  { value: 'RATING', get label(){return uiText("Valoración");} },
  { value: 'RANGE', get label(){return uiText("Rango");} },
  { value: 'CHECKLIST', get label(){return uiText("Lista de verificación");} },
];

const ICON_OPTIONS = [
  'Blocks', 'BookOpenText', 'Clapperboard', 'UsersRound', 'MapPinned', 'Lightbulb', 'GitBranch',
  'Clock3', 'Gem', 'Zap', 'Landmark', 'Palette', 'Dna', 'Church', 'PawPrint', 'Images',
  'PanelsTopLeft', 'NotebookPen', 'Shapes', 'Sparkles',
] as const;

@Component({
  standalone: true,
  imports: [AdvancedSectionComponent, CommonModule, ReactiveFormsModule, RouterLink, IonContent, IonSpinner, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page module-edit">
        <header class="topbar">
          <a class="back-link" [routerLink]="['/projects', projectId, 'modules']" (click)="releaseFocus()">
            <app-icon name="chevron-left" [size]="19" />  {{ tr('Gestionar módulos') }}
          </a>
          <a class="open-link" [routerLink]="['/projects', projectId, 'modules', moduleId, 'entities']" *ngIf="module()?.entityTypeId">
            
            {{ tr('Abrir módulo') }}
          </a>
        </header>

        <div class="center" *ngIf="loading()"><ion-spinner [attr.aria-label]="tr('Cargando configuración')" /></div>
        <p class="error" role="alert" *ngIf="error()">{{ tr(error()) }}</p>

        <ng-container *ngIf="module() as currentModule">
          <section class="page-heading">
            <span class="icon-preview" [style.background]="moduleForm.controls.color.value">
              <app-icon [name]="moduleForm.controls.icon.value" [size]="29" />
            </span>
            <div><p class="eyebrow">{{ tr('Personalización') }}</p><h1>{{ tr('Configurar {p0}', {p0: (currentModule.name)}) }}</h1><p>{{ tr('Cambia su identidad visual, la vista y los campos sin alterar el contenido guardado.') }}</p></div>
          </section>

          <form class="settings-card" [formGroup]="moduleForm" (ngSubmit)="saveModule()">
            <div class="section-heading"><div><h2>{{ tr('Identidad del módulo') }}</h2><p>{{ tr('Estos cambios se reflejan en el tablero y en sus fichas.') }}</p></div><span class="save-state">{{ moduleSaveLabel() }}</span></div>
            <div class="settings-grid">
              <label>{{ tr('Nombre') }}<input formControlName="name" maxlength="80"></label>
              <label>{{ tr('Categoría') }}<select formControlName="category"><option *ngFor="let option of categories" [value]="option">{{ option }}</option></select></label>
              <scr-advanced-section [label]="tr('Icono del módulo')"><label>{{ tr('Icono') }}<select formControlName="icon"><option *ngFor="let icon of iconOptions" [value]="icon">{{ iconLabel(icon) }}</option></select></label></scr-advanced-section>
              <label class="full">{{ tr('Descripción') }}<textarea formControlName="description" rows="3" maxlength="300"></textarea></label>
              <label>{{ tr('Color') }}<input class="color-input" type="color" formControlName="color"></label>
              <label>{{ tr('Vista') }}<select formControlName="viewMode"><option value="GRID">{{ tr('Cuadrícula') }}</option><option value="LIST">{{ tr('Lista') }}</option></select></label>
              <scr-advanced-section [label]="tr('Tamaño de las tarjetas')"><label>{{ tr('Tamaño de tarjetas') }}<select formControlName="cardSize"><option value="SMALL">{{ tr('Pequeño') }}</option><option value="MEDIUM">{{ tr('Mediano') }}</option><option value="LARGE">{{ tr('Grande') }}</option></select></label></scr-advanced-section>
            </div>
            <button class="primary save-module" [disabled]="moduleForm.invalid || moduleSaving()"><app-icon name="save" [size]="18" /> {{ moduleSaving() ? tr('Guardando…') : tr('Guardar módulo') }}</button>
          </form>

          <scr-advanced-section [label]="tr('Personalizar campos')"><section class="fields-card" *ngIf="currentModule.entityTypeId; else noDynamicEngine">
            <div class="section-heading">
              <div><h2>{{ tr('Campos dinámicos') }}</h2><p>{{ tr('Crea, edita y ordena la estructura de cada ficha.') }}</p></div>
              <button type="button" class="primary compact" [disabled]="fieldActionsBusy()" (click)="toggleCreator()"><app-icon [name]="creatorOpen() ? 'x' : 'plus'" [size]="18" /> {{ creatorOpen() ? tr('Cerrar') : tr('Añadir campo') }}</button>
            </div>

            <form class="field-editor" *ngIf="creatorOpen()" [formGroup]="createFieldForm" (ngSubmit)="createField()">
              <h3>{{ tr('Nuevo campo') }}</h3>
              <div class="editor-grid">
                <label>{{ tr('Nombre') }}<input formControlName="label" maxlength="80" [placeholder]="tr('Ejemplo: Motivación')"></label>
                <label>{{ tr('Tipo') }}<select formControlName="fieldType"><option *ngFor="let type of fieldTypes" [value]="type.value">{{ type.label }}</option></select></label>
                <label class="full">{{ tr('Descripción') }}<input formControlName="description" maxlength="240" [placeholder]="tr('Qué conviene guardar aquí')"></label>
                <label class="full">{{ tr('Texto de ayuda') }}<input formControlName="placeholder" maxlength="160" [placeholder]="tr('Ejemplo o pista breve')"></label>
                <label class="full" *ngIf="needsOptions(createFieldForm.controls.fieldType.value)">{{ tr('Opciones separadas por comas') }}<textarea formControlName="options" rows="3" [placeholder]="tr('Primera, Segunda, Tercera')"></textarea></label>
                <label class="full" *ngIf="isReference(createFieldForm.controls.fieldType.value)">{{ tr('Tipo de entidad referenciada') }}<select formControlName="targetType"><option value="">{{ tr('Cualquier tipo') }}</option><option *ngFor="let type of entityTypes()" [value]="type.typeKey">{{ type.displayName }}</option></select></label>
                <label class="check full"><input type="checkbox" formControlName="isRequired"><span>{{ tr('Campo obligatorio') }}</span></label>
              </div>
              <p class="field-error" *ngIf="fieldError()">{{ tr(fieldError()) }}</p>
              <div class="editor-actions"><button type="button" class="secondary" (click)="closeCreator()">{{ tr('Cancelar') }}</button><button class="primary" [disabled]="createFieldForm.invalid || fieldActionsBusy()">{{ fieldSaving() ? tr('Creando…') : tr('Crear campo') }}</button></div>
            </form>

            <div class="fields-loading" *ngIf="loadingFields()"><ion-spinner [attr.aria-label]="tr('Cargando campos')" /></div>
            <div class="empty-fields" *ngIf="!loadingFields() && !fields().length && !creatorOpen()">
              <app-icon name="blocks" [size]="27" /><div><strong>{{ tr('Aún no hay campos.') }}</strong><p>{{ tr('Añade el primero para definir la ficha de este módulo.') }}</p></div>
            </div>

            <ol class="field-list" *ngIf="!loadingFields() && fields().length">
              <li *ngFor="let field of fields(); let index = index; trackBy: trackField" [class.hidden-field]="!field.isVisible">
                <ng-container *ngIf="editingFieldId() !== field.id; else editFieldTemplate">
                  <span class="field-type-icon"><app-icon [name]="fieldIcon(field.fieldType)" [size]="19" /></span>
                  <span class="field-copy"><strong>{{ field.label }}</strong><small>{{ fieldTypeLabel(field.fieldType) }} · {{ field.isRequired ? tr('Obligatorio') : tr('Opcional') }} · {{ field.isVisible ? tr('Visible') : tr('Oculto') }}</small></span>
                  <div class="field-actions">
                    <button type="button" (click)="moveField(index, -1)" [disabled]="index === 0 || fieldActionsBusy()" [attr.aria-label]="tr('Subir {p0}', {p0: (field.label)})"><app-icon name="chevron-left" class="up-icon" [size]="18" /></button>
                    <button type="button" (click)="moveField(index, 1)" [disabled]="index === fields().length - 1 || fieldActionsBusy()" [attr.aria-label]="tr('Bajar {p0}', {p0: (field.label)})"><app-icon name="chevron-left" class="down-icon" [size]="18" /></button>
                    <button type="button" (click)="toggleVisibility(field)" [disabled]="fieldActionsBusy()"><app-icon [name]="field.isVisible ? 'eye-off' : 'check'" [size]="17" /> {{ field.isVisible ? tr('Ocultar') : tr('Mostrar') }}</button>
                    <button type="button" (click)="openFieldEditor(field)" [disabled]="fieldActionsBusy()"><app-icon name="pen-line" [size]="17" />  {{ tr('Editar') }}</button>
                    <button type="button" class="delete-field" *ngIf="!field.isSystem" (click)="removeField(field)" [disabled]="fieldActionsBusy()"><app-icon name="trash-2" [size]="17" />  {{ tr('Eliminar') }}</button>
                    <span class="system-badge" *ngIf="field.isSystem">{{ tr('Sistema') }}</span>
                  </div>
                </ng-container>

                <ng-template #editFieldTemplate>
                  <form class="inline-editor" [formGroup]="editFieldForm" (ngSubmit)="saveField(field)">
                    <div class="editor-grid">
                      <label>{{ tr('Nombre') }}<input formControlName="label" maxlength="80"></label>
                      <label>{{ tr('Tipo') }}<select formControlName="fieldType"><option *ngFor="let type of fieldTypes" [value]="type.value">{{ type.label }}</option></select></label>
                      <label class="full">{{ tr('Descripción') }}<input formControlName="description" maxlength="240"></label>
                      <label class="full">{{ tr('Texto de ayuda') }}<input formControlName="placeholder" maxlength="160"></label>
                      <label class="full" *ngIf="needsOptions(editFieldForm.controls.fieldType.value)">{{ tr('Opciones separadas por comas') }}<textarea formControlName="options" rows="3"></textarea></label>
                      <label class="full" *ngIf="isReference(editFieldForm.controls.fieldType.value)">{{ tr('Tipo de entidad referenciada') }}<select formControlName="targetType"><option value="">{{ tr('Cualquier tipo') }}</option><option *ngFor="let type of entityTypes()" [value]="type.typeKey">{{ type.displayName }}</option></select></label>
                      <label class="check"><input type="checkbox" formControlName="isRequired"><span>{{ tr('Obligatorio') }}</span></label>
                      <label class="check"><input type="checkbox" formControlName="isVisible"><span>{{ tr('Visible') }}</span></label>
                    </div>
                    <p class="field-error" *ngIf="fieldError()">{{ tr(fieldError()) }}</p>
                    <div class="editor-actions"><button type="button" class="secondary" (click)="closeFieldEditor()">{{ tr('Cancelar') }}</button><button class="primary" [disabled]="editFieldForm.invalid || fieldActionsBusy()">{{ fieldSaving() ? tr('Guardando…') : tr('Guardar campo') }}</button></div>
                  </form>
                </ng-template>
              </li>
            </ol>
          </section></scr-advanced-section>

          <ng-template #noDynamicEngine>
            <section class="no-engine"><app-icon name="circle-dashed" [size]="28" /><div><h2>{{ tr('Este módulo usa un motor especializado') }}</h2><p>{{ tr('Su contenido no se basa en campos dinámicos. Puedes personalizar nombre, icono, color y presentación desde esta pantalla.') }}</p></div></section>
          </ng-template>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    :host{display:block}.module-edit{max-width:980px;margin-inline:auto}.topbar{display:flex;justify-content:space-between;align-items:center;gap:12px}.back-link,.open-link{display:inline-flex;align-items:center;gap:6px;min-height:44px;color:var(--scr-primary-dark);font-weight:750}.page-heading{display:flex;align-items:center;gap:16px;margin:14px 0 22px}.page-heading h1,.page-heading p{margin:.15rem 0}.page-heading p:last-child{color:var(--scr-muted);line-height: var(--scr-leading-normal)}.icon-preview{display:grid;place-items:center;flex:0 0 auto;width:62px;height:62px;border-radius: var(--scr-radius-xl);color:#fff}.settings-card,.fields-card,.no-engine{display:grid;gap:18px;margin-bottom:18px;padding:20px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background:var(--scr-surface)}.section-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}.section-heading h2,.section-heading p{margin:0}.section-heading p{margin-top:4px;color:var(--scr-muted);font-size:.88rem}.save-state{color:var(--scr-muted);font-size:.8rem}.settings-grid,.editor-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.settings-grid label,.editor-grid label{display:grid;gap:7px;font-size:.88rem;font-weight:750}.settings-grid .full,.editor-grid .full{grid-column:1/-1}.color-input{padding:6px;min-height:50px}.save-module,.compact{display:inline-flex;align-items:center;justify-content:center;gap:7px;width:auto}.save-module{justify-self:end}.field-editor,.inline-editor{display:grid;gap:15px;padding:16px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface-soft)}.field-editor h3{margin:0}.check{grid-template-columns:23px 1fr!important;align-items:center}.check input{width:20px;min-height:20px;margin:0}.editor-actions{display:flex;justify-content:flex-end;gap:9px}.editor-actions button{width:auto}.field-error{margin:0;color:var(--scr-danger,#b4233c)}.fields-loading{display:grid;place-items:center;min-height:120px}.empty-fields,.no-engine{display:flex;align-items:center;gap:13px}.empty-fields{padding:18px;border:1px dashed var(--scr-border);border-radius: var(--scr-radius-lg)}.empty-fields p,.no-engine p{margin:4px 0 0;color:var(--scr-muted)}.no-engine h2{margin:0}.field-list{display:grid;gap:10px;margin:0;padding:0;list-style:none}.field-list>li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;padding:12px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface)}.field-list>li.hidden-field{opacity:.7}.field-type-icon{display:grid;place-items:center;width:39px;height:39px;border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--scr-primary-dark)}.field-copy{display:grid;gap:3px;min-width:0}.field-copy small{color:var(--scr-muted);font-size:.75rem}.field-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:6px}.field-actions button{display:inline-flex;align-items:center;gap:5px;min-height:38px;width:auto;padding:7px 9px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--scr-primary-dark);font-size:.75rem;font-weight: var(--scr-weight-bold)}.field-actions button:first-child,.field-actions button:nth-child(2){width:38px;padding:7px;justify-content:center}.field-actions .delete-field{color:var(--scr-danger,#b4233c)}.up-icon{transform:rotate(90deg)}.down-icon{transform:rotate(-90deg)}.system-badge{padding:6px 8px;border-radius:999px;background:var(--scr-surface-soft);color:var(--scr-muted);font-size:.7rem;font-weight: var(--scr-weight-bold)}.inline-editor{grid-column:1/-1}.no-engine>app-icon{color:var(--scr-primary-dark)}@media(max-width:760px){.field-list>li{grid-template-columns:auto minmax(0,1fr)}.field-actions{grid-column:1/-1;justify-content:stretch}.field-actions button{flex:1;justify-content:center}.field-actions button:first-child,.field-actions button:nth-child(2){flex:0 0 42px}.system-badge{display:grid;place-items:center;flex:1}.section-heading{display:grid}.section-heading .compact{width:100%}}@media(max-width:560px){.settings-grid,.editor-grid{grid-template-columns:1fr}.settings-grid .full,.editor-grid .full{grid-column:auto}.settings-card,.fields-card{padding:16px}.editor-actions{display:grid;grid-template-columns:1fr 1fr}.editor-actions button{width:100%}.save-module{width:100%}.page-heading{align-items:flex-start}.open-link{font-size:.82rem}.field-actions button{min-width:calc(50% - 4px)}.field-actions button:first-child,.field-actions button:nth-child(2){min-width:42px}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleEditPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly moduleId: string;
  readonly module = signal<ProjectModule | null>(null);
  readonly entityTypes = signal<EntityTypeDefinition[]>([]);
  readonly fields = signal<FieldDefinition[]>([]);
  readonly loading = signal(true);
  readonly loadingFields = signal(false);
  readonly moduleSaving = signal(false);
  readonly moduleSaved = signal(false);
  readonly creatorOpen = signal(false);
  readonly fieldSaving = signal(false);
  readonly reordering = signal(false);
  readonly busyFieldId = signal('');
  readonly editingFieldId = signal('');
  readonly fieldError = signal('');
  readonly error = signal('');
  readonly fieldTypes = FIELD_TYPES;
  readonly iconOptions = ICON_OPTIONS;
  readonly categories = MODULE_CATEGORIES;
  readonly moduleForm;
  readonly createFieldForm;
  readonly editFieldForm;

  constructor(
    route: ActivatedRoute,
    formBuilder: FormBuilder,
    private readonly projects: ProjectRepository,
    private readonly entities: EntityRepository,
    private readonly fieldDefinitions: FieldDefinitionRepository,
    private readonly moduleService: ProjectModuleService,
    private readonly workspaceState: ProjectWorkspaceStateService,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.moduleId = route.snapshot.paramMap.get('moduleId') ?? '';
    this.moduleForm = formBuilder.nonNullable.group({
      name: ['', [Validators.required, Validators.maxLength(80)]],
      category: ['Personalizado' as ModuleCategory, Validators.required],
      description: ['', Validators.maxLength(300)],
      icon: ['Blocks', Validators.required],
      color: ['#6E6384', [Validators.required, Validators.pattern(/^#[0-9a-fA-F]{6}$/u)]],
      viewMode: ['GRID' as ModuleViewMode, Validators.required],
      cardSize: ['MEDIUM' as ModuleCardSize, Validators.required],
    });
    this.createFieldForm = this.buildFieldForm(formBuilder);
    this.editFieldForm = this.buildFieldForm(formBuilder);
  }

  async ngOnInit(): Promise<void> {
    try {
      const workspace = await this.projects.get(this.projectId);
      const modules = await this.moduleService.ensureRuntimeModules(this.projectId, workspace.modules);
      const module = modules.find(candidate => candidate.id === this.moduleId);
      if (!module) throw new Error('El módulo solicitado no existe en este proyecto.');
      const types = await this.entities.listTypes(this.projectId);
      this.module.set(module);
      this.entityTypes.set(types);
      this.moduleForm.setValue({
        name: module.name,
        category: MODULE_CATEGORIES.includes(module.config['category'] as ModuleCategory) ? module.config['category'] as ModuleCategory : moduleCategory(module.templateKey ?? module.key),
        description: module.description ?? '',
        icon: module.icon,
        color: module.color,
        viewMode: module.viewMode,
        cardSize: module.cardSize,
      });
      if (module.entityTypeId) await this.loadFields(module.entityTypeId);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }

  async saveModule(): Promise<void> {
    this.moduleForm.markAllAsTouched();
    if (this.moduleForm.invalid || this.moduleSaving()) return;
    this.moduleSaving.set(true);
    this.moduleSaved.set(false);
    this.error.set('');
    try {
      const value = this.moduleForm.getRawValue();
      this.module.set(await this.projects.updateModule(this.projectId, this.moduleId, {
        name: value.name,
        config: {...this.module()?.config,category:value.category},
        description: value.description,
        icon: value.icon,
        color: value.color,
        viewMode: value.viewMode,
        cardSize: value.cardSize,
      }));
      this.workspaceState.notifyModulesChanged();
      this.moduleSaved.set(true);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.moduleSaving.set(false);
    }
  }

  moduleSaveLabel(): string {
    if (this.moduleSaving()) return 'Guardando…';
    if (this.moduleSaved()) return uiText("Cambios guardados");
    return '';
  }

  toggleCreator(): void {
    if (this.fieldActionsBusy()) return;
    this.creatorOpen() ? this.closeCreator() : this.creatorOpen.set(true);
  }
  closeCreator(): void { this.createFieldForm.reset(this.emptyFieldValue()); this.fieldError.set(''); this.creatorOpen.set(false); }

  async createField(): Promise<void> {
    this.createFieldForm.markAllAsTouched();
    const module = this.module();
    if (!module?.entityTypeId || this.createFieldForm.invalid || this.fieldActionsBusy()) return;
    const value = this.createFieldForm.getRawValue();
    const options = normalizeCustomFieldOptions(value.options);
    if (fieldTypeNeedsOptions(value.fieldType) && !options.length) {
      this.fieldError.set(uiText("Añade al menos una opción para este tipo de campo."));
      return;
    }
    this.fieldSaving.set(true);
    this.fieldError.set('');
    try {
      const existing = this.fields();
      const created = await this.fieldDefinitions.create({
        entityTypeId: module.entityTypeId,
        sectionKey: 'CUSTOM',
        fieldKey: buildCustomFieldKey(value.label, existing.map(field => field.fieldKey)),
        label: value.label,
        description: value.description,
        fieldType: value.fieldType,
        placeholder: value.placeholder,
        isRequired: value.isRequired,
        isSystem: false,
        isVisible: true,
        position: existing.reduce((maximum, field) => Math.max(maximum, field.position), -1) + 1,
        options,
        validation: this.referenceValidation(value.fieldType, value.targetType),
      });
      this.fields.update(items => [...items, created].sort((left, right) => left.position - right.position));
      this.closeCreator();
    } catch (error) {
      this.fieldError.set(humanError(error));
    } finally {
      this.fieldSaving.set(false);
    }
  }

  openFieldEditor(field: FieldDefinition): void {
    if (this.fieldActionsBusy()) return;
    this.editingFieldId.set(field.id);
    this.fieldError.set('');
    this.editFieldForm.setValue({
      label: field.label,
      fieldType: field.fieldType,
      description: field.description ?? '',
      placeholder: field.placeholder ?? '',
      options: field.options.map(value => String(value)).join(', '),
      targetType: typeof field.validation['targetType'] === 'string' ? field.validation['targetType'] : '',
      isRequired: field.isRequired,
      isVisible: field.isVisible,
    });
  }

  closeFieldEditor(): void { this.editingFieldId.set(''); this.editFieldForm.reset(this.emptyFieldValue()); this.fieldError.set(''); }

  async saveField(field: FieldDefinition): Promise<void> {
    this.editFieldForm.markAllAsTouched();
    const module = this.module();
    if (!module?.entityTypeId || this.editFieldForm.invalid || this.fieldActionsBusy()) return;
    const value = this.editFieldForm.getRawValue();
    const options = normalizeCustomFieldOptions(value.options);
    if (fieldTypeNeedsOptions(value.fieldType) && !options.length) {
      this.fieldError.set(uiText("Añade al menos una opción para este tipo de campo."));
      return;
    }
    this.fieldSaving.set(true);
    this.fieldError.set('');
    try {
      const updated = await this.fieldDefinitions.update(module.entityTypeId, field.id, {
        label: value.label,
        description: value.description,
        fieldType: value.fieldType,
        placeholder: value.placeholder,
        isRequired: value.isRequired,
        isVisible: value.isVisible,
        options,
        validation: this.referenceValidation(value.fieldType, value.targetType),
      });
      this.fields.update(items => items.map(candidate => candidate.id === updated.id ? updated : candidate));
      this.closeFieldEditor();
    } catch (error) {
      this.fieldError.set(humanError(error));
    } finally {
      this.fieldSaving.set(false);
    }
  }

  async toggleVisibility(field: FieldDefinition): Promise<void> {
    const module = this.module();
    if (!module?.entityTypeId || this.fieldActionsBusy()) return;
    this.busyFieldId.set(field.id);
    this.fieldError.set('');
    try {
      const updated = await this.fieldDefinitions.update(module.entityTypeId, field.id, { isVisible: !field.isVisible });
      this.fields.update(items => items.map(candidate => candidate.id === updated.id ? updated : candidate));
    } catch (error) {
      this.fieldError.set(humanError(error));
    } finally {
      this.busyFieldId.set('');
    }
  }

  async moveField(index: number, direction: -1 | 1): Promise<void> {
    const module = this.module();
    if (!module?.entityTypeId || this.fieldActionsBusy()) return;
    const previous = this.fields();
    const reordered = moveFieldDefinition(previous, index, index + direction);
    this.fields.set(reordered);
    this.reordering.set(true);
    this.fieldError.set('');
    try {
      this.fields.set(await this.fieldDefinitions.reorder(module.entityTypeId, reordered));
    } catch (error) {
      this.fields.set(previous);
      this.fieldError.set(humanError(error));
    } finally {
      this.reordering.set(false);
    }
  }

  async removeField(field: FieldDefinition): Promise<void> {
    const module = this.module();
    if (!module?.entityTypeId || field.isSystem || this.fieldActionsBusy()) return;
    if (!confirm(uiText("¿Eliminar el campo “{p0}”? Su definición y sus valores desaparecerán de todas las fichas del módulo{p1}.", {p0: (field.label), p1: (field.fieldType === 'IMAGE' ? ', incluidas las imágenes asociadas' : '')}))) return;
    this.busyFieldId.set(field.id);
    this.fieldError.set('');
    try {
      await this.fieldDefinitions.remove(module.entityTypeId, field.id);
      this.fields.update(items => items.filter(candidate => candidate.id !== field.id));
    } catch (error) {
      this.fieldError.set(humanError(error));
    } finally {
      this.busyFieldId.set('');
    }
  }

  needsOptions(type: FieldType): boolean { return fieldTypeNeedsOptions(type); }
  fieldActionsBusy(): boolean {
    return this.fieldSaving() || this.reordering() || Boolean(this.busyFieldId());
  }
  isReference(type: FieldType): boolean { return type === 'ENTITY_REFERENCE' || type === 'ENTITY_REFERENCE_LIST'; }
  fieldTypeLabel(type: FieldType): string { return this.fieldTypes.find(option => option.value === type)?.label ?? type; }
  trackField(_index: number, field: FieldDefinition): string { return field.id; }
  iconLabel(icon: string): string { return icon.replace(/([a-z0-9])([A-Z])/g, '$1 $2'); }

  fieldIcon(type: FieldType): string {
    if (type === 'IMAGE') return 'image';
    if (type === 'ENTITY_REFERENCE' || type === 'ENTITY_REFERENCE_LIST') return 'link-2';
    if (type === 'DATE' || type === 'FICTIONAL_DATE') return 'clock';
    if (type === 'BOOLEAN' || type === 'CHECKLIST') return 'check';
    if (type === 'TAGS' || type === 'MULTI_SELECT' || type === 'SINGLE_SELECT') return 'tags';
    if (type === 'LONG_TEXT' || type === 'RICH_TEXT') return 'file-pen-line';
    return 'pen-line';
  }

  private async loadFields(entityTypeId: string): Promise<void> {
    this.loadingFields.set(true);
    try {
      this.fields.set((await this.fieldDefinitions.list({ entityTypeId, includeHidden: true })).sort((left, right) => left.position - right.position));
    } finally {
      this.loadingFields.set(false);
    }
  }

  private buildFieldForm(formBuilder: FormBuilder) {
    return formBuilder.nonNullable.group({
      label: ['', [Validators.required, Validators.maxLength(80)]],
      fieldType: ['SHORT_TEXT' as FieldType, Validators.required],
      description: ['', Validators.maxLength(240)],
      placeholder: ['', Validators.maxLength(160)],
      options: [''],
      targetType: [''],
      isRequired: [false],
      isVisible: [true],
    });
  }

  private emptyFieldValue() {
    return { label: '', fieldType: 'SHORT_TEXT' as FieldType, description: '', placeholder: '', options: '', targetType: '', isRequired: false, isVisible: true };
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  private referenceValidation(type: FieldType, targetType: string): Record<string, unknown> {
    return this.isReference(type) && targetType ? { targetType } : {};
  }
}
