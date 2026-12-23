import {uiText} from '../../shared/i18n/ui-locale';
import {ContextualRewardsComponent} from '../monetization/contextual-rewards.component';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { ProjectRepository, SessionService, humanError } from '../../core/services';
import { MediaRepository } from '../../data/repositories/media.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ProjectWorkspaceStateService } from '../../shared/layout/project-workspace-state.service';
import { GENRES, PROJECT_TYPES, FORMAT_DEFINITIONS, FormatKey, FormatScope, Project, ProjectModule, ProjectStatus, ProjectType } from '../../shared/models';
import { EDITOR_EXPERIENCE_REGISTRY, EditorExperienceKey, resolveEditorExperience } from '../writing-engine/editor-experience.models';
import { MediaValidationError } from '../media/media.models';
import { OfflineMediaUploadQueued } from '../offline/offline.models';
import { PROJECT_TEMPLATES, ProjectTemplateDefinition, ProjectTemplateKey, defaultProjectTemplateForType } from './project-template.catalog';
import { ProjectModuleService } from './project-module.service';
import { WRITING_LANGUAGE_OPTIONS } from '../../shared/i18n/scriptoria-i18n.models';
import { ProjectTeamComponent } from './project-team.component';
import {ExperienceSwitchComponent} from '../../shared/components/experience-switch.component';

@Component({
  standalone: true,
  imports: [ExperienceSwitchComponent, ContextualRewardsComponent, AdvancedSectionComponent, CommonModule, ReactiveFormsModule, RouterLink, IonContent, IonSpinner, ScriptoriaIconComponent, ProjectTeamComponent],
  template: `
    <ion-content [fullscreen]="true"><div class="project-settings-page">
        <header>
          <a [routerLink]="['/projects', projectId]"><app-icon name="chevron-left" [size]="19" />  {{ tr('Proyecto') }}</a><span *ngIf="saving()">{{ tr('Guardando…') }}</span>
        </header>
        <section *ngIf="loading()" class="center"><ion-spinner /></section>
        <section *ngIf="loadError()" class="empty">
          <h1>{{ tr('No pudimos cargar la configuración') }}</h1>
          <p>{{ tr(loadError()) }}</p>
          <button class="secondary compact" type="button" (click)="load()">{{ tr('Reintentar') }}</button>
        </section>

        <ng-container *ngIf="project() as item">
          <app-project-team [projectId]="projectId" />
          <p *ngIf="!isOwner()">{{ tr('La configuración del proyecto la administra su propietario. Tu acceso al manuscrito se gestiona en Equipo.') }}</p>
          <ng-container *ngIf="isOwner()">
          <details class="settings-card experience-preference"><summary>{{ tr('Experiencia y herramientas del proyecto') }}</summary><p>{{ tr('La elección inicial se conserva para esta obra. Puedes cambiar la presentación sin borrar contenido.') }}</p><scr-experience-switch /></details><div class="settings-heading">
            <div>
              <p class="eyebrow">{{ tr('Identidad del proyecto') }}</p>
              <h1>{{ tr('Haz que {p0} se sienta único', {p0: (item.title)}) }}</h1>
              <p class="muted">{{ tr('La identidad visual y la estructura pueden evolucionar sin borrar tu contenido.') }}</p>
            </div>
            <a class="secondary compact" [routerLink]="['/projects', projectId, 'modules']">{{ tr('Organizar módulos') }}</a>
          </div>
          <p class="error" *ngIf="error()">{{ tr(error()) }}</p>
          <p class="success" *ngIf="message()">{{ tr(message()) }}</p>

          <section class="visual-editor settings-card">
            <div class="cover-preview" [style.background-color]="form.controls.primaryColor.value" [style.background-image]="coverImage(item)">
              <span *ngIf="!item.coverUrl" class="cover-icon"><app-icon [name]="form.controls.icon.value" [size]="38" /></span>
              <div>
                <small>{{ typeLabel(form.controls.projectType.value) }}</small
                ><strong>{{ form.controls.title.value || tr('Proyecto sin título') }}</strong
                ><em *ngIf="form.controls.tagline.value">{{ form.controls.tagline.value }}</em>
              </div>
            </div>
            <div class="visual-actions">
              <div>
                <h2>{{ tr('Portada o banner') }}</h2>
                <p>{{ tr('Se usa como fondo suave y difuminado en el encabezado.') }}</p>
              </div>
              <label class="secondary compact file-action"><app-icon name="upload" [size]="18" /> {{ item.coverMediaId ? tr('Reemplazar portada') : tr('Subir portada') }}<input type="file" accept="image/jpeg,image/png,image/webp" (change)="uploadVisual('cover', $event)" /></label>
              <button *ngIf="item.coverMediaId" class="danger-link" type="button" [disabled]="uploading()" (click)="removeVisual('cover')"><app-icon name="image-off" [size]="18" />  {{ tr('Eliminar portada') }}</button>
            </div>
            <div class="representative-row">
              <div class="representative-preview" [style.background-color]="form.controls.primaryColor.value" [style.background-image]="representativeImage(item)">
                <app-icon *ngIf="!item.representativeImageUrl" name="image" [size]="30" />
              </div>
              <div><strong>{{ tr('Imagen representativa') }}</strong><small>{{ tr('Una miniatura adicional para identificar el proyecto.') }}</small></div>
              <label class="secondary compact file-action"><app-icon name="image-plus" [size]="18" /> {{ item.representativeMediaId ? tr('Cambiar') : tr('Agregar') }}<input type="file" accept="image/jpeg,image/png,image/webp" (change)="uploadVisual('representative', $event)" /></label>
              <button *ngIf="item.representativeMediaId" class="text-button" type="button" [disabled]="uploading()" (click)="removeVisual('representative')">{{ tr('Quitar') }}</button>
            </div>
          </section>

          <form [formGroup]="form" (ngSubmit)="save()">
            <scr-advanced-section [label]="tr('Formato y herramientas')"><section class="settings-card form-section">
              <div class="section-heading"><p class="eyebrow">{{ tr('Tu espacio de trabajo') }}</p><h2>{{ tr('Formato, alcance y editor independientes') }}</h2><p class="muted">{{ tr('Cambiar el editor no convierte ni borra documentos, estructuras o versiones. Las herramientas se eligen por separado.') }}</p></div>
              <div class="form-grid">
                <label>{{ tr('Formato') }}<select formControlName="formatKey" (change)="formatChanged()"><option *ngFor="let format of formats" [value]="format.key">{{ format.name }}</option></select></label>
                <label>{{ tr('Alcance') }}<select formControlName="scope"><option value="INDIVIDUAL">{{ tr('Obra individual') }}</option><option value="COLLECTION">{{ tr('Colección') }}</option><option value="SERIES">{{ tr('Serie') }}</option><option value="INSTALLMENTS">{{ tr('Por entregas') }}</option><option value="UNIVERSE">{{ tr('Universo') }}</option></select></label>
                <label class="wide">{{ tr('Editor principal') }}<select formControlName="editorExperience"><option *ngFor="let editor of editors" [value]="editor.key">{{ editor.label }}</option></select></label>
              </div>
              <p class="muted">{{ tr('El formato recomienda un editor; puedes elegir otro y volver sin perder contenido.') }}</p>
              <a class="secondary compact" [routerLink]="['/projects', projectId, 'modules']">{{ tr('Personalizar herramientas · {p0} secciones', {p0: (modules().length)}) }}</a>
              <a class="secondary compact" [routerLink]="['/projects', projectId, 'modules', 'library']">{{ tr('+ Agregar sección') }}</a>
            </section></scr-advanced-section>
            <section class="settings-card form-section">
              <div class="section-heading">
                <p class="eyebrow">{{ tr('Datos editoriales') }}</p>
                <h2>{{ tr('Nombre, género y propósito') }}</h2>
              </div>
              <div class="form-grid">
                <label class="wide"
                  >{{ tr('Nombre del proyecto') }}<input formControlName="title" maxlength="100" /><small>{{ form.controls.title.value.length }} / 100</small></label
                >
                <label
                  >{{ tr('Tipo') }}<select formControlName="projectType">
                    <option *ngFor="let type of projectTypes" [value]="type.id">
                      {{ type.title }}
                    </option>
                  </select></label
                >
                <label
                  >{{ tr('Idioma de escritura') }}<select formControlName="writingLocale">
                    <option *ngFor="let language of writingLanguages" [value]="language.value">
                      {{ language.label }}
                    </option></select
                  ><small>{{ tr('Puede ser distinto del idioma de Scriptoria.') }}</small></label
                >
                <label
                  >{{ tr('Género principal') }}<select formControlName="primaryGenre">
                    <option value="">{{ tr('Sin definir') }}</option>
                    <option *ngFor="let genre of genres" [value]="genre">
                      {{ genre }}
                    </option>
                  </select></label
                >
                <label class="wide">{{ tr('Géneros secundarios') }}<input formControlName="secondaryGenres" [placeholder]="tr('Aventura, misterio, romance')" /><small>{{ tr('Sepáralos con comas.') }}</small></label>
                <label *ngIf="form.controls.primaryGenre.value === 'Otro'">{{ tr('Género personalizado') }}<input formControlName="customGenre" maxlength="60" /></label>
                <label class="wide"
                  >{{ tr('Descripción corta') }}<textarea formControlName="description" maxlength="500" rows="4"></textarea><small>{{ form.controls.description.value.length }} / 500</small></label
                >
                <label class="wide"
                  >{{ tr('Frase o lema') }}<input formControlName="tagline" maxlength="180" [placeholder]="tr('Una frase que capture el corazón del proyecto')" /><small>{{ form.controls.tagline.value.length }} / 180</small></label
                >
              </div>
            </section>

            <scr-advanced-section [label]="tr('Personalización visual')"><section class="settings-card form-section">
              <div class="section-heading">
                <p class="eyebrow">{{ tr('Lenguaje visual') }}</p>
                <h2>{{ tr('Color e icono') }}</h2>
              </div>
              <label class="color-setting">{{ tr('Color principal') }}<input type="color" formControlName="primaryColor" /><input formControlName="primaryColor" maxlength="7" [attr.aria-label]="tr('Color hexadecimal')" /></label>
              <fieldset class="icon-picker">
                <legend>{{ tr('Icono del proyecto') }}</legend>
                <button type="button" *ngFor="let icon of icons" [class.selected]="form.controls.icon.value === icon" (click)="form.controls.icon.setValue(icon)">
                  <app-icon [name]="icon" [size]="25" /><span>{{ iconLabel(icon) }}</span>
                </button>
              </fieldset>
            </section>

            </scr-advanced-section><section class="settings-card form-section">
              <div class="section-heading">
                <p class="eyebrow">{{ tr('Seguimiento') }}</p>
                <h2>{{ tr('Estado y progreso') }}</h2>
              </div>
              <div class="form-grid tracking-grid">
                <label
                  >{{ tr('Estado') }}<select formControlName="status">
                    <option value="ACTIVE">{{ tr('Activo') }}</option>
                    <option value="ARCHIVED">{{ tr('Archivado') }}</option>
                    <option value="TRASHED">{{ tr('Papelera') }}</option>
                  </select></label
                >
                <label class="progress-label"
                  >{{ tr('Progreso') }} <strong>{{ form.controls.progress.value }}%</strong><input type="range" formControlName="progress" min="0" max="100" step="1"
                /></label>
              </div>
              <p class="muted lifecycle-note" *ngIf="form.controls.status.value === 'TRASHED'">{{ tr('El proyecto seguirá recuperable desde la papelera durante 30 días. Después se eliminará automáticamente.') }}</p>
            </section>

            <button class="primary save-button" [disabled]="form.invalid || saving()">
              {{ saving() ? tr('Guardando cambios…') : tr('Guardar configuración del proyecto') }}
            </button>
          </form>

          <section class="settings-card template-section">
            <div class="section-heading">
              <p class="eyebrow">{{ tr('Estructura adaptable') }}</p>
              <h2>{{ tr('Plantilla del proyecto') }}</h2>
              <p class="muted">{{ tr('Cambiar de plantilla agrega los módulos que falten. Nunca borra módulos, campos ni contenido existente.') }}</p>
            </div>
            <details><summary>{{ tr('Explorar recomendaciones por formato') }}</summary>
            <div class="template-grid">
              <button type="button" *ngFor="let template of templates" [class.selected]="selectedTemplate() === template.key" (click)="selectedTemplate.set(template.key)">
                <span [style.background]="template.suggestedColors[0]"><app-icon [name]="template.icon" /></span><strong>{{ template.name }}</strong
                ><small>{{ template.description }}</small
                ><em>{{ tr('{p0} módulos iniciales', {p0: (template.modules.length)}) }}</em>
              </button>
            </div>
            </details>
            <ng-container *ngIf="selectedTemplateDefinition() as template">
              <div class="template-preview">
                <div>
                  <strong>{{ tr('Flujo inicial') }}</strong>
                  <ol>
                    <li *ngFor="let step of template.initialFlow">
                      {{ step.title }}
                    </li>
                  </ol>
                </div>
                <div>
                  <strong>{{ tr('Campos recomendados') }}</strong>
                  <p>{{ recommendedFields(template) }}</p>
                </div>
                <div>
                  <strong>{{ tr('Paleta sugerida') }}</strong><span class="palette"><i *ngFor="let color of template.suggestedColors" [style.background]="color"></i></span>
                </div>
              </div>
            </ng-container>
            <button class="secondary apply-template" type="button" [disabled]="applyingTemplate()" (click)="applyTemplate()">
              {{ applyingTemplate() ? tr('Aplicando sin borrar datos…') : tr('Usar esta plantilla') }}
            </button>
          </section>
          </ng-container>
        </ng-container>
      </div><app-contextual-rewards [categories]="['THEME', 'ICON']" />
</ion-content>
  `,
  styles: [
    `
      .project-settings-page {
        width: min(100%, 980px);
        margin: auto;
        padding: max(20px, env(safe-area-inset-top)) clamp(16px, 4vw, 30px) max(55px, env(safe-area-inset-bottom));
      }
      .project-settings-page > header,
      .project-settings-page > header a,
      .settings-heading,
      .visual-actions,
      .representative-row,
      .section-heading,
      .color-setting {
        display: flex;
        align-items: center;
      }
      .project-settings-page > header {
        justify-content: space-between;
      }
      .project-settings-page > header a {
        gap: 5px;
        font-weight: var(--scr-weight-bold);
      }
      .project-settings-page > header span {
        color: var(--scr-muted);
        font-size: 0.76rem;
      }
      .settings-heading {
        justify-content: space-between;
        gap: 24px;
        margin: 28px 0 24px;
        padding-bottom: 24px;
        border-bottom: 1px solid var(--scr-border-strong);
      }
      .settings-heading h1 {
        max-width: 700px;
      }
      .settings-heading .compact {
        width: auto;
        white-space: nowrap;
      }
      .settings-card {
        margin: 18px 0;
        padding: 24px 0;
        border: 0;
        border-top: 1px solid var(--scr-border-strong);
        border-radius: 0;
        background: transparent;
        box-shadow: none;
      }
      .visual-editor {
        display: grid;
        gap: 18px;
      }
      .cover-preview {
        min-height: 228px;
        border-radius: var(--scr-radius-xl);
        padding: 24px;
        color: #fff;
        background-size: cover;
        background-position: center;
        position: relative;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        isolation: isolate;
      }
      .cover-preview:after {
        content: '';
        position: absolute;
        z-index: -1;
        inset: 0;
        background: linear-gradient(180deg, rgba(16, 12, 24, 0.08), rgba(16, 12, 24, 0.76));
      }
      .cover-preview > div {
        display: grid;
        gap: 4px;
      }
      .cover-preview strong {
        font:
          600 2rem/1.2 var(--scr-font-editorial);
        overflow-wrap: anywhere;
      }
      .cover-preview em {
        font-style: italic;
        color: rgba(255, 255, 255, 0.82);
      }
      .cover-icon {
        width: 58px;
        height: 58px;
        display: grid;
        place-items: center;
        border-radius: var(--scr-radius-xl);
        background: rgba(20, 16, 28, 0.48);
        backdrop-filter: var(--scr-glass-blur);
      }
      .visual-actions {
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .visual-actions > div {
        margin-right: auto;
      }
      .visual-actions h2,
      .visual-actions p {
        margin: 0;
      }
      .visual-actions p {
        color: var(--scr-muted);
        font-size: 0.82rem;
      }
      .file-action {
        position: relative;
        width: auto;
        display: flex;
        align-items: center;
        gap: 7px;
        overflow: hidden;
      }
      .file-action input {
        position: absolute;
        inset: 0;
        opacity: 0;
        cursor: pointer;
      }
      .danger-link {
        border: 0;
        background: transparent;
        color: var(--scr-danger);
        font-weight: var(--scr-weight-bold);
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .representative-row {
        gap: 13px;
        padding-top: 18px;
        border-top: 1px solid var(--scr-border);
      }
      .representative-preview {
        width: 72px;
        height: 72px;
        border-radius: var(--scr-radius-xl);
        background-size: cover;
        background-position: center;
        color: white;
        display: grid;
        place-items: center;
        flex: none;
      }
      .representative-row > div:nth-child(2) {
        display: grid;
        margin-right: auto;
      }
      .representative-row small {
        color: var(--scr-muted);
      }
      form {
        margin: 0;
      }
      .form-section {
        display: grid;
        gap: 18px;
      }
      .section-heading {
        display: block;
      }
      .section-heading p,
      .section-heading h2 {
        margin: 0;
      }
      .form-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 16px;
      }
      .form-grid .wide {
        grid-column: 1/-1;
      }
      select {
        min-height: 50px;
        width: 100%;
        padding: 12px 14px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface);
        color: var(--ion-text-color);
      }
      label small {
        color: var(--scr-muted);
        font-weight: var(--scr-weight-regular);
        text-align: right;
      }
      .color-setting {
        display: grid;
        grid-template-columns: 1fr 58px 130px;
        gap: 10px;
      }
      .color-setting input[type='color'] {
        height: 50px;
        padding: 4px;
      }
      .icon-picker {
        border: 0;
        padding: 0;
        margin: 0;
        display: grid;
        grid-template-columns: repeat(6, 1fr);
        gap: 9px;
      }
      .icon-picker legend {
        grid-column: 1/-1;
        margin-bottom: 5px;
        font-weight: var(--scr-weight-bold);
      }
      .icon-picker button {
        min-height: 78px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface-soft);
        color: var(--ion-text-color);
        display: grid;
        place-items: center;
        gap: 5px;
        padding: 9px;
      }
      .icon-picker button span {
        font-size: 0.7rem;
      }
      .tracking-grid {
        align-items: end;
      }
      .progress-label {
        grid-template-columns: 1fr auto;
      }
      .progress-label input {
        grid-column: 1/-1;
        padding: 0;
        border: 0;
        accent-color: var(--scr-primary);
      }
      .lifecycle-note {
        margin: 0;
      }
      .save-button {
        margin: 20px 0 35px;
      }
      .template-section {
        display: grid;
        gap: 18px;
      }
      .template-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 10px;
      }
      .template-grid button {
        min-height: 190px;
        border: 1px solid var(--scr-border);
        border-radius: var(--scr-radius-xl);
        background: var(--scr-surface);
        color: var(--ion-text-color);
        text-align: left;
        padding: 14px;
        display: grid;
        align-content: start;
        gap: 7px;
      }
      .template-grid button > span {
        width: 46px;
        height: 46px;
        border-radius: var(--scr-radius-lg);
        color: white;
        display: grid;
        place-items: center;
      }
      .template-grid button small {
        color: var(--scr-muted);
      }
      .template-grid button em {
        font-style: normal;
        color: var(--scr-primary-dark);
        font-size: var(--scr-type-eyebrow);
      }
      .template-grid button.selected {
        border-color: var(--scr-primary);
        background: color-mix(in srgb, var(--scr-primary) 7%, var(--scr-surface));
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--scr-primary) 17%, transparent);
      }
      .template-preview {
        display: grid;
        grid-template-columns: 1fr 1fr auto;
        gap: 18px;
        padding: 17px;
        border-radius: var(--scr-radius-lg);
        background: var(--scr-surface-soft);
      }
      .template-preview ol {
        padding-left: 20px;
        margin: 7px 0;
      }
      .template-preview p {
        margin: 7px 0;
        color: var(--scr-muted);
      }
      .palette {
        display: flex;
        gap: 6px;
        margin-top: 9px;
      }
      .palette i {
        width: 30px;
        height: 30px;
        border-radius: var(--scr-radius-md);
      }
      .apply-template {
        width: auto;
        justify-self: end;
      }
      .success {
        padding: 12px 14px;
        border-radius: var(--scr-radius-lg);
        background: color-mix(in srgb, var(--scr-success) 9%, var(--scr-surface));
      }
      @media (max-width: 720px) {
        .settings-heading {
          align-items: flex-start;
          flex-direction: column;
        }
        .settings-heading .compact {
          width: 100%;
        }
        .form-grid {
          grid-template-columns: 1fr;
        }
        .form-grid .wide {
          grid-column: auto;
        }
        .icon-picker {
          grid-template-columns: repeat(3, 1fr);
        }
        .template-grid {
          grid-template-columns: 1fr 1fr;
        }
        .template-preview {
          grid-template-columns: 1fr;
        }
        .visual-actions {
          align-items: stretch;
        }
        .visual-actions .file-action,
        .visual-actions button {
          width: 100%;
          justify-content: center;
        }
        .representative-row {
          align-items: flex-start;
          flex-wrap: wrap;
        }
        .representative-row > div:nth-child(2) {
          width: calc(100% - 90px);
        }
        .representative-row .file-action {
          margin-left: 85px;
        }
        .color-setting {
          grid-template-columns: 1fr 58px;
        }
        .color-setting input:last-child {
          grid-column: 1/-1;
        }
      }
      @media (max-width: 420px) {
        .template-grid {
          grid-template-columns: 1fr;
        }
        .icon-picker {
          grid-template-columns: repeat(2, 1fr);
        }
        .cover-preview {
          min-height: 250px;
          padding: 18px;
        }
        .representative-row .file-action {
          margin-left: 0;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectSettingsPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly project = signal<Project | null>(null);
  private readonly sessions = inject(SessionService);
  readonly isOwner = computed(() => this.project()?.userId === this.sessions.user()?.id);
  readonly modules = signal<ProjectModule[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly error = signal('');
  readonly message = signal('');
  readonly saving = signal(false);
  readonly uploading = signal(false);
  readonly applyingTemplate = signal(false);
  readonly templates = PROJECT_TEMPLATES;
  readonly projectTypes = PROJECT_TYPES;
  readonly formats = FORMAT_DEFINITIONS;
  readonly editors = Object.values(EDITOR_EXPERIENCE_REGISTRY);
  readonly writingLanguages = WRITING_LANGUAGE_OPTIONS;
  readonly genres = GENRES;
  readonly icons = ['BookOpen', 'PanelsTopLeft', 'GalleryVerticalEnd', 'Clapperboard', 'UsersRound', 'Globe2', 'Shapes', 'Feather', 'Sparkles', 'Orbit', 'Library', 'Landmark'] as const;
  readonly selectedTemplate = signal<ProjectTemplateKey>('CUSTOM_EMPTY');
  readonly form;
  constructor(
    route: ActivatedRoute,
    fb: FormBuilder,
    private readonly projects: ProjectRepository,
    private readonly media: MediaRepository,
    private readonly moduleService: ProjectModuleService,
    private readonly workspaceState: ProjectWorkspaceStateService,
    private readonly router: Router,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.form = fb.nonNullable.group({
      title: ['', [Validators.required, Validators.maxLength(100)]],
      projectType: ['CUSTOM' as ProjectType, Validators.required],
      formatKey: ['CUSTOM_EMPTY' as FormatKey, Validators.required],
      scope: ['INDIVIDUAL' as FormatScope, Validators.required],
      editorExperience: ['DEFAULT' as EditorExperienceKey, Validators.required],
      writingLocale: ['es-CO', Validators.required],
      primaryGenre: [''],
      secondaryGenres: [''],
      customGenre: [''],
      description: ['', Validators.maxLength(500)],
      tagline: ['', Validators.maxLength(180)],
      primaryColor: ['#b85c34', [Validators.required, Validators.pattern(/^#[0-9a-fA-F]{6}$/u)]],
      icon: ['Shapes', Validators.required],
      progress: [0, [Validators.min(0), Validators.max(100)]],
      status: ['ACTIVE' as ProjectStatus, Validators.required],
    });
  }
  ngOnInit(): void {
    void this.load();
  }
  formatChanged(): void {
    const format = this.formats.find(item => item.key === this.form.controls.formatKey.value);
    if (format) this.form.controls.projectType.setValue(format.projectType);
  }
  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const result = await this.projects.get(this.projectId);
      this.project.set(result.project);
      this.modules.set(result.modules);
      const project = result.project;
      this.form.reset({
        title: project.title,
        projectType: project.projectType,
        formatKey: project.formatKey ?? this.templateKey(project) as FormatKey,
        scope: project.scope ?? 'INDIVIDUAL', editorExperience: resolveEditorExperience(project).key,
        writingLocale: project.writingLocale ?? 'es-CO',
        primaryGenre: project.primaryGenre ?? '',
        secondaryGenres: project.secondaryGenres.join(', '),
        customGenre: project.customGenre ?? '',
        description: project.description ?? '',
        tagline: project.tagline ?? '',
        primaryColor: project.primaryColor,
        icon: project.icon,
        progress: project.progress,
        status: project.status,
      });
      this.selectedTemplate.set(this.templateKey(project));
    } catch (error) {
      this.loadError.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }
  async save(): Promise<void> {
    if (!this.isOwner()) return;
    if (this.form.invalid || this.saving()) return;
    const value = this.form.getRawValue();
    if (value.status === 'TRASHED' && this.project()?.status !== 'TRASHED' && !confirm(uiText("¿Mover este proyecto a la papelera? Podrás restaurarlo durante 30 días antes de que se elimine automáticamente."))) return;
    this.saving.set(true);
    this.error.set('');
    this.message.set('');
    try {
      const project = await this.projects.update(this.projectId, {
        title: value.title,
        projectType: value.projectType,
        formatKey: value.formatKey, scope: value.scope, editorExperience: value.editorExperience,
        writingLocale: value.writingLocale,
        primaryGenre: value.primaryGenre || null,
        secondaryGenres: this.csv(value.secondaryGenres),
        customGenre: value.primaryGenre === 'Otro' ? value.customGenre : null,
        description: value.description,
        tagline: value.tagline,
        primaryColor: value.primaryColor,
        icon: value.icon,
        progress: Number(value.progress),
        status: value.status,
      });
      this.project.set(project);
      this.workspaceState.notifyWorkspaceChanged();
      this.message.set(uiText("La configuración quedó guardada. El contenido y las versiones se conservaron."));
      if (project.status !== 'ACTIVE') setTimeout(() => void this.router.navigateByUrl('/home'), 700);
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.saving.set(false);
    }
  }
  async uploadVisual(kind: 'cover' | 'representative', event: Event): Promise<void> {
    if (!this.isOwner()) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (!file || this.uploading()) return;
    this.uploading.set(true);
    this.error.set('');
    this.message.set('');
    try {
      const current = this.project();
      if (!current) return;
      const previous = kind === 'cover' ? current.coverMediaId : current.representativeMediaId;
      const asset = await this.media.upload({
        projectId: this.projectId,
        contextId: this.projectId,
        file,
        title: kind === 'cover' ? `Portada de ${current.title}` : `Imagen de ${current.title}`,
        category: kind === 'cover' ? 'PROJECT_COVER' : 'PROJECT_IMAGE',
        altText: kind === 'cover' ? `Portada del proyecto ${current.title}` : `Imagen representativa del proyecto ${current.title}`,
        metadata: { projectVisual: kind },
      });
      await this.media.setProjectVisual(this.projectId, kind, asset.id);
      if (previous) {
        try {
          await this.media.delete(this.projectId, previous);
        } catch {
          /* The new visual is already safe; the previous asset remains in the private gallery. */
        }
      }
      await this.reloadProject();
      this.message.set(kind === 'cover' ? 'La portada fue actualizada.' : 'La imagen representativa fue actualizada.');
    } catch (error) {
      if (error instanceof OfflineMediaUploadQueued) {
        this.message.set(error.message);
      } else {
        this.error.set(error instanceof MediaValidationError ? error.message : humanError(error));
      }
    } finally {
      this.uploading.set(false);
    }
  }
  async removeVisual(kind: 'cover' | 'representative'): Promise<void> {
    if (!this.isOwner()) return;
    const project = this.project();
    const id = kind === 'cover' ? project?.coverMediaId : project?.representativeMediaId;
    if (!id || this.uploading() || !confirm(kind === 'cover' ? '¿Eliminar la portada y su archivo privado?' : '¿Eliminar la imagen representativa y su archivo privado?')) return;
    this.uploading.set(true);
    this.error.set('');
    try {
      await this.media.setProjectVisual(this.projectId, kind, null);
      await this.media.delete(this.projectId, id);
      await this.reloadProject();
      this.message.set(kind === 'cover' ? 'Portada eliminada.' : 'Imagen representativa eliminada.');
    } catch (error) {
      this.error.set(humanError(error));
      await this.reloadProject();
    } finally {
      this.uploading.set(false);
    }
  }
  async applyTemplate(): Promise<void> {
    if (!this.isOwner()) return;
    const project = this.project();
    if (!project || this.applyingTemplate()) return;
    const template = this.selectedTemplateDefinition();
    if (!confirm(uiText("Usar la plantilla “{p0}” agregará únicamente los módulos que falten. Tus datos actuales se conservarán. ¿Continuar?", {p0: (template.name)}))) return;
    this.applyingTemplate.set(true);
    this.error.set('');
    this.message.set('');
    try {
      const modules = await this.moduleService.applyTemplate(project, this.modules(), template.key);
      this.modules.set(modules);
      await this.reloadProject();
      const refreshed = this.project();
      if (refreshed) this.form.patchValue({ projectType: refreshed.projectType });
      this.message.set(uiText("Plantilla {p0} aplicada sin borrar datos.", {p0: (template.name)}));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.applyingTemplate.set(false);
    }
  }
  selectedTemplateDefinition(): ProjectTemplateDefinition {
    return PROJECT_TEMPLATES.find((template) => template.key === this.selectedTemplate())!;
  }
  recommendedFields(template: ProjectTemplateDefinition): string {
    return template.recommendedFields.map((field) => field.label).join(' · ');
  }
  coverImage(project: Project): string {
    return project.coverUrl ? `url("${project.coverUrl.replaceAll('"', '%22')}")` : 'none';
  }
  representativeImage(project: Project): string {
    return project.representativeImageUrl ? `url("${project.representativeImageUrl.replaceAll('"', '%22')}")` : 'none';
  }
  typeLabel(type: ProjectType): string {
    return PROJECT_TYPES.find((item) => item.id === type)?.title ?? type;
  }
  iconLabel(icon: string): string {
    return (
      (
        {
          BookOpen: 'Novela',
          PanelsTopLeft: 'Manga',
          GalleryVerticalEnd: 'Cómic',
          Clapperboard: 'Guion',
          UsersRound: 'Personajes',
          Globe2: 'Mundo',
          Shapes: 'Flexible',
          Feather: 'Editorial',
          Sparkles: 'Fantástico',
          Orbit: 'Universo',
          Library: 'Archivo',
          Landmark: 'Historia',
        } as Record<string, string>
      )[icon] ?? icon
    );
  }
  private async reloadProject(): Promise<void> {
    const result = await this.projects.get(this.projectId);
    this.project.set(result.project);
    this.modules.set(result.modules);
  }
  private csv(value: string): string[] {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 20);
  }
  private templateKey(project: Project): ProjectTemplateKey {
    const key = project.templateId?.toUpperCase() as ProjectTemplateKey | undefined;
    return key && PROJECT_TEMPLATES.some((template) => template.key === key) ? key : defaultProjectTemplateForType(project.projectType).key;
  }
}
