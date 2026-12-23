import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { ProjectRepository, humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { Project } from '../../shared/models';
import { EntityTypeDefinition, FieldType } from '../entities/entity.models';
import { ModuleCardSize, ModuleViewMode, MODULE_CATEGORIES, ModuleCategory } from './module-template.catalog';
import { ProjectModuleService } from './project-module.service';

interface CustomFieldEditor {
  id: string;
  label: string;
  fieldType: FieldType;
  description: string;
  placeholder: string;
  required: boolean;
  optionsText: string;
  targetType: string;
}

const FIELD_TYPES: readonly { value: FieldType; label: string; icon: string }[] = [
  { value: 'SHORT_TEXT', get label(){return uiText("Texto corto");}, icon: 'pen-line' },
  { value: 'LONG_TEXT', get label(){return uiText("Texto largo");}, icon: 'file-pen-line' },
  { value: 'NUMBER', get label(){return uiText("Número");}, icon: 'hash' },
  { value: 'DATE', get label(){return uiText("Fecha");}, icon: 'calendar' },
  { value: 'BOOLEAN', get label(){return uiText("Sí / no");}, icon: 'check-square' },
  { value: 'SINGLE_SELECT', get label(){return uiText("Selección");}, icon: 'circle-dot' },
  { value: 'MULTI_SELECT', get label(){return uiText("Selección múltiple");}, icon: 'list-checks' },
  { value: 'TAGS', get label(){return uiText("Etiquetas");}, icon: 'tags' },
  { value: 'IMAGE', get label(){return uiText("Imagen");}, icon: 'image' },
  { value: 'ENTITY_REFERENCE', get label(){return uiText("Referencia a entidad");}, icon: 'link-2' },
  { value: 'ENTITY_REFERENCE_LIST', get label(){return uiText("Varias referencias");}, icon: 'network' },
];

@Component({
  standalone: true,
  imports: [AdvancedSectionComponent, CommonModule, FormsModule, RouterLink, IonContent, IonSpinner, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="custom-module-page">
        <header>
          <a [routerLink]="['/projects', projectId, 'modules', 'library']"><app-icon name="chevron-left" [size]="19" />  {{ tr('Biblioteca') }}</a>
          <span *ngIf="creating()">{{ tr('Creando estructura…') }}</span>
        </header>

        <section *ngIf="loading()" class="center"><ion-spinner [attr.aria-label]="tr('Cargando constructor')" /></section>
        <section *ngIf="loadError()" class="empty"><h1>{{ tr('No pudimos abrir el constructor') }}</h1><p>{{ tr(loadError()) }}</p><button class="secondary compact" type="button" (click)="load()">{{ tr('Reintentar') }}</button></section>

        <ng-container *ngIf="project() as item">
          <section class="page-heading">
            <span><app-icon name="blocks" [size]="31" /></span>
            <div><p class="eyebrow">{{ tr('Módulo propio') }}</p><h1>{{ tr('Diseña un espacio para {p0}', {p0: (item.title)}) }}</h1><p class="muted">{{ tr('Crea una estructura a tu medida. Después podrás editar sus campos, apariencia y vista.') }}</p></div>
          </section>
          <p class="error" *ngIf="error()">{{ tr(error()) }}</p>

          <section class="builder-card identity-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('01 · Identidad') }}</p><h2>{{ tr('Qué representa este módulo') }}</h2></div><span class="live-preview" [style.--module-color]="color"><app-icon [name]="icon" [size]="25" /><strong>{{ name.trim() || tr('Nuevo módulo') }}</strong></span></div>
            <div class="form-grid">
              <label>{{ tr('Nombre plural') }}<input [(ngModel)]="name" maxlength="80" [placeholder]="tr('Ej. Artefactos mágicos')"><small>{{ name.length }} / 80</small></label>
              <label>{{ tr('Nombre singular') }}<input [(ngModel)]="singularName" maxlength="60" [placeholder]="tr('Ej. Artefacto')"><small>{{ tr('Se usa al crear un elemento.') }}</small></label>
              <label>{{ tr('Categoría') }}<select [(ngModel)]="category"><option *ngFor="let option of categories" [value]="option">{{ option }}</option></select></label>
              <p class="muted">{{ tr('Sección manual sin adaptador narrativo: no añade canon ni conocimiento al compiler o a La Musa automáticamente.') }}</p>
              <label class="wide">{{ tr('Descripción') }}<textarea [(ngModel)]="description" maxlength="300" rows="3" [placeholder]="tr('Explica qué guardarás aquí y para qué sirve.')"></textarea><small>{{ description.length }} / 300</small></label>
            </div>

            <fieldset class="icon-picker"><legend>{{ tr('Icono') }}</legend><button *ngFor="let option of icons" type="button" [class.selected]="icon === option" (click)="icon = option" [attr.aria-label]="option"><app-icon [name]="option" [size]="22" /></button></fieldset>
            <label class="color-picker">{{ tr('Color del módulo') }} <span><input type="color" [(ngModel)]="color"><input [(ngModel)]="color" maxlength="7" pattern="^#[0-9a-fA-F]{6}$" [attr.aria-label]="tr('Código hexadecimal del color')"></span><small>{{ tr('Se utiliza con moderación en iconos y detalles.') }}</small></label>
          </section>

          <scr-advanced-section [label]="tr('Presentación del módulo')"><section class="builder-card display-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('02 · Vista') }}</p><h2>{{ tr('Cómo se presenta el contenido') }}</h2></div></div>
            <div class="display-grid">
              <button type="button" [class.selected]="viewMode === 'GRID'" (click)="viewMode = 'GRID'"><app-icon name="layout-grid" [size]="25" /><span><strong>{{ tr('Cuadrícula') }}</strong><small>{{ tr('Exploración visual por tarjetas.') }}</small></span></button>
              <button type="button" [class.selected]="viewMode === 'LIST'" (click)="viewMode = 'LIST'"><app-icon name="layout-list" [size]="25" /><span><strong>{{ tr('Lista') }}</strong><small>{{ tr('Lectura compacta y ordenada.') }}</small></span></button>
            </div>
            <div class="card-size"><strong>{{ tr('Tamaño de tarjetas') }}</strong><div><button *ngFor="let size of cardSizes" type="button" [class.selected]="cardSize === size.value" (click)="cardSize = size.value"><span [class]="'card-demo ' + size.value.toLowerCase()"></span>{{ size.label }}</button></div></div>
          </section></scr-advanced-section>

          <scr-advanced-section [label]="tr('Diseñar campos personalizados')"><section class="builder-card fields-section">
            <div class="section-heading"><div><p class="eyebrow">{{ tr('03 · Campos') }}</p><h2>{{ tr('Qué datos tendrá cada elemento') }}</h2><p class="muted">{{ tr('El orden de esta lista será el orden de la ficha.') }}</p></div><button class="secondary compact" type="button" [disabled]="fields().length >= 50" (click)="addField()"><app-icon name="plus" [size]="18" />  {{ tr('Agregar campo') }}</button></div>

            <div *ngIf="fields().length; else noFields" class="field-list">
              <article *ngFor="let field of fields(); let index = index; trackBy: trackField" class="field-card">
                <div class="field-card-heading">
                  <span class="field-number">{{ index + 1 }}</span>
                  <div><strong>{{ field.label.trim() || tr('Campo sin nombre') }}</strong><small>{{ fieldTypeLabel(field.fieldType) }} · {{ field.required ? tr('Obligatorio') : tr('Opcional') }}</small></div>
                  <div class="order-actions">
                    <button class="move-up" type="button" [disabled]="index === 0" (click)="moveField(index, index - 1)" [attr.aria-label]="tr('Subir campo')"><app-icon name="chevron-left" [size]="17" /></button>
                    <button class="move-down" type="button" [disabled]="index === fields().length - 1" (click)="moveField(index, index + 1)" [attr.aria-label]="tr('Bajar campo')"><app-icon name="chevron-left" [size]="17" /></button>
                    <button class="remove-field" type="button" (click)="removeField(field.id)" [attr.aria-label]="tr('Quitar campo')"><app-icon name="trash-2" [size]="17" /></button>
                  </div>
                </div>
                <div class="field-grid">
                  <label>{{ tr('Nombre del campo') }}<input [ngModel]="field.label" (ngModelChange)="patchField(field.id, { label: $event })" maxlength="80" [placeholder]="tr('Ej. Nivel de amenaza')"></label>
                  <label>{{ tr('Tipo') }}<select [ngModel]="field.fieldType" (ngModelChange)="changeFieldType(field.id, $event)"><option *ngFor="let type of fieldTypes" [value]="type.value">{{ type.label }}</option></select></label>
                  <label class="wide">{{ tr('Descripción opcional') }}<input [ngModel]="field.description" (ngModelChange)="patchField(field.id, { description: $event })" maxlength="180" [placeholder]="tr('Ayuda para entender qué debe escribirse')"></label>
                  <label *ngIf="supportsPlaceholder(field.fieldType)" class="wide">{{ tr('Texto de ejemplo') }}<input [ngModel]="field.placeholder" (ngModelChange)="patchField(field.id, { placeholder: $event })" maxlength="150" [placeholder]="tr('Se verá cuando el campo esté vacío')"></label>
                  <label *ngIf="needsOptions(field.fieldType)" class="wide">{{ tr('Opciones') }}<input [ngModel]="field.optionsText" (ngModelChange)="patchField(field.id, { optionsText: $event })" [placeholder]="tr('Primera opción, Segunda opción, Tercera opción')"><small>{{ tr('Separa cada opción con una coma.') }}</small></label>
                  <label *ngIf="needsReference(field.fieldType)" class="wide">{{ tr('Entidades permitidas') }}<select [ngModel]="field.targetType" (ngModelChange)="patchField(field.id, { targetType: $event })"><option value="">{{ tr('Cualquier entidad del proyecto') }}</option><option *ngFor="let type of entityTypes()" [value]="type.typeKey">{{ type.displayName }}</option></select><small>{{ tr('La referencia guardará el identificador real de la entidad.') }}</small></label>
                  <label class="required-toggle wide"><input type="checkbox" [ngModel]="field.required" (ngModelChange)="patchField(field.id, { required: $event })"><span><strong>{{ tr('Campo obligatorio') }}</strong><small>{{ tr('El editor pedirá completarlo antes de guardar.') }}</small></span></label>
                </div>
              </article>
            </div>
            <ng-template #noFields><div class="fields-empty"><app-icon name="list-tree" [size]="38" /><h3>{{ tr('Empieza con una ficha vacía') }}</h3><p>{{ tr('Puedes crear el módulo sin campos o agregar únicamente los que necesites.') }}</p><button class="secondary compact" type="button" [disabled]="fields().length >= 50" (click)="addField()"><app-icon name="plus" [size]="18" />  {{ tr('Crear primer campo') }}</button></div></ng-template>
          </section></scr-advanced-section>

          <footer class="builder-footer">
            <div><strong>{{ validationHint() }}</strong><small>{{ tr('La creación es persistente y respeta las políticas de seguridad del proyecto.') }}</small></div>
            <a class="text-button" [routerLink]="['/projects', projectId, 'modules']">{{ tr('Cancelar') }}</a>
            <button class="primary compact" type="button" [disabled]="!isValid() || creating()" (click)="create()"><ion-spinner *ngIf="creating()" name="crescent" /><app-icon *ngIf="!creating()" name="wand-sparkles" [size]="18" /> {{ creating() ? tr('Creando módulo…') : tr('Crear módulo') }}</button>
          </footer>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    .custom-module-page{width:min(960px,100%);margin:auto;padding:max(20px,env(safe-area-inset-top)) clamp(14px,4vw,32px) max(120px,env(safe-area-inset-bottom))}.custom-module-page>header,.custom-module-page>header a,.page-heading,.section-heading,.live-preview,.icon-picker,.color-picker>span,.display-grid button,.display-grid button>span,.card-size,.card-size>div,.card-size button,.field-card-heading,.order-actions,.required-toggle,.fields-empty button,.builder-footer,.builder-footer button{display:flex;align-items:center}.custom-module-page>header{justify-content:space-between}.custom-module-page>header a{gap:5px;font-weight: var(--scr-weight-bold)}.custom-module-page>header span{font-size:.76rem;color:var(--scr-muted)}.page-heading{gap:17px;margin:42px 0 26px}.page-heading>span{width:62px;height:62px;display:grid;place-items:center;flex:none;border-radius: var(--scr-radius-xl);background:var(--scr-primary);color:white}.page-heading p,.page-heading h1{margin:.15rem 0}.builder-card{margin:16px 0;padding:22px 0;border-top:1px solid var(--scr-border);background:transparent}.section-heading{justify-content:space-between;gap:18px;margin-bottom:20px}.section-heading p,.section-heading h2{margin:0}.section-heading .compact{width:auto;display:flex;align-items:center;gap:7px}.live-preview{--module-color:var(--scr-primary);gap:8px;max-width:300px;padding:10px 13px;border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--module-color) 12%,var(--scr-surface-soft));color:var(--module-color)}.live-preview strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--scr-text-primary)}.form-grid,.field-grid{display:grid;grid-template-columns:1fr 1fr;gap:15px}.wide{grid-column:1/-1}label small{color:var(--scr-muted);font-weight: var(--scr-weight-regular)}.form-grid label>small{text-align:right}
    .icon-picker{gap:8px;flex-wrap:wrap;margin:22px 0;border:0;padding:0}.icon-picker legend{width:100%;margin-bottom:2px;font-weight: var(--scr-weight-bold)}.icon-picker button{width:46px;height:46px;min-height:46px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color)}.icon-picker button.selected{border-color:var(--scr-primary);background:color-mix(in srgb,var(--scr-primary) 12%,var(--scr-surface));color:var(--scr-primary-dark);box-shadow:0 0 0 2px color-mix(in srgb,var(--scr-primary) 17%,transparent)}.color-picker{max-width:430px}.color-picker>span{gap:8px}.color-picker input[type=color]{width:58px;padding:4px}.color-picker input:last-child{max-width:150px;text-transform:uppercase}select{width:100%;min-height:50px;padding:12px 14px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface);color:var(--ion-text-color)}
    .display-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.display-grid button{gap:12px;min-height:90px;padding:15px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface-soft);color:var(--ion-text-color);text-align:left}.display-grid button>span{align-items:flex-start;flex-direction:column;gap:3px}.display-grid button small{color:var(--scr-muted)}.display-grid button.selected{border-color:var(--scr-primary);background:color-mix(in srgb,var(--scr-primary) 9%,var(--scr-surface));color:var(--scr-primary-dark)}.card-size{justify-content:space-between;gap:20px;margin-top:18px}.card-size>div{gap:7px}.card-size button{gap:7px;min-height:42px;padding:7px 10px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface);color:var(--scr-muted)}.card-size button.selected{border-color:var(--scr-primary);color:var(--scr-primary-dark)}.card-demo{display:block;border:2px solid currentColor;border-radius: var(--scr-radius-xs)}.card-demo.small{width:12px;height:10px}.card-demo.medium{width:17px;height:13px}.card-demo.large{width:22px;height:16px}
    .field-list{display:grid;gap:12px}.field-card{padding:16px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background:var(--scr-surface-soft)}.field-card-heading{gap:11px;margin-bottom:16px}.field-number{width:34px;height:34px;display:grid;place-items:center;flex:none;border-radius: var(--scr-radius-md);background:var(--scr-primary);color:white;font-weight: var(--scr-weight-bold)}.field-card-heading>div:nth-child(2){display:grid;min-width:0}.field-card-heading small{color:var(--scr-muted)}.order-actions{gap:5px;margin-left:auto}.order-actions button{width:38px;height:38px;min-height:38px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface);color:var(--ion-text-color)}.order-actions .move-up app-icon{display:inline-flex;transform:rotate(90deg)}.order-actions .move-down app-icon{display:inline-flex;transform:rotate(-90deg)}.order-actions .remove-field{color:var(--scr-danger)}.required-toggle{gap:10px;padding:12px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface)}.required-toggle input{width:22px;min-height:22px;accent-color:var(--scr-primary)}.required-toggle>span{display:grid}.fields-empty{min-height:210px;display:grid;place-content:center;justify-items:center;text-align:center;color:var(--scr-muted)}.fields-empty h3{margin:10px 0 0;color:var(--ion-text-color)}.fields-empty p{margin:5px 0 15px}.fields-empty button{gap:7px}.builder-footer{position:fixed;z-index:8;left:50%;bottom:0;transform:translateX(-50%);width:min(960px,100%);gap:12px;padding:13px clamp(14px,4vw,32px) max(13px,env(safe-area-inset-bottom));border-top:1px solid var(--scr-border);background:color-mix(in srgb,var(--ion-background-color) 92%,transparent);backdrop-filter:var(--scr-glass-blur)}.builder-footer>div{display:grid;margin-right:auto}.builder-footer>div small{color:var(--scr-muted)}.builder-footer>a{white-space:nowrap}.builder-footer button{width:auto;gap:7px;white-space:nowrap}.builder-footer ion-spinner{width:19px;height:19px}
    @media(max-width:700px){.section-heading,.card-size{align-items:flex-start;flex-direction:column}.live-preview{max-width:100%}.form-grid,.field-grid,.display-grid{grid-template-columns:1fr}.wide{grid-column:auto}.card-size>div{width:100%}.card-size button{flex:1;justify-content:center}.builder-footer>div{display:none}.builder-footer>a{margin-left:auto}.field-card-heading{align-items:flex-start;flex-wrap:wrap}.order-actions{width:100%;margin-left:45px}.section-heading .compact{width:100%;justify-content:center}}
    @media(max-width:430px){.page-heading{align-items:flex-start}.page-heading>span{width:52px;height:52px;border-radius: var(--scr-radius-lg)}.builder-card{padding:16px 0}.builder-footer>a{display:none}.builder-footer button{width:100%;justify-content:center}.order-actions{margin-left:0}.order-actions button{flex:1}.icon-picker button{width:43px;height:43px}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomModulePage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly project = signal<Project | null>(null);
  readonly entityTypes = signal<EntityTypeDefinition[]>([]);
  readonly fields = signal<CustomFieldEditor[]>([]);
  readonly loading = signal(true);
  readonly creating = signal(false);
  readonly loadError = signal('');
  readonly error = signal('');
  readonly fieldTypes = FIELD_TYPES;
  readonly icons = ['Blocks', 'BookOpenText', 'UsersRound', 'MapPinned', 'Gem', 'Zap', 'Landmark', 'Palette', 'Dna', 'Church', 'PawPrint', 'Images', 'NotebookPen', 'GitBranch', 'Clock3', 'Sparkles'] as const;
  readonly cardSizes: readonly { value: ModuleCardSize; label: string }[] = [{ value: 'SMALL', get label(){return uiText("Pequeña");} }, { value: 'MEDIUM', get label(){return uiText("Mediana");} }, { value: 'LARGE', get label(){return uiText("Grande");} }];
  name = '';
  readonly categories = MODULE_CATEGORIES;
  category: ModuleCategory = 'Personalizado';
  singularName = '';
  description = '';
  icon = 'Blocks';
  color = '#6E6384';
  viewMode: ModuleViewMode = 'GRID';
  cardSize: ModuleCardSize = 'MEDIUM';

  constructor(
    route: ActivatedRoute,
    private readonly router: Router,
    private readonly projects: ProjectRepository,
    private readonly entities: EntityRepository,
    private readonly moduleService: ProjectModuleService,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
  }

  ngOnInit(): void { void this.load(); }
  async load(): Promise<void> {
    this.loading.set(true); this.loadError.set('');
    try {
      const [workspace, types] = await Promise.all([this.projects.get(this.projectId), this.entities.listTypes(this.projectId)]);
      this.project.set(workspace.project); this.entityTypes.set(types.filter(type => type.isEnabled));
    } catch (error) { this.loadError.set(humanError(error)); }
    finally { this.loading.set(false); }
  }

  addField(): void {
    if (this.fields().length >= 50) return;
    this.fields.update(items => [...items, { id: crypto.randomUUID(), label: '', fieldType: 'SHORT_TEXT', description: '', placeholder: '', required: false, optionsText: '', targetType: '' }]);
  }
  removeField(id: string): void { this.fields.update(items => items.filter(field => field.id !== id)); }
  moveField(from: number, to: number): void {
    if (to < 0 || to >= this.fields().length || from === to) return;
    this.fields.update(items => { const next = [...items]; const [moved] = next.splice(from, 1); if (moved) next.splice(to, 0, moved); return next; });
  }
  patchField(id: string, patch: Partial<CustomFieldEditor>): void { this.fields.update(items => items.map(field => field.id === id ? { ...field, ...patch } : field)); }
  changeFieldType(id: string, fieldType: FieldType): void { this.patchField(id, { fieldType, optionsText: this.needsOptions(fieldType) ? this.fields().find(field => field.id === id)?.optionsText ?? '' : '', targetType: this.needsReference(fieldType) ? this.fields().find(field => field.id === id)?.targetType ?? '' : '' }); }

  async create(): Promise<void> {
    if (!this.isValid() || this.creating()) return;
    this.creating.set(true); this.error.set('');
    try {
      const created = await this.moduleService.createCustom(this.projectId, {
        name: this.name.trim(), singularName: this.singularName.trim(), description: this.description.trim(), icon: this.icon, color: this.color.toUpperCase(), viewMode: this.viewMode, cardSize: this.cardSize, category: this.category,
        fields: this.fields().map(field => ({
          label: field.label.trim(), fieldType: field.fieldType, description: field.description.trim() || undefined, placeholder: field.placeholder.trim() || undefined,
          required: field.required, options: this.needsOptions(field.fieldType) ? this.csv(field.optionsText) : undefined,
          validation: this.needsReference(field.fieldType) && field.targetType ? { targetType: field.targetType } : undefined,
        })),
      });
      await this.router.navigate(['/projects', this.projectId, 'modules', created.id, 'entities']);
    } catch (error) { this.error.set(humanError(error)); }
    finally { this.creating.set(false); }
  }

  isValid(): boolean {
    if (this.name.trim().length < 2 || this.singularName.trim().length < 2 || this.fields().length > 50 || !/^#[0-9a-fA-F]{6}$/u.test(this.color)) return false;
    const labels = this.fields().map(field => field.label.trim().toLocaleLowerCase('es'));
    if (labels.some(label => !label) || new Set(labels).size !== labels.length) return false;
    return this.fields().every(field => !this.needsOptions(field.fieldType) || this.csv(field.optionsText).length > 0);
  }
  validationHint(): string {
    if (this.name.trim().length < 2) return uiText("Escribe el nombre plural del módulo.");
    if (this.singularName.trim().length < 2) return uiText("Escribe cómo se llama cada elemento.");
    if (!/^#[0-9a-fA-F]{6}$/u.test(this.color)) return uiText("El color debe usar el formato #RRGGBB.");
    if (this.fields().length > 50) return uiText("Un módulo puede comenzar con un máximo de 50 campos.");
    if (this.fields().some(field => !field.label.trim())) return uiText("Ponle nombre a cada campo.");
    const labels = this.fields().map(field => field.label.trim().toLocaleLowerCase('es'));
    if (new Set(labels).size !== labels.length) return uiText("Los nombres de campo no pueden repetirse.");
    if (this.fields().some(field => this.needsOptions(field.fieldType) && !this.csv(field.optionsText).length)) return uiText("Agrega al menos una opción a cada campo de selección.");
    return uiText("{p0} {p1} para crear.", {p0: (this.fields().length), p1: (this.fields().length === 1 ? 'campo listo' : 'campos listos')});
  }
  needsOptions(fieldType: FieldType): boolean { return fieldType === 'SINGLE_SELECT' || fieldType === 'MULTI_SELECT'; }
  needsReference(fieldType: FieldType): boolean { return fieldType === 'ENTITY_REFERENCE' || fieldType === 'ENTITY_REFERENCE_LIST'; }
  supportsPlaceholder(fieldType: FieldType): boolean { return fieldType === 'SHORT_TEXT' || fieldType === 'LONG_TEXT' || fieldType === 'NUMBER' || fieldType === 'TAGS'; }
  fieldTypeLabel(fieldType: FieldType): string { return this.fieldTypes.find(type => type.value === fieldType)?.label ?? fieldType; }
  trackField(_index: number, field: CustomFieldEditor): string { return field.id; }
  private csv(value: string): string[] { return Array.from(new Set(value.split(',').map(option => option.trim()).filter(Boolean))).slice(0, 50); }
}
