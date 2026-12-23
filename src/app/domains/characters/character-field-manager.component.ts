import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonSpinner } from '@ionic/angular/standalone';
import { humanError } from '../../core/services';
import { FieldDefinitionRepository } from '../../data/repositories/field-definition.repository';
import {
  buildCustomFieldKey,
  coerceCustomFieldValue,
  CUSTOM_FIELD_SECTION,
  CUSTOM_FIELD_TYPES,
  fieldDefinitionOptions,
  fieldTypeNeedsOptions,
  moveFieldDefinition,
  normalizeCustomFieldOptions,
} from '../entities/field-definition.models';
import { FieldDefinition, FieldType } from '../entities/entity.models';

export type CharacterFieldSaveState = 'idle' | 'saving' | 'saved' | 'error';

@Component({
  selector: 'app-character-field-manager',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, IonSpinner],
  template: `
    <section class="cf-manager" aria-labelledby="custom-fields-title">
      <header class="cf-header">
        <div>
          <p class="cf-eyebrow">{{ tr('Perfil flexible') }}</p>
          <h2 id="custom-fields-title">{{ tr('Campos personalizados') }}</h2>
          <p>{{ tr('Añade solo la información que tu personaje necesita.') }}</p>
        </div>
        <button type="button" class="cf-primary cf-compact" (click)="toggleCreator()">
          {{creatorOpen() ? tr('Cerrar') : tr('Añadir campo')}}
        </button>
      </header>

      <form *ngIf="creatorOpen()" class="cf-creator" [formGroup]="createForm" (ngSubmit)="createField()">
        <h3>{{ tr('Nuevo campo') }}</h3>
        <label>
          
          {{ tr('Nombre') }}
          <input formControlName="label" maxlength="80" [placeholder]="tr('Ejemplo: Lenguaje del amor')">
        </label>
        <label>
          
          {{ tr('Tipo de respuesta') }}
          <select formControlName="fieldType">
            <option *ngFor="let type of fieldTypes" [value]="type.value">{{type.label}}</option>
          </select>
        </label>
        <label>
          
          {{ tr('Ayuda opcional') }}
          <input formControlName="description" maxlength="240" [placeholder]="tr('Explica qué conviene anotar aquí')">
        </label>
        <label>
          
          {{ tr('Texto de ejemplo opcional') }}
          <input formControlName="placeholder" maxlength="160" [placeholder]="tr('Ejemplo o pista breve')">
        </label>
        <label *ngIf="optionsNeeded()">
          
          {{ tr('Opciones separadas por comas') }}
          <textarea formControlName="options" rows="3" [placeholder]="tr('Primera, Segunda, Tercera')"></textarea>
        </label>
        <label class="cf-check">
          <input type="checkbox" formControlName="isRequired">
          <span>{{ tr('Este campo es obligatorio') }}</span>
        </label>
        <p class="cf-error" role="alert" *ngIf="creatorError()">{{tr(creatorError())}}</p>
        <div class="cf-actions">
          <button type="button" class="cf-secondary" (click)="closeCreator()">{{ tr('Cancelar') }}</button>
          <button class="cf-primary" [disabled]="createForm.invalid || creating()">
            {{creating() ? tr('Creando…') : tr('Crear campo')}}
          </button>
        </div>
      </form>

      <div class="cf-loading" *ngIf="loading()"><ion-spinner [attr.aria-label]="tr('Cargando campos personalizados')" /></div>
      <div class="cf-error-block" *ngIf="!loading() && definitionError()" role="alert">
        <p>{{tr(definitionError())}}</p>
        <button type="button" class="cf-secondary" (click)="loadDefinitions()">{{ tr('Reintentar') }}</button>
      </div>

      <ng-container *ngIf="!loading() && !definitionError()">
        <div class="cf-empty" *ngIf="definitions().length === 0">
          <strong>{{ tr('Aún no hay campos personalizados.') }}</strong>
          <span>{{ tr('Puedes añadir uno ahora y cambiarlo de lugar cuando quieras.') }}</span>
        </div>

        <ol class="cf-definition-list" *ngIf="definitions().length" [attr.aria-label]="tr('Orden y visibilidad de campos')">
          <li *ngFor="let field of definitions(); let index = index; trackBy: trackField" [class.cf-hidden]="!field.isVisible">
            <div class="cf-definition-copy">
              <strong>{{field.label}}</strong>
              <span>{{typeLabel(field.fieldType)}} · {{field.isVisible ? tr('Visible') : tr('Oculto')}}</span>
            </div>
            <div class="cf-definition-actions">
              <button type="button" (click)="moveField(index, -1)" [disabled]="index === 0 || reordering()" [attr.aria-label]="tr('Subir {p0}', {p0: (field.label)})">↑</button>
              <button type="button" (click)="moveField(index, 1)" [disabled]="index === definitions().length - 1 || reordering()" [attr.aria-label]="tr('Bajar {p0}', {p0: (field.label)})">↓</button>
              <button type="button" class="cf-visibility" (click)="toggleVisibility(field)" [disabled]="busyFieldId() === field.id" [attr.aria-label]="(field.isVisible ? tr('Ocultar') : tr('Mostrar')) + field.label">
                {{busyFieldId() === field.id ? tr('Guardando…') : field.isVisible ? tr('Ocultar') : tr('Mostrar')}}
              </button>
            </div>
          </li>
        </ol>

        <form class="cf-values" *ngIf="visibleDefinitions().length" (submit)="$event.preventDefault(); requestValuesSave()">
          <div class="cf-field" *ngFor="let field of visibleDefinitions(); trackBy: trackField">
            <label [attr.for]="controlId(field)">{{field.label}}<span *ngIf="field.isRequired"> *</span></label>
            <small *ngIf="field.description">{{field.description}}</small>

            <ng-container [ngSwitch]="field.fieldType">
              <textarea *ngSwitchCase="'LONG_TEXT'" [id]="controlId(field)" rows="4" [value]="displayValue(field)" [placeholder]="field.placeholder || ''" (input)="setScalarValue(field, $event)"></textarea>
              <textarea *ngSwitchCase="'RICH_TEXT'" [id]="controlId(field)" rows="5" [value]="displayValue(field)" [placeholder]="field.placeholder || ''" (input)="setScalarValue(field, $event)"></textarea>

              <input *ngSwitchCase="'BOOLEAN'" class="cf-boolean" [id]="controlId(field)" type="checkbox" [checked]="valueFor(field) === true" (change)="setBooleanValue(field, $event)">

              <select *ngSwitchCase="'SINGLE_SELECT'" [id]="controlId(field)" [value]="displayValue(field)" (change)="setScalarValue(field, $event)">
                <option value="">{{ tr('Selecciona una opción') }}</option>
                <option *ngFor="let option of optionList(field)" [value]="option">{{option}}</option>
              </select>

              <select *ngSwitchCase="'MULTI_SELECT'" [id]="controlId(field)" multiple (change)="setMultiSelectValue(field, $event)">
                <option *ngFor="let option of optionList(field)" [value]="option" [selected]="isSelected(field, option)">{{option}}</option>
              </select>

              <fieldset *ngSwitchCase="'CHECKLIST'" class="cf-checklist" [attr.aria-labelledby]="controlId(field) + '-legend'">
                <legend [id]="controlId(field) + '-legend'" class="cf-sr-only">{{field.label}}</legend>
                <label class="cf-check" *ngFor="let option of optionList(field)">
                  <input type="checkbox" [checked]="isSelected(field, option)" (change)="toggleChecklistValue(field, option, $event)">
                  <span>{{option}}</span>
                </label>
              </fieldset>

              <input *ngSwitchCase="'NUMBER'" [id]="controlId(field)" type="number" [value]="displayValue(field)" [placeholder]="field.placeholder || ''" (input)="setScalarValue(field, $event)">
              <input *ngSwitchCase="'RATING'" [id]="controlId(field)" type="number" min="0" max="5" step="1" [value]="displayValue(field)" (input)="setScalarValue(field, $event)">
              <input *ngSwitchCase="'RANGE'" [id]="controlId(field)" type="range" [min]="numericBoundary(field, 'min', 0)" [max]="numericBoundary(field, 'max', 100)" [value]="displayValue(field) || numericBoundary(field, 'min', 0)" (input)="setScalarValue(field, $event)">
              <input *ngSwitchCase="'DATE'" [id]="controlId(field)" type="date" [value]="displayValue(field)" (input)="setScalarValue(field, $event)">
              <input *ngSwitchCase="'COLOR'" [id]="controlId(field)" type="color" [value]="displayValue(field) || '#b85c34'" (input)="setScalarValue(field, $event)">
              <input *ngSwitchCase="'URL'" [id]="controlId(field)" type="url" inputmode="url" [value]="displayValue(field)" [placeholder]="field.placeholder || tr('https://')" (input)="setScalarValue(field, $event)">
              <input *ngSwitchCase="'TAGS'" [id]="controlId(field)" type="text" [value]="displayValue(field)" [placeholder]="field.placeholder || tr('Separa con comas')" (change)="setScalarValue(field, $event)">

              <p *ngSwitchCase="'IMAGE'" class="cf-note">{{ tr('Este valor se gestiona desde la galería multimedia.') }}</p>
              <p *ngSwitchCase="'ENTITY_REFERENCE'" class="cf-note">{{ tr('Este valor se gestiona desde Relaciones.') }}</p>
              <p *ngSwitchCase="'ENTITY_REFERENCE_LIST'" class="cf-note">{{ tr('Este valor se gestiona desde Relaciones.') }}</p>

              <input *ngSwitchDefault [id]="controlId(field)" type="text" [value]="displayValue(field)" [placeholder]="field.placeholder || ''" (input)="setScalarValue(field, $event)">
            </ng-container>
          </div>

          <p class="cf-error" role="alert" *ngIf="valuesError()">{{tr(valuesError())}}</p>
          <div class="cf-save-row">
            <span class="cf-save-state" [class.cf-save-error]="saveState === 'error'" aria-live="polite">{{saveStateLabel()}}</span>
            <button class="cf-primary" [disabled]="saveState === 'saving' || !dirty()">
              {{saveState === 'saving' ? tr('Guardando…') : saveState === 'error' ? tr('Reintentar guardado') : tr('Guardar campos')}}
            </button>
          </div>
        </form>
      </ng-container>
    </section>
  `,
  styles: [`
    :host { display: block; }
    .cf-manager { display: grid; gap: 18px; padding: 18px; border: 1px solid var(--scr-border, #ded8e7); border-radius: var(--scr-radius-xl); background: var(--scr-surface, #fff); color: var(--ion-text-color, #25212f); }
    .cf-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
    .cf-header h2, .cf-creator h3 { margin: 2px 0 6px; }
    .cf-header p { margin: 0; color: var(--scr-muted, #706a79); line-height: var(--scr-leading-normal); }
    .cf-eyebrow { color: var(--scr-primary-dark, #4e32d4) !important; font-size: var(--scr-type-eyebrow); font-weight: var(--scr-weight-bold); letter-spacing: .1em; text-transform: uppercase; }
    .cf-creator, .cf-values { display: grid; gap: 16px; padding: 16px; border-radius: var(--scr-radius-lg); background: var(--scr-surface-soft, #f0ecf7); }
    label, .cf-field { display: grid; gap: 7px; font-size: .9rem; font-weight: var(--scr-weight-bold); }
    input, select, textarea { width: 100%; min-height: 48px; padding: 12px 13px; border: 1px solid var(--scr-border, #ded8e7); border-radius: var(--scr-radius-md); background: var(--scr-surface, #fff); color: var(--ion-text-color, #25212f); font: inherit; }
    textarea { resize: vertical; }
    select[multiple] { min-height: 112px; }
    input:focus, select:focus, textarea:focus { outline: 3px solid color-mix(in srgb, var(--scr-primary, #6d4aff) 20%, transparent); border-color: var(--scr-primary, #6d4aff); }
    .cf-check { grid-template-columns: 24px 1fr; align-items: center; font-weight: var(--scr-weight-semibold); }
    .cf-check input, .cf-boolean { width: 22px; min-height: 22px; margin: 0; }
    .cf-actions, .cf-save-row { display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: 10px; }
    button { min-height: 44px; padding: 10px 14px; border-radius: var(--scr-radius-md); font: inherit; font-weight: var(--scr-weight-bold); cursor: pointer; }
    button:disabled { cursor: default; opacity: .45; }
    .cf-primary { border: 0; background: var(--scr-primary, #6d4aff); color: #fff; }
    .cf-secondary { border: 1px solid var(--scr-border, #ded8e7); background: var(--scr-surface, #fff); color: var(--scr-primary-dark, #4e32d4); }
    .cf-compact { width: auto; white-space: nowrap; }
    .cf-loading { min-height: 120px; display: grid; place-items: center; }
    .cf-error, .cf-error-block { margin: 0; color: var(--scr-danger, #b4233c); }
    .cf-error-block, .cf-empty { display: grid; gap: 10px; justify-items: start; padding: 16px; border-radius: var(--scr-radius-lg); background: color-mix(in srgb, var(--scr-danger, #b4233c) 8%, transparent); }
    .cf-empty { color: var(--scr-muted, #706a79); background: var(--scr-surface-soft, #f0ecf7); }
    .cf-definition-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .cf-definition-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 12px; border: 1px solid var(--scr-border, #ded8e7); border-radius: var(--scr-radius-lg); }
    .cf-definition-list li.cf-hidden { opacity: .68; }
    .cf-definition-copy { display: grid; gap: 3px; min-width: 0; }
    .cf-definition-copy span, .cf-field small { color: var(--scr-muted, #706a79); font-size: .78rem; font-weight: var(--scr-weight-regular); }
    .cf-definition-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
    .cf-definition-actions button { min-width: 44px; padding: 7px 10px; border: 1px solid var(--scr-border, #ded8e7); background: var(--scr-surface-soft, #f0ecf7); color: var(--ion-text-color, #25212f); }
    .cf-definition-actions .cf-visibility { min-width: 78px; color: var(--scr-primary-dark, #4e32d4); }
    .cf-field { padding-bottom: 14px; border-bottom: 1px solid var(--scr-border, #ded8e7); }
    .cf-field:last-of-type { padding-bottom: 0; border-bottom: 0; }
    .cf-checklist { display: grid; gap: 10px; margin: 0; padding: 12px; border: 1px solid var(--scr-border, #ded8e7); border-radius: var(--scr-radius-md); }
    .cf-note { margin: 0; padding: 12px; border-radius: var(--scr-radius-md); background: var(--scr-surface, #fff); color: var(--scr-muted, #706a79); font-size: .85rem; font-weight: var(--scr-weight-regular); }
    .cf-save-state { color: var(--scr-muted, #706a79); font-size: .82rem; }
    .cf-save-error { color: var(--scr-danger, #b4233c); }
    .cf-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    @media (max-width: 520px) {
      .cf-manager { padding: 15px; }
      .cf-header { display: grid; }
      .cf-header .cf-compact { width: 100%; }
      .cf-definition-list li { grid-template-columns: 1fr; }
      .cf-definition-actions { justify-content: stretch; }
      .cf-definition-actions .cf-visibility { flex: 1; }
      .cf-actions, .cf-save-row { grid-template-columns: 1fr; }
      .cf-save-row button { order: -1; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CharacterFieldManagerComponent implements OnChanges, OnDestroy {
  readonly tr = uiText;

  @Input({ required: true }) entityTypeId = '';
  @Input() values: Record<string, unknown> = {};
  @Input() saveState: CharacterFieldSaveState = 'idle';
  @Output() readonly saveValues = new EventEmitter<Record<string, unknown>>();

  readonly fieldTypes = CUSTOM_FIELD_TYPES;
  readonly definitions = signal<FieldDefinition[]>([]);
  readonly draftValues = signal<Record<string, unknown>>({});
  readonly loading = signal(true);
  readonly creatorOpen = signal(false);
  readonly creating = signal(false);
  readonly reordering = signal(false);
  readonly busyFieldId = signal<string | null>(null);
  readonly definitionError = signal('');
  readonly creatorError = signal('');
  readonly valuesError = signal('');
  readonly dirty = signal(false);
  readonly createForm;
  private autosaveTimer?: ReturnType<typeof setTimeout>;

  constructor(
    formBuilder: FormBuilder,
    private readonly repository: FieldDefinitionRepository,
  ) {
    this.createForm = formBuilder.nonNullable.group({
      label: ['', [Validators.required, Validators.maxLength(80)]],
      fieldType: ['SHORT_TEXT' as FieldType, Validators.required],
      description: ['', Validators.maxLength(240)],
      placeholder: ['', Validators.maxLength(160)],
      options: [''],
      isRequired: [false],
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['entityTypeId']) {
      this.definitions.set([]);
      if (this.entityTypeId) void this.loadDefinitions();
    }
    if (changes['values'] && (!this.dirty() || changes['values'].firstChange)) {
      this.draftValues.set(this.cloneValues(this.values));
    }
    if (changes['saveState'] && this.saveState === 'saved') {
      this.dirty.set(false);
      this.valuesError.set('');
    }
  }

  ngOnDestroy(): void { clearTimeout(this.autosaveTimer); }

  async loadDefinitions(): Promise<void> {
    if (!this.entityTypeId) return;
    const requestedTypeId = this.entityTypeId;
    this.loading.set(true);
    this.definitionError.set('');
    try {
      const definitions = await this.repository.list({
        entityTypeId: requestedTypeId,
        sectionKey: CUSTOM_FIELD_SECTION,
        includeHidden: true,
      });
      if (this.entityTypeId === requestedTypeId) {
        this.definitions.set(definitions.sort((left, right) => left.position - right.position));
      }
    } catch (error) {
      if (this.entityTypeId === requestedTypeId) this.definitionError.set(humanError(error));
    } finally {
      if (this.entityTypeId === requestedTypeId) this.loading.set(false);
    }
  }

  toggleCreator(): void {
    if (this.creatorOpen()) this.closeCreator();
    else this.creatorOpen.set(true);
  }

  closeCreator(): void {
    this.createForm.reset({
      label: '', fieldType: 'SHORT_TEXT', description: '', placeholder: '', options: '', isRequired: false,
    });
    this.creatorError.set('');
    this.creatorOpen.set(false);
  }

  optionsNeeded(): boolean {
    return fieldTypeNeedsOptions(this.createForm.controls.fieldType.value);
  }

  async createField(): Promise<void> {
    this.createForm.markAllAsTouched();
    if (this.createForm.invalid || this.creating() || !this.entityTypeId) return;
    const formValue = this.createForm.getRawValue();
    const options = normalizeCustomFieldOptions(formValue.options);
    if (fieldTypeNeedsOptions(formValue.fieldType) && !options.length) {
      this.creatorError.set(uiText("Añade al menos una opción para este tipo de campo."));
      return;
    }

    this.creating.set(true);
    this.creatorError.set('');
    try {
      const existing = this.definitions();
      const created = await this.repository.create({
        entityTypeId: this.entityTypeId,
        sectionKey: CUSTOM_FIELD_SECTION,
        fieldKey: buildCustomFieldKey(formValue.label, existing.map(field => field.fieldKey)),
        label: formValue.label,
        description: formValue.description,
        fieldType: formValue.fieldType,
        placeholder: formValue.placeholder,
        isRequired: formValue.isRequired,
        isVisible: true,
        isSystem: false,
        position: existing.reduce((maximum, field) => Math.max(maximum, field.position), -1) + 1,
        options,
      });
      this.definitions.update(fields => [...fields, created].sort((left, right) => left.position - right.position));
      this.closeCreator();
    } catch (error) {
      this.creatorError.set(humanError(error));
    } finally {
      this.creating.set(false);
    }
  }

  async toggleVisibility(field: FieldDefinition): Promise<void> {
    if (this.busyFieldId()) return;
    this.busyFieldId.set(field.id);
    this.definitionError.set('');
    try {
      const updated = await this.repository.update(this.entityTypeId, field.id, { isVisible: !field.isVisible });
      this.definitions.update(fields => fields.map(candidate => candidate.id === updated.id ? updated : candidate));
    } catch (error) {
      this.definitionError.set(humanError(error));
    } finally {
      this.busyFieldId.set(null);
    }
  }

  async moveField(index: number, direction: -1 | 1): Promise<void> {
    if (this.reordering()) return;
    const previous = this.definitions();
    const reordered = moveFieldDefinition(previous, index, index + direction);
    this.definitions.set(reordered);
    this.reordering.set(true);
    this.definitionError.set('');
    try {
      this.definitions.set(await this.repository.reorder(this.entityTypeId, reordered));
    } catch (error) {
      this.definitions.set(previous);
      this.definitionError.set(humanError(error));
    } finally {
      this.reordering.set(false);
    }
  }

  visibleDefinitions(): FieldDefinition[] {
    return this.definitions().filter(field => field.isVisible);
  }

  typeLabel(fieldType: FieldType): string {
    return this.fieldTypes.find(type => type.value === fieldType)?.label ?? fieldType;
  }

  trackField(_index: number, field: FieldDefinition): string {
    return field.id;
  }

  controlId(field: FieldDefinition): string {
    return `custom-field-${field.id}`;
  }

  valueFor(field: FieldDefinition): unknown {
    return this.draftValues()[field.fieldKey];
  }

  displayValue(field: FieldDefinition): string | number {
    const value = this.valueFor(field);
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'number' || typeof value === 'string') return value;
    return '';
  }

  optionList(field: FieldDefinition): string[] {
    return fieldDefinitionOptions(field);
  }

  isSelected(field: FieldDefinition, option: string): boolean {
    const value = this.valueFor(field);
    return Array.isArray(value) && value.some(candidate => String(candidate) === option);
  }

  setScalarValue(field: FieldDefinition, event: Event): void {
    const raw = (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
    this.setValue(field.fieldKey, coerceCustomFieldValue(field.fieldType, raw));
  }

  setBooleanValue(field: FieldDefinition, event: Event): void {
    this.setValue(field.fieldKey, (event.target as HTMLInputElement).checked);
  }

  setMultiSelectValue(field: FieldDefinition, event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.setValue(field.fieldKey, Array.from(select.selectedOptions, option => option.value));
  }

  toggleChecklistValue(field: FieldDefinition, option: string, event: Event): void {
    const selected = new Set(Array.isArray(this.valueFor(field)) ? this.valueFor(field) as unknown[] : []);
    if ((event.target as HTMLInputElement).checked) selected.add(option);
    else selected.delete(option);
    this.setValue(field.fieldKey, Array.from(selected, value => String(value)));
  }

  numericBoundary(field: FieldDefinition, key: 'min' | 'max', fallback: number): number {
    const raw = field.validation[key];
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  }

  requestValuesSave(): void {
    if (this.saveState === 'saving') return;
    const missing = this.visibleDefinitions().find(field => field.isRequired && this.isEmpty(this.valueFor(field)));
    if (missing) {
      this.valuesError.set(uiText("Completa el campo obligatorio “{p0}”.", {p0: (missing.label)}));
      return;
    }
    this.valuesError.set('');
    this.saveValues.emit(this.cloneValues(this.draftValues()));
  }

  saveStateLabel(): string {
    if (this.saveState === 'saving') return uiText("Guardando cambios…");
    if (this.saveState === 'saved') return uiText("Cambios guardados");
    if (this.saveState === 'error') return uiText("No se pudieron guardar los valores");
    return this.dirty() ? 'Cambios sin guardar' : '';
  }

  private setValue(fieldKey: string, value: unknown): void {
    this.draftValues.update(values => ({ ...values, [fieldKey]: value }));
    this.dirty.set(true);
    this.valuesError.set('');
    clearTimeout(this.autosaveTimer);
    this.autosaveTimer = setTimeout(() => {
      if (this.saveState === 'saving') { this.setValue(fieldKey, this.draftValues()[fieldKey]); return; }
      this.requestValuesSave();
    }, 900);
  }

  private isEmpty(value: unknown): boolean {
    return value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
  }

  private cloneValues(values: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]));
  }
}
