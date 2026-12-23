import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { ProjectRepository, humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { ProjectModule } from '../../shared/models';
import { EntityStatus, EntityTypeDefinition, NarrativeEntity } from '../entities/entity.models';
import { ProjectModuleService } from './project-module.service';

type ListMode = Extract<EntityStatus, 'ACTIVE' | 'TRASHED'>;

@Component({
  standalone: true,
  imports: [LocalizedDatePipe, CommonModule, DatePipe, ReactiveFormsModule, RouterLink, IonContent, IonSpinner, ScriptoriaIconComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page module-entities">
        <header class="topbar">
          <a class="back-link" [routerLink]="['/projects', projectId]" (click)="releaseFocus()">
            <app-icon name="chevron-left" [size]="19" />  {{ tr('Proyecto') }}
          </a>
          <a class="settings-link" [routerLink]="['/projects', projectId, 'modules', moduleId, 'edit']" *ngIf="module()">
            <app-icon name="settings-2" [size]="18" />  {{ tr('Configurar') }}
          </a>
        </header>

        <div class="center" *ngIf="loadingContext()"><ion-spinner [attr.aria-label]="tr('Cargando módulo')" /></div>
        <p class="error" role="alert" *ngIf="error()">{{ tr(error()) }}</p>

        <ng-container *ngIf="module() as currentModule">
          <section class="module-heading" [style.border-color]="currentModule.color">
            <span class="module-icon" [style.background]="currentModule.color">
              <app-icon [name]="currentModule.icon" [size]="28" />
            </span>
            <div>
              <p class="eyebrow">{{ tr('Módulo dinámico') }}</p>
              <h1>{{ currentModule.name }}</h1>
              <p>{{ currentModule.description || tr('Organiza aquí el contenido de este módulo.') }}</p>
            </div>
            <button type="button" class="primary compact" *ngIf="mode() === 'ACTIVE' && !creating()" (click)="openCreator()">
              <app-icon name="plus" [size]="18" />  {{ tr('Crear') }}
            </button>
          </section>

          <form class="creator" *ngIf="creating()" [formGroup]="createForm" (ngSubmit)="createEntity()">
            <div>
              <p class="eyebrow">{{ tr('Nuevo elemento') }}</p>
              <h2>{{ tr('Crear {p0}', {p0: (singularName().toLocaleLowerCase('es'))}) }}</h2>
            </div>
            <label>
              
              {{ tr('Nombre') }}
              <input formControlName="name" maxlength="120" [placeholder]="tr('Nombre del {p0}', {p0: (singularName().toLocaleLowerCase('es'))})">
            </label>
            <label>
              
              {{ tr('Descripción breve') }}
              <textarea formControlName="summary" maxlength="1000" rows="3" [placeholder]="tr('Una idea clara para reconocerlo después')"></textarea>
            </label>
            <div class="form-actions">
              <button type="button" class="secondary" (click)="closeCreator()">{{ tr('Cancelar') }}</button>
              <button class="primary" [disabled]="createForm.invalid || saving()">
                {{ saving() ? tr('Creando…') : tr('Crear y completar ficha') }}
              </button>
            </div>
          </form>

          <section class="toolbar" *ngIf="!creating()">
            <label class="search-box">
              <app-icon name="search" [size]="19" />
              <span class="sr-only">{{ tr('Buscar') }}</span>
              <input type="search" [value]="search()" (input)="setSearch($event)" [placeholder]="tr('Buscar en {p0}', {p0: (currentModule.name.toLocaleLowerCase('es'))})">
            </label>
            <div class="mode-switch" [attr.aria-label]="tr('Estado de elementos')">
              <button type="button" [class.selected]="mode() === 'ACTIVE'" (click)="setMode('ACTIVE')">{{ tr('Activos') }}</button>
              <button type="button" [class.selected]="mode() === 'TRASHED'" (click)="setMode('TRASHED')">{{ tr('Papelera') }}</button>
            </div>
          </section>

          <div class="center list-loading" *ngIf="loadingList()"><ion-spinner [attr.aria-label]="tr('Cargando elementos')" /></div>

          <section class="empty" *ngIf="!loadingList() && !entities().length && !error()">
            <span class="empty-icon"><app-icon [name]="mode() === 'TRASHED' ? 'trash-2' : currentModule.icon" [size]="30" /></span>
            <h2>{{ mode() === 'TRASHED' ? tr('La papelera está vacía') : tr('Este módulo está listo para empezar') }}</h2>
            <p>{{ mode() === 'TRASHED' ? tr('Los elementos que elimines aparecerán aquí para poder restaurarlos.') : 'Crea tu primer ' + singularName().toLocaleLowerCase('es') + ' y completa sus campos a tu manera.' }}</p>
            <button type="button" class="primary" *ngIf="mode() === 'ACTIVE'" (click)="openCreator()">
              <app-icon name="plus" [size]="18" /> {{ tr('Crear {p0}', {p0: (singularName().toLocaleLowerCase('es'))}) }}</button>
          </section>

          <section
            class="entity-grid"
            [class.list-view]="currentModule.viewMode === 'LIST'"
            [class.cards-small]="currentModule.cardSize === 'SMALL'"
            [class.cards-large]="currentModule.cardSize === 'LARGE'"
            *ngIf="!loadingList() && entities().length"
          >
            <article *ngFor="let entity of entities(); trackBy: trackEntity">
              <a [routerLink]="['/projects', projectId, 'modules', moduleId, 'entities', entity.id]">
                <span class="entity-mark" [style.background]="currentModule.color">{{ entity.name.charAt(0).toLocaleUpperCase('es') }}</span>
                <span class="entity-copy">
                  <small>{{ singularName() }}</small>
                  <strong>{{ entity.name }}</strong>
                  <span *ngIf="entity.subtitle">{{ entity.subtitle }}</span>
                  <p>{{ entity.summary || tr('Sin descripción todavía.') }}</p>
                  <time>{{ tr('Actualizado {p0}', {p0: (entity.updatedAt | scrDate:'mediumDate')}) }}</time>
                </span>
                <app-icon class="favorite" name="star" [size]="18" *ngIf="entity.isFavorite" />
              </a>
              <div class="card-actions">
                <button type="button" *ngIf="mode() === 'ACTIVE'" (click)="toggleFavorite(entity)" [disabled]="busyId() !== ''">
                  <app-icon name="star" [size]="17" /> {{ entity.isFavorite ? tr('Quitar favorito') : tr('Favorito') }}
                </button>
                <button type="button" class="danger-text" *ngIf="mode() === 'ACTIVE'" (click)="trash(entity)" [disabled]="busyId() !== ''">
                  <app-icon name="trash-2" [size]="17" />  {{ tr('Papelera') }}
                </button>
                <button type="button" *ngIf="mode() === 'TRASHED'" (click)="restore(entity)" [disabled]="busyId() !== ''">
                  <app-icon name="undo-2" [size]="17" /> {{ busyId() === entity.id ? tr('Restaurando…') : tr('Restaurar') }}
                </button>
              </div>
            </article>
          </section>

          <button type="button" class="secondary load-more" *ngIf="!loadingList() && hasMore()" (click)="loadMore()" [disabled]="loadingMore()">
            {{ loadingMore() ? tr('Cargando…') : tr('Mostrar más') }}
          </button>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    :host{display:block}.module-entities{max-width:1120px;margin-inline:auto}.topbar{display:flex;justify-content:space-between;align-items:center;gap:12px}.back-link,.settings-link{display:inline-flex;align-items:center;gap:6px;min-height:44px;color:var(--scr-primary-dark)}.module-heading{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:16px;margin:14px 0 24px;padding:20px;border:1px solid var(--scr-border);border-left-width:5px;border-radius: var(--scr-radius-xl);background:var(--scr-surface)}.module-heading h1{margin:.15rem 0 .35rem}.module-heading p:last-child{margin:0;color:var(--scr-muted);line-height: var(--scr-leading-normal)}.module-icon,.empty-icon{display:grid;place-items:center;width:56px;height:56px;border-radius: var(--scr-radius-lg);color:#fff}.compact{width:auto;display:inline-flex;align-items:center;gap:7px;white-space:nowrap}.creator{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:0 0 24px;padding:20px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background:var(--scr-surface)}.creator>div:first-child,.creator label:last-of-type,.creator .form-actions{grid-column:1/-1}.form-actions{display:flex;justify-content:flex-end;gap:10px}.form-actions button{width:auto}.toolbar{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:14px;margin-bottom:18px}.search-box{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:9px;padding:0 13px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface)}.search-box input{min-height:48px;padding-inline:0;border:0;background:transparent}.search-box input:focus{outline:0}.mode-switch{display:flex;gap:6px;padding:4px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);background:var(--scr-surface)}.mode-switch button{min-height:40px;padding:7px 13px;border:0;border-radius: var(--scr-radius-md);background:transparent;color:var(--scr-muted);font-weight: var(--scr-weight-bold)}.mode-switch button.selected{background:var(--scr-surface-soft);color:var(--scr-primary-dark)}.list-loading{min-height:240px}.empty{display:grid;justify-items:center;text-align:center;gap:10px;min-height:330px;align-content:center;padding:28px;border:1px dashed var(--scr-border);border-radius: var(--scr-radius-xl);background:var(--scr-surface)}.empty-icon{background:var(--scr-surface-soft);color:var(--scr-primary-dark)}.empty h2,.empty p{margin:0}.empty p{max-width:580px;color:var(--scr-muted);line-height: var(--scr-leading-normal)}.empty button{width:auto;display:inline-flex;align-items:center;gap:7px;margin-top:5px}.entity-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px}.entity-grid.cards-small:not(.list-view){grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}.entity-grid.cards-large:not(.list-view){grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:18px}.entity-grid article{display:grid;overflow:hidden;border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background:var(--scr-surface)}.entity-grid article>a{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:start;gap:13px;padding:16px;color:var(--ion-text-color)}.entity-grid.cards-small article>a{gap:10px;padding:13px}.entity-grid.cards-large article>a{gap:16px;padding:20px}.entity-mark{display:grid;place-items:center;width:43px;height:43px;border-radius: var(--scr-radius-md);color:#fff;font-weight: var(--scr-weight-bold)}.entity-copy{display:grid;gap:3px;min-width:0}.entity-copy small{color:var(--scr-primary-dark);font-size:var(--scr-type-eyebrow);font-weight:850;letter-spacing:.07em;text-transform:uppercase}.entity-copy strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.entity-copy>span{overflow:hidden;color:var(--scr-muted);font-size:.82rem;text-overflow:ellipsis;white-space:nowrap}.entity-copy p{display:-webkit-box;overflow:hidden;margin:4px 0;color:var(--scr-muted);font-size:.88rem;line-height: var(--scr-leading-snug);-webkit-box-orient:vertical;-webkit-line-clamp:2}.entity-copy time{color:var(--scr-muted);font-size:var(--scr-type-eyebrow)}.favorite{color:#b57922}.card-actions{display:flex;border-top:1px solid var(--scr-border)}.card-actions button{display:inline-flex;flex:1;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:8px;border:0;background:var(--scr-surface-soft);color:var(--scr-primary-dark);font-weight:750}.card-actions button+button{border-left:1px solid var(--scr-border)}.card-actions .danger-text{color:var(--scr-danger,#b4233c)}.list-view{grid-template-columns:1fr}.list-view article>a{grid-template-columns:auto minmax(0,1fr) auto}.load-more{margin:18px 0}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}@media(max-width:650px){.module-heading{grid-template-columns:auto 1fr}.module-heading>button{grid-column:1/-1;width:100%;justify-content:center}.creator{grid-template-columns:1fr}.creator>*{grid-column:1!important}.toolbar{grid-template-columns:1fr}.mode-switch button{flex:1}.entity-grid,.entity-grid.cards-small:not(.list-view),.entity-grid.cards-large:not(.list-view){grid-template-columns:1fr}.form-actions{display:grid;grid-template-columns:1fr 1fr}.form-actions button{width:100%}}@media(max-width:410px){.settings-link{font-size:0}.settings-link app-icon{font-size:initial}.module-heading{padding:16px}.form-actions{grid-template-columns:1fr}}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModuleEntityListPage implements OnInit, OnDestroy {
  readonly tr = uiText;

  readonly projectId: string;
  readonly moduleId: string;
  readonly module = signal<ProjectModule | null>(null);
  readonly entityType = signal<EntityTypeDefinition | null>(null);
  readonly entities = signal<NarrativeEntity[]>([]);
  readonly mode = signal<ListMode>('ACTIVE');
  readonly search = signal('');
  readonly creating = signal(false);
  readonly saving = signal(false);
  readonly loadingContext = signal(true);
  readonly loadingList = signal(false);
  readonly loadingMore = signal(false);
  readonly hasMore = signal(false);
  readonly busyId = signal('');
  readonly error = signal('');
  readonly createForm;
  private page = 0;
  private requestVersion = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor(
    route: ActivatedRoute,
    formBuilder: FormBuilder,
    private readonly projects: ProjectRepository,
    private readonly repository: EntityRepository,
    private readonly router: Router,
    private readonly moduleService: ProjectModuleService,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.moduleId = route.snapshot.paramMap.get('moduleId') ?? '';
    this.createForm = formBuilder.nonNullable.group({
      name: ['', [Validators.required, Validators.maxLength(120)]],
      summary: ['', Validators.maxLength(1000)],
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const workspace = await this.projects.get(this.projectId);
      const modules = await this.moduleService.ensureRuntimeModules(this.projectId, workspace.modules);
      const module = modules.find(candidate => candidate.id === this.moduleId);
      if (!module) throw new Error('El módulo solicitado no existe en este proyecto.');
      if (!module.entityTypeId) throw new Error('Este módulo no usa el motor de entidades dinámicas.');
      const types = await this.repository.listTypes(this.projectId);
      const entityType = types.find(candidate => candidate.id === module.entityTypeId);
      if (!entityType) throw new Error('No se encontró la definición de contenido de este módulo.');
      this.module.set(module);
      this.entityType.set(entityType);
      await this.reload();
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.loadingContext.set(false);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
    this.requestVersion += 1;
  }

  singularName(): string { return this.entityType()?.singularName ?? 'Elemento'; }
  openCreator(): void { this.createForm.reset(); this.creating.set(true); }
  closeCreator(): void { this.createForm.reset(); this.creating.set(false); }

  setSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.requestVersion += 1;
    this.hasMore.set(false);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.reload(), 300);
  }

  setMode(mode: ListMode): void {
    if (this.mode() === mode) return;
    this.mode.set(mode);
    this.closeCreator();
    void this.reload();
  }

  async reload(): Promise<void> {
    const type = this.entityType();
    const module = this.module();
    if (!type || !module?.entityTypeId) return;
    const request = ++this.requestVersion;
    this.loadingList.set(true);
    this.error.set('');
    try {
      const result = await this.repository.list({
        projectId: this.projectId,
        typeKey: type.typeKey,
        search: this.search(),
        page: 0,
        status: this.mode(),
      });
      if (request !== this.requestVersion) return;
      this.page = 0;
      this.entities.set(result.items.filter(entity => entity.entityTypeId === module.entityTypeId));
      this.hasMore.set(result.hasMore);
    } catch (error) {
      if (request === this.requestVersion) this.error.set(humanError(error));
    } finally {
      if (request === this.requestVersion) this.loadingList.set(false);
    }
  }

  async loadMore(): Promise<void> {
    const type = this.entityType();
    const module = this.module();
    if (!type || !module?.entityTypeId || !this.hasMore() || this.loadingMore()) return;
    this.loadingMore.set(true);
    const request = this.requestVersion;
    const nextPage = this.page + 1;
    try {
      const result = await this.repository.list({
        projectId: this.projectId,
        typeKey: type.typeKey,
        search: this.search(),
        page: nextPage,
        status: this.mode(),
      });
      if (request !== this.requestVersion) return;
      this.page = nextPage;
      this.entities.update(items => [
        ...items,
        ...result.items.filter(entity => entity.entityTypeId === module.entityTypeId),
      ]);
      this.hasMore.set(result.hasMore);
    } catch (error) {
      if (request === this.requestVersion) this.error.set(humanError(error));
    } finally {
      this.loadingMore.set(false);
    }
  }

  async createEntity(): Promise<void> {
    this.createForm.markAllAsTouched();
    const type = this.entityType();
    if (this.createForm.invalid || this.saving() || !type) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const value = this.createForm.getRawValue();
      await this.router.navigate(
        ['/projects', this.projectId, 'modules', this.moduleId, 'entities', 'new'],
        { queryParams: { name: value.name.trim(), summary: value.summary.trim() || null } },
      );
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.saving.set(false);
    }
  }

  async toggleFavorite(entity: NarrativeEntity): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(entity.id);
    this.error.set('');
    try {
      const updated = await this.repository.update(this.projectId, entity.id, { isFavorite: !entity.isFavorite });
      this.entities.update(items => items.map(candidate => candidate.id === updated.id ? updated : candidate));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busyId.set('');
    }
  }

  async trash(entity: NarrativeEntity): Promise<void> {
    if (this.busyId() || !confirm(uiText("¿Mover “{p0}” a la papelera? Podrás restaurarlo después.", {p0: (entity.name)}))) return;
    this.busyId.set(entity.id);
    this.error.set('');
    try {
      await this.repository.moveToTrash(this.projectId, entity.id);
      this.entities.update(items => items.filter(candidate => candidate.id !== entity.id));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busyId.set('');
    }
  }

  async restore(entity: NarrativeEntity): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(entity.id);
    this.error.set('');
    try {
      await this.repository.restore(this.projectId, entity.id);
      this.entities.update(items => items.filter(candidate => candidate.id !== entity.id));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.busyId.set('');
    }
  }

  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  trackEntity(_index: number, entity: NarrativeEntity): string { return entity.id; }
}
