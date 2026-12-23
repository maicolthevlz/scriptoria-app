import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { ProjectRepository, humanError } from '../../core/services';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ProjectWorkspaceStateService } from '../../shared/layout/project-workspace-state.service';
import { Project, ProjectModule } from '../../shared/models';
import { MODULE_TEMPLATES, ModuleTemplateDefinition, ModuleTemplateKey, MODULE_CATEGORIES, moduleCategory } from './module-template.catalog';
import { ProjectModuleService } from './project-module.service';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, IonContent, IonSpinner, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="module-library">
        <header>
          <a [routerLink]="['/projects', projectId, 'modules']"><app-icon name="chevron-left" [size]="19" />  {{ tr('Módulos') }}</a>
          <span>{{ tr('{p0} instalados', {p0: (installedCount())}) }}</span>
        </header>

        <section class="library-heading">
          <span><app-icon name="library" [size]="30" /></span>
          <div><p class="eyebrow">{{ tr('Biblioteca editorial') }}</p><h1>{{ tr('Agrega una forma de crear') }}</h1><p class="muted">{{ tr('Cada plantilla incorpora una identidad visual, una vista recomendada y campos iniciales editables.') }}</p></div>
        </section>

        <label class="search-box"><app-icon name="search" [size]="19" /><input [(ngModel)]="search" [placeholder]="tr('Buscar personajes, trama, culturas…')" [attr.aria-label]="tr('Buscar plantillas de módulos')"></label>
        <label>{{ tr('Categoría') }}<select [(ngModel)]="category"><option value="">{{ tr('Todas las herramientas') }}</option><option *ngFor="let option of categories" [value]="option">{{ option }}</option></select></label>
        <p class="error" *ngIf="error()">{{ tr(error()) }}</p>
        <p class="success notice" *ngIf="message()">{{ tr(message()) }}</p>

        <section *ngIf="loading()" class="center"><ion-spinner [attr.aria-label]="tr('Cargando biblioteca')" /></section>
        <section *ngIf="loadError()" class="empty"><h1>{{ tr('No pudimos abrir la biblioteca') }}</h1><p>{{ tr(loadError()) }}</p><button class="secondary compact" type="button" (click)="load()">{{ tr('Reintentar') }}</button></section>

        <ng-container *ngIf="project()">
          <div class="template-grid" *ngIf="filteredTemplates().length; else noMatches">
            <article *ngFor="let template of filteredTemplates(); trackBy: trackTemplate" [style.--template-color]="template.color" [class.installed]="existing(template)?.isHidden === false">
              <div class="template-topline">
                <span class="template-icon"><app-icon [name]="template.icon" [size]="26" /></span>
                <span class="engine">{{ engineLabel(template) }}</span>
              </div>
              <div class="template-copy"><h2>{{ template.name }}</h2><p>{{ template.description }}</p></div>
              <div class="field-preview" *ngIf="template.initialFields.length; else emptyFields">
                <span *ngFor="let field of template.initialFields | slice:0:3">{{ field.label }}</span>
                <span *ngIf="template.initialFields.length > 3">+{{ template.initialFields.length - 3 }}</span>
              </div>
              <ng-template #emptyFields><div class="field-preview"><span>{{ tr('Tú defines los campos') }}</span></div></ng-template>
              <div class="recommendation"><app-icon [name]="template.recommendedView === 'GRID' ? 'layout-grid' : 'layout-list'" [size]="16" /> {{ tr('{p0} · tarjetas {p1}', {p0: (viewLabel(template)), p1: (sizeLabel(template))}) }}</div>

              <button *ngIf="template.key !== 'CUSTOM_EMPTY'" class="add-button" type="button" [disabled]="busyKey() !== null || existing(template)?.isHidden === false" (click)="add(template)">
                <ion-spinner *ngIf="busyKey() === template.key" name="crescent" />
                <app-icon *ngIf="busyKey() !== template.key && !existing(template)" name="plus" [size]="18" />
                <app-icon *ngIf="busyKey() !== template.key && existing(template)?.isHidden" name="archive-restore" [size]="18" />
                <app-icon *ngIf="busyKey() !== template.key && existing(template)?.isHidden === false" name="check" [size]="18" />
                {{ buttonLabel(template) }}
              </button>
              <button *ngIf="template.key === 'CUSTOM_EMPTY'" class="add-button custom-button" type="button" [disabled]="busyKey() !== null" (click)="createCustom()"><app-icon name="wand-sparkles" [size]="18" />  {{ tr('Diseñar módulo') }}</button>
            </article>
          </div>
          <ng-template #noMatches><section class="empty-search"><app-icon name="search" [size]="38" /><h2>{{ tr('No encontramos esa plantilla') }}</h2><p>{{ tr('Prueba otro término o crea un módulo completamente propio.') }}</p><button class="secondary compact" type="button" (click)="search = ''">{{ tr('Limpiar búsqueda') }}</button></section></ng-template>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    .module-library{width:min(1120px,100%);margin:auto;padding:max(20px,env(safe-area-inset-top)) clamp(14px,4vw,32px) max(55px,env(safe-area-inset-bottom))}.module-library>header,.module-library>header a,.library-heading,.search-box,.template-topline,.field-preview,.recommendation,.add-button{display:flex;align-items:center}.module-library>header{justify-content:space-between}.module-library>header a{gap:5px;font-weight: var(--scr-weight-bold)}.module-library>header>span{font-size:.76rem;color:var(--scr-muted)}.library-heading{gap:17px;margin:42px 0 26px}.library-heading>span{width:62px;height:62px;display:grid;place-items:center;flex:none;border-radius: var(--scr-radius-xl);background:var(--scr-primary);color:white;box-shadow:0 15px 34px color-mix(in srgb,var(--scr-primary) 28%,transparent)}.library-heading p,.library-heading h1{margin:.15rem 0}.search-box{position:relative;gap:8px;margin:0 0 23px;padding:0 14px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface);color:var(--scr-muted)}.search-box:focus-within{border-color:var(--scr-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--scr-primary) 16%,transparent)}.search-box input{border:0;box-shadow:none;background:transparent;padding-left:4px}.search-box input:focus{box-shadow:none}.notice{padding:12px 14px;border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-success) 9%,var(--scr-surface))}
    .template-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:13px}.template-grid article{--template-color:var(--scr-primary);min-height:340px;padding:18px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background:var(--scr-surface);box-shadow:var(--scr-shadow);display:flex;flex-direction:column;gap:14px;transition:transform .18s ease,border-color .18s ease}.template-grid article:hover{transform:translateY(-2px);border-color:color-mix(in srgb,var(--template-color) 50%,var(--scr-border))}.template-grid article.installed{background:linear-gradient(145deg,color-mix(in srgb,var(--template-color) 4%,var(--scr-surface)),var(--scr-surface))}.template-topline{justify-content:space-between}.template-icon{width:52px;height:52px;display:grid;place-items:center;border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--template-color) 13%,var(--scr-surface-soft));color:var(--template-color)}.engine{padding:4px 8px;border-radius:999px;background:var(--scr-surface-soft);color:var(--scr-muted);font-size:var(--scr-type-nano);font-weight: var(--scr-weight-bold);text-transform:uppercase;letter-spacing:.055em}.template-copy h2{margin:0;font-size:1.22rem}.template-copy p{margin:6px 0 0;color:var(--scr-muted);font-size:.82rem}.field-preview{gap:5px;flex-wrap:wrap}.field-preview span{padding:5px 8px;border:1px solid color-mix(in srgb,var(--template-color) 20%,var(--scr-border));border-radius: var(--scr-radius-sm);background:color-mix(in srgb,var(--template-color) 5%,var(--scr-surface));font-size:var(--scr-type-nano)}.recommendation{gap:5px;margin-top:auto;color:var(--scr-muted);font-size:var(--scr-type-eyebrow)}.add-button{justify-content:center;gap:7px;width:100%;min-height:44px;border:0;border-radius: var(--scr-radius-md);background:var(--template-color);color:#fff;font-weight:850}.add-button:disabled{opacity:.65}.installed .add-button:disabled{background:var(--scr-surface-soft);color:var(--scr-success);opacity:1}.custom-button{background:var(--scr-primary)}ion-spinner{width:20px;height:20px}.empty-search{min-height:320px;display:grid;place-content:center;justify-items:center;text-align:center;color:var(--scr-muted)}.empty-search h2{margin:12px 0 0;color:var(--ion-text-color)}.empty-search p{margin:7px 0 18px}
    @media(max-width:880px){.template-grid{grid-template-columns:repeat(2,1fr)}}
    @media(max-width:560px){.library-heading{align-items:flex-start}.library-heading>span{width:52px;height:52px;border-radius: var(--scr-radius-lg)}.template-grid{grid-template-columns:1fr}.template-grid article{min-height:300px}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleLibraryPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly templates = MODULE_TEMPLATES;
  readonly project = signal<Project | null>(null);
  readonly modules = signal<ProjectModule[]>([]);
  readonly loading = signal(true);
  readonly busyKey = signal<ModuleTemplateKey | null>(null);
  readonly loadError = signal('');
  readonly error = signal('');
  readonly message = signal('');
  search = '';
  category = '';
  readonly categories = MODULE_CATEGORIES;

  readonly installedCount = computed(() => this.modules().filter(module => !module.isHidden).length);

  constructor(
    route: ActivatedRoute,
    private readonly router: Router,
    private readonly projects: ProjectRepository,
    private readonly moduleService: ProjectModuleService,
    private readonly workspaceState: ProjectWorkspaceStateService,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading.set(true); this.loadError.set('');
    try {
      const workspace = await this.projects.get(this.projectId);
      const modules = await this.moduleService.ensureRuntimeModules(this.projectId, workspace.modules);
      this.project.set(workspace.project); this.modules.set(modules);
    } catch (error) { this.loadError.set(humanError(error)); }
    finally { this.loading.set(false); }
  }

  filteredTemplates(): readonly ModuleTemplateDefinition[] {
    const term = this.search.trim().toLocaleLowerCase('es');
    return this.templates.filter(template => (!this.category || (template.category ?? moduleCategory(template.key)) === this.category)
      && (!term || `${template.name} ${template.description} ${template.initialFields.map(field => field.label).join(' ')}`.toLocaleLowerCase('es').includes(term)));
  }

  existing(template: ModuleTemplateDefinition): ProjectModule | undefined {
    return this.modules().find(module => module.key === template.key || module.templateKey === template.key);
  }

  async add(template: ModuleTemplateDefinition): Promise<void> {
    if (this.busyKey() !== null) return;
    const existing = this.existing(template);
    if (existing && !existing.isHidden) return;
    this.busyKey.set(template.key); this.error.set(''); this.message.set('');
    try {
      if (existing) {
        await this.projects.updateModule(this.projectId, existing.id, { isHidden: false });
        this.workspaceState.notifyModulesChanged();
        this.message.set(uiText("{p0} volvió a estar visible.", {p0: (template.name)}));
      } else {
        await this.moduleService.addFromLibrary(this.projectId, template.key);
        this.message.set(uiText("{p0} fue agregado con su configuración inicial.", {p0: (template.name)}));
      }
      this.modules.set((await this.projects.get(this.projectId)).modules);
    } catch (error) { this.error.set(humanError(error)); }
    finally { this.busyKey.set(null); }
  }

  createCustom(): void { void this.router.navigate(['/projects', this.projectId, 'modules', 'custom']); }
  buttonLabel(template: ModuleTemplateDefinition): string {
    if (this.busyKey() === template.key) return 'Guardando…';
    const existing = this.existing(template);
    if (!existing) return uiText("Agregar al proyecto");
    return existing.isHidden ? 'Restaurar módulo' : 'Agregado';
  }
  engineLabel(template: ModuleTemplateDefinition): string { return ({ ENTITY: 'Entidades', DOCUMENT: 'Escritura', IDEA: 'Ideas', PLOT: 'Trama', TIMELINE: 'Tiempo', MEDIA: 'Visual', MANGA: 'Secuencial', NOTE: 'Referencia manual', CUSTOM_ENTITY: 'Sin adaptador narrativo', TOOL: 'Herramienta existente' } as Record<string, string>)[template.engine] ?? template.engine; }
  viewLabel(template: ModuleTemplateDefinition): string { return template.recommendedView === 'GRID' ? 'Cuadrícula' : 'Lista'; }
  sizeLabel(template: ModuleTemplateDefinition): string { return ({ SMALL: 'pequeñas', MEDIUM: 'medianas', LARGE: 'grandes' } as const)[template.recommendedCardSize]; }
  trackTemplate(_index: number, template: ModuleTemplateDefinition): string { return template.key; }
}
