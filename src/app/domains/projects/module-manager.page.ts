import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  IonContent,
  IonReorder,
  IonReorderGroup,
  IonSpinner,
  ReorderEndCustomEvent,
} from '@ionic/angular/standalone';
import { ProjectRepository, humanError } from '../../core/services';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { EmptyStateComponent } from '../../shared/design-system/empty-state.component';
import { ProjectWorkspaceStateService } from '../../shared/layout/project-workspace-state.service';
import { ModuleCardSize, ModuleViewMode, Project, ProjectModule } from '../../shared/models';
import { ProjectModuleService } from './project-module.service';

type ModuleSection = 'VISIBLE' | 'HIDDEN';

@Component({
  standalone: true,
  imports: [EmptyStateComponent, 
    CommonModule,
    RouterLink,
    IonContent,
    IonSpinner,
    IonReorderGroup,
    IonReorder,
    ScriptoriaIconComponent,
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="module-manager">
        <header>
          <a [routerLink]="['/projects', projectId]"><app-icon name="chevron-left" [size]="19" />  {{ tr('Proyecto') }}</a>
          <span *ngIf="saving()">{{ tr('Guardando…') }}</span>
        </header>

        <section *ngIf="loading()" class="center"><ion-spinner [attr.aria-label]="tr('Cargando módulos')" /></section>
        <section *ngIf="loadError()" class="empty">
          <app-icon name="alert-triangle" [size]="42" />
          <h1>{{ tr('No pudimos cargar los módulos') }}</h1>
          <p>{{ tr(loadError()) }}</p>
          <button class="secondary compact" type="button" (click)="load()">{{ tr('Reintentar') }}</button>
        </section>

        <ng-container *ngIf="project() as item">
          <section class="page-heading">
            <div>
              <p class="eyebrow">{{ tr('Diseño del estudio') }}</p>
              <h1>{{ tr('Organiza los módulos de {p0}', {p0: (item.title)}) }}</h1>
              <p class="muted">{{ tr('Arrastra, oculta y ajusta cada espacio. Los cambios se guardan en el proyecto.') }}</p>
            </div>
            <div class="heading-actions">
              <a class="secondary compact" [routerLink]="['/projects', projectId, 'modules', 'library']"><app-icon name="library" [size]="18" />  {{ tr('Biblioteca') }}</a>
              <a class="primary compact" [routerLink]="['/projects', projectId, 'modules', 'custom']"><app-icon name="plus" [size]="18" />  {{ tr('Módulo propio') }}</a>
            </div>
          </section>

          <p class="error" *ngIf="actionError()">{{ tr(actionError()) }}</p>
          <p class="success notice" *ngIf="message()">{{ tr(message()) }}</p>

          <nav class="section-tabs" [attr.aria-label]="tr('Estado de módulos')">
            <button type="button" [class.active]="section() === 'VISIBLE'" (click)="section.set('VISIBLE')">
              <app-icon name="layout-dashboard" [size]="18" />  {{ tr('Activos') }} <span>{{ visibleModules().length }}</span>
            </button>
            <button type="button" [class.active]="section() === 'HIDDEN'" (click)="section.set('HIDDEN')">
              <app-icon name="eye-off" [size]="18" />  {{ tr('Ocultos') }} <span>{{ hiddenModules().length }}</span>
            </button>
          </nav>

          <section *ngIf="section() === 'VISIBLE'" class="module-section">
            <div class="section-copy">
              <div><h2>{{ tr('Módulos activos') }}</h2><p>{{ tr('Usa el asa para cambiar su orden.') }}</p></div>
              <button class="text-button restore-default" type="button" [disabled]="saving()" (click)="restoreDefault()"><app-icon name="rotate-ccw" [size]="18" />  {{ tr('Restaurar diseño predeterminado') }}</button>
            </div>

            <ion-reorder-group [disabled]="saving()" (ionReorderEnd)="reorder($event)">
              <article *ngFor="let module of visibleModules(); trackBy: trackModule" class="module-row" [style.--module-color]="module.color">
                <ion-reorder slot="start" class="drag-handle" [attr.aria-label]="tr('Arrastrar para reordenar')"><app-icon name="grip-vertical" [size]="22" /></ion-reorder>
                <span class="module-icon"><app-icon [name]="module.icon" [size]="24" /></span>
                <div class="module-copy">
                  <div class="module-title"><strong>{{ module.name }}</strong><span *ngIf="module.isCustom">{{ tr('Personalizado') }}</span><app-icon *ngIf="module.isFavorite" name="pin" [size]="15" /></div>
                  <p>{{ module.description || tr('Espacio de trabajo del proyecto.') }}</p>
                  <small *ngIf="module.config['category']">{{ module.config['category'] }}</small>
                  <small *ngIf="module.config['narrativeIntegration'] === 'UNINTEGRATED'">{{ tr('Manual · sin adaptador narrativo automático') }}</small>
                  <div class="module-preferences">
                    <div class="choice-group" [attr.aria-label]="tr('Vista del módulo')">
                      <button type="button" [title]="tr('Vista de cuadrícula')" [class.selected]="module.viewMode === 'GRID'" [disabled]="isBusy(module)" (click)="setView(module, 'GRID')"><app-icon name="layout-grid" [size]="17" /></button>
                      <button type="button" [title]="tr('Vista de lista')" [class.selected]="module.viewMode === 'LIST'" [disabled]="isBusy(module)" (click)="setView(module, 'LIST')"><app-icon name="layout-list" [size]="17" /></button>
                    </div>
                    <div class="choice-group size-group" [attr.aria-label]="tr('Tamaño de tarjetas')">
                      <button type="button" [class.selected]="module.cardSize === 'SMALL'" [disabled]="isBusy(module)" (click)="setCardSize(module, 'SMALL')">S</button>
                      <button type="button" [class.selected]="module.cardSize === 'MEDIUM'" [disabled]="isBusy(module)" (click)="setCardSize(module, 'MEDIUM')">M</button>
                      <button type="button" [class.selected]="module.cardSize === 'LARGE'" [disabled]="isBusy(module)" (click)="setCardSize(module, 'LARGE')">L</button>
                    </div>
                  </div>
                </div>
                <div class="module-actions">
                  <button type="button" [disabled]="isBusy(module)" (click)="toggleFavorite(module)" [attr.aria-label]="module.isFavorite ? tr('Desfijar módulo') : tr('Fijar módulo')" [title]="module.isFavorite ? tr('Desfijar') : tr('Fijar')"><app-icon [name]="module.isFavorite ? 'pin' : 'bookmark'" [size]="18" /></button>
                  <a [routerLink]="['/projects', projectId, 'modules', module.id, 'edit']" [attr.aria-label]="tr('Editar módulo')" [title]="tr('Editar')"><app-icon name="pen-line" [size]="18" /></a>
                  <button type="button" [disabled]="isBusy(module)" (click)="duplicate(module)" [attr.aria-label]="tr('Duplicar módulo')" [title]="tr('Duplicar')"><app-icon name="copy" [size]="18" /></button>
                  <button type="button" [disabled]="isBusy(module)" (click)="hide(module)" [attr.aria-label]="tr('Ocultar módulo')" [title]="tr('Ocultar')"><app-icon name="eye-off" [size]="18" /></button>
                  <button *ngIf="module.isCustom" class="danger-action" type="button" [disabled]="isBusy(module)" (click)="deleteCustom(module)" [attr.aria-label]="tr('Eliminar módulo personalizado')" [title]="tr('Eliminar')"><app-icon name="trash-2" [size]="18" /></button>
                </div>
              </article>
            </ion-reorder-group>

            <app-empty-state
              *ngIf="!visibleModules().length"
              [heading]="tr('Tu estudio no tiene módulos visibles')"
              [message]="tr('Restaura uno oculto o elige una estructura desde la biblioteca.')"
              icon="blocks"
              [actionLabel]="tr('Abrir biblioteca')"
              [actionRoute]="['/projects', projectId, 'modules', 'library']"
            />
          </section>

          <section *ngIf="section() === 'HIDDEN'" class="module-section">
            <div class="section-copy"><div><h2>{{ tr('Módulos ocultos') }}</h2><p>{{ tr('Conservan todos sus datos y pueden volver al proyecto cuando quieras.') }}</p></div></div>
            <div class="hidden-list" *ngIf="hiddenModules().length; else noHidden">
              <article *ngFor="let module of hiddenModules(); trackBy: trackModule" class="module-row hidden-row" [style.--module-color]="module.color">
                <span class="module-icon"><app-icon [name]="module.icon" [size]="24" /></span>
                <div class="module-copy"><div class="module-title"><strong>{{ module.name }}</strong><span *ngIf="module.isCustom">{{ tr('Personalizado') }}</span></div><p>{{ module.description || tr('El contenido permanece guardado.') }}</p></div>
                <div class="module-actions">
                  <button class="restore-action" type="button" [disabled]="isBusy(module)" (click)="restore(module)"><app-icon name="archive-restore" [size]="18" />  {{ tr('Restaurar') }}</button>
                  <a [routerLink]="['/projects', projectId, 'modules', module.id, 'edit']" [attr.aria-label]="tr('Editar módulo')"><app-icon name="pen-line" [size]="18" /></a>
                  <button *ngIf="module.isCustom" class="danger-action" type="button" [disabled]="isBusy(module)" (click)="deleteCustom(module)" [attr.aria-label]="tr('Eliminar módulo personalizado')"><app-icon name="trash-2" [size]="18" /></button>
                </div>
              </article>
            </div>
            <ng-template #noHidden>
              <app-empty-state
                [heading]="tr('No hay módulos ocultos')"
                [message]="tr('Todos tus espacios están disponibles en el proyecto.')"
                icon="check"
                [compact]="true"
              />
            </ng-template>
          </section>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    .module-manager{width:min(1040px,100%);margin:auto;padding:max(20px,env(safe-area-inset-top)) clamp(14px,4vw,32px) max(54px,env(safe-area-inset-bottom))}.module-manager>header,.module-manager>header a,.page-heading,.heading-actions,.section-tabs,.section-tabs button,.section-copy,.restore-default,.module-row,.module-title,.module-preferences,.choice-group,.module-actions,.module-actions button,.module-actions a{display:flex;align-items:center}.module-manager>header{justify-content:space-between}.module-manager>header a{gap:5px;font-weight: var(--scr-weight-bold)}.module-manager>header span{font-size:.76rem;color:var(--scr-muted)}.page-heading{justify-content:space-between;gap:24px;margin:42px 0 28px}.page-heading h1{max-width:700px}.page-heading p{margin:.25rem 0}.heading-actions{gap:9px;flex-wrap:wrap}.heading-actions a{width:auto;display:flex;align-items:center;gap:7px;white-space:nowrap}.notice{padding:12px 14px;border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--scr-success) 9%,var(--scr-surface))}
    .section-tabs{gap:7px;border-bottom:1px solid var(--scr-border);margin-bottom:22px}.section-tabs button{gap:7px;min-height:48px;padding:0 14px;border:0;border-bottom:3px solid transparent;background:transparent;color:var(--scr-muted);font-weight: var(--scr-weight-bold)}.section-tabs button.active{border-bottom-color:var(--scr-primary);color:var(--ion-text-color)}.section-tabs span{min-width:24px;padding:3px 7px;border-radius:999px;background:var(--scr-surface-soft);font-size:.7rem}.section-copy{justify-content:space-between;gap:15px;margin-bottom:13px}.section-copy h2,.section-copy p{margin:0}.section-copy p{color:var(--scr-muted);font-size:.84rem}.restore-default{width:auto;gap:7px;white-space:nowrap}
    ion-reorder-group,.hidden-list{display:grid;gap:10px}.module-row{--module-color:var(--scr-primary);gap:13px;padding:13px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background:var(--scr-surface);box-shadow:var(--scr-shadow)}.drag-handle{color:var(--scr-muted);cursor:grab}.module-icon{width:50px;height:50px;display:grid;place-items:center;flex:none;border-radius: var(--scr-radius-lg);background:color-mix(in srgb,var(--module-color) 13%,var(--scr-surface-soft));color:var(--module-color)}.module-copy{display:grid;gap:5px;min-width:0;flex:1}.module-title{gap:7px}.module-title strong{font: 700 1.04rem var(--scr-font-editorial),serif}.module-title>span{padding:3px 7px;border-radius:999px;background:var(--scr-surface-soft);color:var(--scr-muted);font-size:var(--scr-type-nano);text-transform:uppercase;letter-spacing:.05em}.module-title app-icon{color:var(--module-color)}.module-copy p{margin:0;color:var(--scr-muted);font-size:.78rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.module-preferences{gap:9px;margin-top:3px}.choice-group{border:1px solid var(--scr-border);border-radius: var(--scr-radius-sm);overflow:hidden}.choice-group button{min-width:36px;min-height:31px;padding:5px 8px;border:0;border-right:1px solid var(--scr-border);background:var(--scr-surface);color:var(--scr-muted);font-size:.7rem;font-weight: var(--scr-weight-bold)}.choice-group button:last-child{border-right:0}.choice-group button.selected{background:color-mix(in srgb,var(--module-color) 12%,var(--scr-surface));color:var(--module-color)}.module-actions{gap:5px;flex-wrap:wrap;justify-content:flex-end}.module-actions button,.module-actions a{min-width:40px;width:auto;min-height:40px;justify-content:center;padding:8px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-md);background:var(--scr-surface-soft);color:var(--ion-text-color)}.module-actions .danger-action{color:var(--scr-danger)}.module-actions .restore-action{gap:6px;padding-inline:12px;color:var(--scr-primary-dark);font-weight: var(--scr-weight-bold)}.hidden-row{opacity:.82}.empty-state{min-height:290px;display:grid;place-content:center;justify-items:center;text-align:center;padding:28px;border:1px dashed var(--scr-border);border-radius: var(--scr-radius-xl);color:var(--scr-muted)}.empty-state h2{margin:12px 0 2px;color:var(--ion-text-color)}.empty-state p{margin:0 0 18px}.empty-state a{width:auto}
    @media(max-width:760px){.page-heading,.section-copy{align-items:flex-start;flex-direction:column}.heading-actions,.heading-actions a{width:100%}.heading-actions a{justify-content:center}.restore-default{white-space:normal}.module-row{align-items:flex-start;flex-wrap:wrap}.module-copy{width:calc(100% - 105px)}.module-actions{width:100%;padding-left:43px;justify-content:flex-start}.module-preferences{flex-wrap:wrap}.hidden-row .module-copy{width:calc(100% - 66px)}.hidden-row .module-actions{padding-left:63px}}
    @media(max-width:420px){.module-copy{width:calc(100% - 92px)}.module-actions{padding-left:0}.section-tabs button{padding-inline:9px}.module-copy p{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.module-actions button,.module-actions a{flex:1}.module-actions .danger-action{flex:0 0 42px}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleManagerPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly project = signal<Project | null>(null);
  readonly modules = signal<ProjectModule[]>([]);
  readonly visibleModules = computed(() => this.modules().filter(module => !module.isHidden));
  readonly hiddenModules = computed(() => this.modules().filter(module => module.isHidden));
  readonly section = signal<ModuleSection>('VISIBLE');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly busyModuleId = signal<string | null>(null);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly message = signal('');

  constructor(
    route: ActivatedRoute,
    private readonly projects: ProjectRepository,
    private readonly moduleService: ProjectModuleService,
    private readonly workspaceState: ProjectWorkspaceStateService,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
  }

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const workspace = await this.projects.get(this.projectId);
      this.project.set(workspace.project);
      this.modules.set(await this.moduleService.ensureRuntimeModules(this.projectId, workspace.modules));
    } catch (error) {
      this.loadError.set(humanError(error));
    } finally {
      this.loading.set(false);
    }
  }

  async reorder(event: ReorderEndCustomEvent): Promise<void> {
    const { from, to } = event.detail;
    if (from === to) { event.detail.complete(true); return; }
    const fullOrder = [...this.modules()];
    const visiblePositions = fullOrder.map((module, index) => module.isHidden ? -1 : index).filter(index => index >= 0);
    const reorderedVisible = this.visibleModules();
    const [moved] = reorderedVisible.splice(from, 1);
    if (!moved || to < 0 || to >= reorderedVisible.length + 1) { event.detail.complete(false); return; }
    reorderedVisible.splice(to, 0, moved);
    visiblePositions.forEach((fullIndex, index) => { fullOrder[fullIndex] = reorderedVisible[index]; });
    event.detail.complete(true);
    this.saving.set(true);
    this.actionError.set('');
    try {
      this.modules.set(await this.projects.reorderModules(this.projectId, fullOrder.map(module => module.id)));
      this.workspaceState.notifyModulesChanged();
      this.flash('Orden de módulos guardado.');
    } catch (error) {
      this.actionError.set(humanError(error));
      await this.reloadModules();
    } finally {
      this.saving.set(false);
    }
  }

  async hide(module: ProjectModule): Promise<void> { await this.updateModule(module, { isHidden: true }, `${module.name} quedó oculto sin perder datos.`); }
  async restore(module: ProjectModule): Promise<void> { await this.updateModule(module, { isHidden: false }, `${module.name} volvió al proyecto.`); }
  async toggleFavorite(module: ProjectModule): Promise<void> { await this.updateModule(module, { isFavorite: !module.isFavorite }, module.isFavorite ? `${module.name} dejó de estar fijado.` : `${module.name} quedó fijado.`); }
  async setView(module: ProjectModule, viewMode: ModuleViewMode): Promise<void> { if (module.viewMode !== viewMode) await this.updateModule(module, { viewMode }, `Vista de ${module.name} actualizada.`); }
  async setCardSize(module: ProjectModule, cardSize: ModuleCardSize): Promise<void> { if (module.cardSize !== cardSize) await this.updateModule(module, { cardSize }, `Tamaño de tarjetas actualizado.`); }

  async duplicate(module: ProjectModule): Promise<void> {
    if (this.isBusy(module)) return;
    this.busyModuleId.set(module.id); this.actionError.set(''); this.message.set('');
    try {
      const created = await this.moduleService.duplicate(this.projectId, module);
      await this.reloadModules();
      this.flash(created.config['sharedContent'] === true
        ? `${created.name} fue creado como una vista adicional del mismo contenido.`
        : `${created.name} fue creado con una copia independiente de sus campos.`);
    } catch (error) { this.actionError.set(humanError(error)); }
    finally { this.busyModuleId.set(null); }
  }

  async deleteCustom(module: ProjectModule): Promise<void> {
    if (!module.isCustom || this.isBusy(module)) return;
    const confirmation = prompt(uiText("Esta acción elimina definitivamente “{p0}” y sus elementos. Escribe ELIMINAR MÓDULO para continuar.", {p0: (module.name)}));
    if (confirmation !== 'ELIMINAR MÓDULO') {
      if (confirmation !== null) this.actionError.set(uiText("La frase de confirmación no coincide. No se eliminó nada."));
      return;
    }
    this.busyModuleId.set(module.id); this.actionError.set(''); this.message.set('');
    try {
      await this.moduleService.deleteCustom(this.projectId, module.id);
      await this.reloadModules();
      this.flash(`${module.name} fue eliminado definitivamente.`);
    } catch (error) { this.actionError.set(humanError(error)); }
    finally { this.busyModuleId.set(null); }
  }

  async restoreDefault(): Promise<void> {
    const project = this.project();
    if (!project || this.saving() || !confirm(uiText("Se restaurarán nombres, iconos, colores, orden y visibilidad de la plantilla actual. Los módulos personalizados y el contenido se conservarán. ¿Continuar?"))) return;
    this.saving.set(true); this.actionError.set(''); this.message.set('');
    try {
      this.modules.set(await this.moduleService.restoreDefault(project, this.modules()));
      this.flash('El diseño predeterminado fue restaurado sin borrar contenido.');
    } catch (error) { this.actionError.set(humanError(error)); }
    finally { this.saving.set(false); }
  }

  isBusy(_module: ProjectModule): boolean { return this.saving() || this.busyModuleId() !== null; }
  trackModule(_index: number, module: ProjectModule): string { return module.id; }

  private async updateModule(module: ProjectModule, changes: Parameters<ProjectRepository['updateModule']>[2], success: string): Promise<void> {
    if (this.isBusy(module)) return;
    this.busyModuleId.set(module.id); this.actionError.set(''); this.message.set('');
    try {
      const updated = await this.projects.updateModule(this.projectId, module.id, changes);
      this.modules.update(items => items.map(item => item.id === updated.id ? updated : item));
      this.workspaceState.notifyModulesChanged();
      this.flash(success);
    } catch (error) { this.actionError.set(humanError(error)); }
    finally { this.busyModuleId.set(null); }
  }

  private async reloadModules(): Promise<void> { this.modules.set((await this.projects.get(this.projectId)).modules); }
  private flash(message: string): void { this.message.set(message); setTimeout(() => { if (this.message() === message) this.message.set(''); }, 3200); }
}
