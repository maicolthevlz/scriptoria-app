import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import {ContextualRewardsComponent} from '../monetization/contextual-rewards.component';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { debounceTime } from 'rxjs';
import { ProjectRepository, humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { MediaRepository } from '../../data/repositories/media.repository';
import { CollapsibleCharacterSectionComponent } from '../../shared/components/collapsible-character-section.component';
import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { NarrativeBacklinksComponent } from '../project-context/narrative-backlinks.component';
import { ResponsiveImageComponent } from '../../shared/components/responsive-image.component';
import { VisualAssetComponent } from '../../shared/components/visual-asset.component';
import { NarrativeEntity, formatAliases, parseAliases } from '../entities/entity.models';
import { CharacterExportService } from './character-export.service';
import { CHARACTER_PROFILE_SECTIONS, CharacterProfileSection } from './character-profile.catalog';
import { visibleSections } from './character-sections';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { NarrativeInspectorComponent } from '../story-compiler/narrative-inspector.component';
import { StoryCompilerService } from '../story-compiler/story-compiler.service';
import { StoryCompilerSourceRepository } from '../../data/repositories/story-compiler-source.repository';
import { StoryCompilerRepository } from '../../data/repositories/story-compiler.repository';
import { SupabaseStoryCompilerSourceRepository } from '../../data/supabase/supabase-story-compiler-source.repository';
import { SupabaseStoryCompilerRepository } from '../../data/supabase/supabase-story-compiler.repository';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

@Component({
  standalone: true,
  imports: [LocalizedDatePipe, ContextualRewardsComponent, AdvancedSectionComponent, CommonModule, DatePipe, ReactiveFormsModule, RouterLink, IonContent, IonSpinner, CollapsibleCharacterSectionComponent, ScriptoriaIconComponent, ResponsiveImageComponent, VisualAssetComponent, NarrativeBacklinksComponent, NarrativeInspectorComponent],
  providers: [
    StoryCompilerService,
    { provide: StoryCompilerSourceRepository, useClass: SupabaseStoryCompilerSourceRepository },
    { provide: StoryCompilerRepository, useClass: SupabaseStoryCompilerRepository },
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page character-detail-page" data-scr-motion-page="dossier">
        <header data-scr-motion-node="metadata">
          <nav class="dossier-crumbs" [attr.aria-label]="tr('Ubicación')">
            <a [routerLink]="['/projects', projectId]">{{ tr('Proyecto') }}</a><span aria-hidden="true">/</span>
            <a [routerLink]="['/projects', projectId, 'characters']">{{ tr('Personajes') }}</a>
            <span *ngIf="entity() as current" aria-current="page">/ {{ current.name }}</span>
          </nav>
          <button class="text-button favorite-toggle" (click)="toggleFavorite()" *ngIf="entity() && entity()!.status !== 'TRASHED'">
            <app-icon name="star" [size]="17" />
            {{entity()!.isFavorite ? tr('Favorito') : tr('Marcar favorito')}}
          </button>
        </header>
        <div class="center" *ngIf="loading()"><ion-spinner [attr.aria-label]="tr('Cargando personaje')" /></div>
        <p class="error" role="alert" *ngIf="error()">{{tr(error())}}</p>
        <section *ngIf="entity() as character" class="character-dossier-shell" data-scr-motion-node="panel">
          <app-visual-asset class="character-dossier-atmosphere" assetKey="characterDossierAtmosphere" />
          <div class="character-heading"><span class="entity-avatar large" data-scr-motion-node="portrait" [style.view-transition-name]="'portrait-' + character.id"><button type="button" class="portrait-pick" [disabled]="portraitBusy()" (click)="portraitInput.click()" [attr.aria-label]="coverUrl() ? 'Cambiar la foto de ' + character.name : 'Poner una foto a ' + character.name"><span>{{ portraitBusy() ? tr('Subiendo…') : coverUrl() ? tr('Cambiar foto') : tr('Poner foto') }}</span></button><input [attr.aria-label]="tr('Foto del personaje')" #portraitInput type="file" accept="image/*" class="scr-visually-hidden" (change)="choosePortrait($event)" /><app-responsive-image *ngIf="coverUrl(); else initial" [src]="coverUrl()" [alt]="tr('Imagen principal de {p0}', {p0: (character.name)})" [width]="160" [height]="160"><app-visual-asset class="avatar-fallback-art" assetKey="characterPortraitFallback" /><span class="avatar-initial">{{character.name.charAt(0)}}</span></app-responsive-image><ng-template #initial><app-visual-asset class="avatar-fallback-art" assetKey="characterPortraitFallback" /><span class="avatar-initial">{{character.name.charAt(0)}}</span></ng-template></span><div data-scr-motion-node="heading"><p class="eyebrow">{{ tr('Personaje') }}</p><h1 [style.view-transition-name]="'character-title-' + character.id">{{character.name}}</h1><p class="muted" *ngIf="character.subtitle">{{character.subtitle}}</p><small class="muted">{{ tr('Editado {p0}', {p0: (character.updatedAt | scrDate:'medium')}) }}</small></div></div>

          <div class="trash-notice" *ngIf="character.status === 'TRASHED'">
            <h2>{{ tr('Este personaje está en la papelera') }}</h2><p>{{ tr('Puedes restaurarlo con todo su perfil, relaciones y galería.') }}</p>
            <button class="primary" type="button" (click)="restore()" [disabled]="restoring()">{{restoring() ? tr('Restaurando…') : tr('Restaurar personaje')}}</button>
          </div>

          <ng-container *ngIf="character.status !== 'TRASHED'">
            <nav class="profile-tabs" [attr.aria-label]="tr('Secciones del personaje')">
              <a class="selected" [routerLink]="['/projects', projectId, 'characters', entityId]">{{ tr('Perfil') }}</a>
              <a [routerLink]="['/projects', projectId, 'characters', entityId, 'media']">{{ tr('Galería') }}</a>
              <a [routerLink]="['/projects', projectId, 'characters', entityId, 'relationships']">{{ tr('Relaciones') }}</a>
<scr-advanced-section [label]="tr('Arco y campos personalizados')">              <a [routerLink]="['/projects', projectId, 'characters', entityId, 'narrative']">{{ tr('Arco') }}</a>
              <a [routerLink]="['/projects', projectId, 'characters', entityId, 'fields']">{{ tr('Campos') }}</a>
</scr-advanced-section>            </nav>
            <nav class="related-actions" [attr.aria-label]="tr('Accesos relacionados')">
              <a [routerLink]="['/projects', projectId, 'search']" [queryParams]="{ q: character.name }">
                <app-icon name="search" [size]="15" />  {{ tr('Ver menciones en capítulos') }}
              </a>
              <a [routerLink]="['/projects', projectId, 'documents']">
                <app-icon name="book-open" [size]="15" />  {{ tr('Continuar escribiendo') }}
              </a>
            </nav>
            <form [formGroup]="form" (ngSubmit)="saveBasic()" class="basic-profile">
              <details open>
                <summary><span><strong>{{ tr('Perfil básico') }}</strong><small>{{ tr('Lo esencial para reconocerlo.') }}</small></span><span class="save-state" [class.error-text]="basicState() === 'error'">{{basicStateLabel()}}</span></summary>
                <div class="section-fields">
                  <label>{{ tr('Nombre') }}<input formControlName="name" maxlength="120"></label>
                  <label>{{ tr('Rol') }}<input formControlName="subtitle" maxlength="160"></label>
                  <scr-advanced-section [label]="tr('Otros nombres')"><label>
                    
                    {{ tr('Otros nombres') }}
                    <input formControlName="aliases" maxlength="400" [placeholder]="tr('Roiz, la capitana, el comandante')">
                    <small>{{ tr('Separados por comas. Sirven para reconocerlo cuando escribes o dictas: sin esto, la revisión de continuidad solo lo ve por su nombre completo.') }}</small>
                  </label></scr-advanced-section>
                  <label>{{ tr('Descripción breve') }}<textarea formControlName="summary" maxlength="1000" rows="5"></textarea></label>
                  <button class="secondary" [disabled]="form.invalid || saving()">{{saving() ? tr('Guardando…') : tr('Guardar ahora')}}</button>
                </div>
              </details>
            </form>
            <div class="profile-sections" data-scr-motion-node="panel">
              <app-collapsible-character-section *ngFor="let section of sections()" [section]="section" [values]="sectionValues(section.key)" [saveState]="sectionState(section.key)" (saveSection)="saveSection(section.key, $event)" />
            </div>
            <scr-advanced-section [label]="tr('Relaciones y continuidad')" #narrative>
@defer (when narrative.expanded()) {
            <app-narrative-backlinks class="dossier-backlinks" [projectId]="projectId" [entityId]="entityId" />

            <app-narrative-inspector
              [projectId]="projectId"
              [characterId]="entityId"
              [characterName]="character.name"
            />

            }</scr-advanced-section><details class="export-card">
              <summary><span><strong>{{ tr('Exportar personaje') }}</strong><small>{{ tr('Descarga una copia que siempre te pertenece.') }}</small></span></summary>
              <div class="export-actions"><button type="button" class="secondary" (click)="exportJson()" [disabled]="exporting()">JSON</button><button type="button" class="secondary" (click)="exportPdf()" [disabled]="exporting()">PDF</button></div>
            </details>
            <button type="button" class="danger-button" (click)="trash()">{{ tr('Mover a la papelera') }}</button>
          </ng-container>
        </section>
      </div>
    <app-contextual-rewards [categories]="['PROFILE_FRAME', 'BADGE']" />
</ion-content>
  `,
  styles: [`
    .dossier-backlinks { display: block; margin: 22px 0; }
    .dossier-crumbs,.related-actions{display:flex;align-items:center;gap:8px;min-width:0;overflow-x:auto;white-space:nowrap}.dossier-crumbs{margin-right:auto;color:var(--scr-text-muted);font-size:var(--scr-type-micro)}.dossier-crumbs a{color:var(--scr-text-secondary)}.related-actions{margin:0 0 18px}.related-actions a{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:8px 12px;border:1px solid var(--scr-border);border-radius:999px;background:var(--scr-surface);color:var(--scr-text-secondary);font-size:var(--scr-type-micro);text-decoration:none}.related-actions a:hover{border-color:var(--scr-accent);color:var(--scr-text-primary)}

    /* El botón cubre el retrato entero y solo se lee al pasar por encima o al
       enfocarlo con el teclado: la cara es lo que importa, no el botón. */
    .portrait-pick {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: grid;
      place-items: end center;
      padding-bottom: 8px;
      border: 0;
      background: transparent;
      color: #fff;
      cursor: pointer;
    }

    .portrait-pick span {
      padding: 4px 10px;
      border-radius: var(--scr-radius-pill, 999px);
      background: rgba(0, 0, 0, .62);
      font-size: var(--scr-type-nano);
      opacity: 0;
      transition: opacity .18s ease;
    }

    .portrait-pick:hover span,
    .portrait-pick:focus-visible span { opacity: 1; }

    /* Sin foto se ve siempre: es la invitación a ponerla. */
    .entity-avatar:not(:has(img)) .portrait-pick span { opacity: 1; }

    .portrait-pick[disabled] { cursor: progress; }
    .portrait-pick[disabled] span { opacity: 1; }

    .favorite-toggle{display:inline-flex;align-items:center;gap:7px}.favorite-toggle app-icon{color:var(--scr-gold)}.character-dossier-shell{position:relative;isolation:isolate;overflow:hidden;padding:clamp(18px,3vw,30px);border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);background:linear-gradient(105deg,var(--scr-surface) 36%,color-mix(in srgb,var(--scr-surface) 76%,transparent) 100%)}.character-dossier-shell>:not(.character-dossier-atmosphere){position:relative;z-index:1}.character-dossier-atmosphere{z-index:-1;opacity:.15;filter:saturate(.68) contrast(.9);mask-image:linear-gradient(90deg,transparent 0%,black 38%,black 100%)}.profile-tabs a{border:1px solid var(--scr-border);background:var(--scr-surface);color:var(--ion-text-color);border-radius:999px;padding:10px 16px;min-height:44px;display:grid;place-items:center;white-space:nowrap}.entity-avatar{position:relative;overflow:hidden}.entity-avatar img{width:100%;height:100%;object-fit:cover}.avatar-fallback-art{opacity:.62;filter:saturate(.72) contrast(.9)}.avatar-initial{position:relative;z-index:1;text-shadow:0 2px 12px rgba(0,0,0,.8)}.trash-notice{padding:20px;background:var(--scr-surface);border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl)}.trash-notice h2{margin-top:0}.export-card{margin:14px 0}.export-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding-top:16px}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CharacterDetailPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly entityId: string;
  /**
   * Solo las secciones encendidas en esta obra.
   *
   * Siete secciones y cien campos son lo justo para una novela coral y un
   * muro para un cancionero. Lo que sobra se apaga desde «Campos».
   */
  readonly sections = signal<readonly CharacterProfileSection[]>(CHARACTER_PROFILE_SECTIONS);
  readonly entity = signal<NarrativeEntity | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly restoring = signal(false);
  readonly exporting = signal(false);
  readonly coverUrl = signal('');
  readonly portraitBusy = signal(false);
  readonly error = signal('');
  readonly basicState = signal<SaveState>('idle');
  readonly form;
  private readonly saveStates = signal<Record<string, SaveState>>({});
  private initialized = false;
  private basicSaveQueued = false;

  constructor(route: ActivatedRoute, fb: FormBuilder, destroyRef: DestroyRef, private readonly repository: EntityRepository, private readonly projects: ProjectRepository, private readonly mediaRepository: MediaRepository, private readonly router: Router, private readonly exportService: CharacterExportService, private readonly motion: ScriptoriaMotionService) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.entityId = route.snapshot.paramMap.get('entityId') ?? '';
    this.form = fb.nonNullable.group({ name: ['', [Validators.required, Validators.maxLength(120)]], aliases: ['', (control: AbstractControl) => control.value === formatAliases(this.entity()?.aliases) ? null : Validators.maxLength(400)(control)], subtitle: ['', Validators.maxLength(160)], summary: ['', Validators.maxLength(1000)] });
    this.form.valueChanges.pipe(debounceTime(900), takeUntilDestroyed(destroyRef)).subscribe(() => { if (this.initialized) void this.saveBasic(); });
  }

  /**
   * Una foto en un toque, desde la propia ficha.
   *
   * La galería siempre estuvo ahí, pero a tres pantallas de distancia: había
   * que entrar en Galería, subir, volver y marcar «usar de portada». Nadie lo
   * hacía, y por eso el listado de personajes era una cuadrícula de iniciales.
   *
   * Aquí se sube y **se marca como portada en el mismo paso**, que es lo que
   * hace que la cara aparezca también en el listado sin tocar nada más.
   */
  async choosePortrait(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Se limpia en el acto para que elegir la misma foto dos veces vuelva a
    // disparar el evento.
    input.value = '';
    const character = this.entity();
    if (!file || !character || this.portraitBusy()) return;

    this.portraitBusy.set(true);
    this.error.set('');
    try {
      const asset = await this.mediaRepository.upload({
        projectId: this.projectId,
        entityId: this.entityId,
        file,
        title: character.name,
        category: 'PROFILE',
        altText: `Retrato de ${character.name}`,
      });
      await this.mediaRepository.setCover(this.projectId, this.entityId, asset.id);
      this.entity.set({ ...character, coverMediaId: asset.id });
      // La URL firmada la da el listado, no la subida: se relee para pintar
      // la cara sin esperar a una recarga de la página.
      const assets = await this.mediaRepository.list({ projectId: this.projectId, entityId: this.entityId });
      this.coverUrl.set(assets.find(item => item.id === asset.id)?.signedUrl ?? '');
      this.motion.avatarChanged(document.querySelector<HTMLElement>('[data-scr-motion-node="portrait"]'));
    } catch (error) {
      this.error.set(humanError(error));
    } finally {
      this.portraitBusy.set(false);
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      const entity = await this.repository.get(this.projectId, this.entityId, { typeKey: 'CHARACTER' });
      this.entity.set(entity); this.form.setValue({ name: entity.name, aliases: formatAliases(entity.aliases), subtitle: entity.subtitle ?? '', summary: entity.summary ?? '' }, { emitEvent: false });
      if (entity.coverMediaId) { const assets = await this.mediaRepository.list({ projectId: this.projectId, entityId: this.entityId }); this.coverUrl.set(assets.find(asset => asset.id === entity.coverMediaId)?.signedUrl ?? ''); }
      // La configuración de la obra, después del personaje: si falla, la
      // ficha se enseña entera antes que no enseñarse.
      const config = await this.projects.readConfig(this.projectId).catch(() => null);
      this.sections.set(visibleSections(CHARACTER_PROFILE_SECTIONS, config));
      this.initialized = true;
    } catch (error) { this.error.set(humanError(error)); }
    finally {
      this.loading.set(false);
      this.motion.refreshActivePage();
    }
  }

  sectionValues(key: string): Record<string, unknown> { const value = this.entity()?.data[key]; return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
  sectionState(key: string): SaveState { return this.saveStates()[key] ?? 'idle'; }

  async saveBasic(): Promise<void> {
    if (this.form.invalid) return;
    if (this.saving()) { this.basicSaveQueued = true; return; }
    this.saving.set(true); this.basicState.set('saving'); this.error.set('');
    try { const { aliases, ...basics } = this.form.getRawValue();
      const aliasChanges = aliases === formatAliases(this.entity()?.aliases) ? {} : { aliases: parseAliases(aliases) };
      this.entity.set(await this.repository.update(this.projectId, this.entityId, { ...basics, ...aliasChanges })); this.basicState.set('saved'); this.form.markAsPristine(); }
    catch (error) { this.error.set(humanError(error)); this.basicState.set('error'); }
    finally {
      this.saving.set(false);
      if (this.basicSaveQueued) { this.basicSaveQueued = false; void this.saveBasic(); }
    }
  }

  async saveSection(key: string, values: Record<string, unknown>): Promise<void> {
    if (!this.entity() || this.sectionState(key) === 'saving') return;
    this.setSectionState(key, 'saving'); this.error.set('');
    try { const updated = await this.repository.patchData(this.projectId, this.entityId, { [key]: values }, { typeKey: 'CHARACTER' }); this.entity.set(updated); this.setSectionState(key, 'saved'); }
    catch (error) { this.error.set(humanError(error)); this.setSectionState(key, 'error'); }
  }

  async toggleFavorite(): Promise<void> { const current = this.entity(); if (!current) return; try { this.entity.set(await this.repository.update(this.projectId, this.entityId, { isFavorite: !current.isFavorite })); } catch (error) { this.error.set(humanError(error)); } }
  async exportJson(): Promise<void> { const current = this.entity(); if (!current || this.exporting()) return; this.exporting.set(true); this.error.set(''); try { await this.exportService.downloadJson(current); } catch (error) { this.error.set(humanError(error)); } finally { this.exporting.set(false); } }
  async exportPdf(): Promise<void> { const current = this.entity(); if (!current || this.exporting()) return; this.exporting.set(true); this.error.set(''); try { await this.exportService.downloadPdf(current); } catch (error) { this.error.set(humanError(error)); } finally { this.exporting.set(false); } }
  async trash(): Promise<void> { if (!confirm(uiText("¿Mover este personaje a la papelera? Podrás restaurarlo más adelante."))) return; try { await this.repository.moveToTrash(this.projectId, this.entityId); await this.router.navigate(['/projects', this.projectId, 'characters'], { replaceUrl: true }); } catch (error) { this.error.set(humanError(error)); } }
  async restore(): Promise<void> { if (this.restoring()) return; this.restoring.set(true); try { await this.repository.restore(this.projectId, this.entityId); this.entity.set(await this.repository.get(this.projectId, this.entityId, { typeKey: 'CHARACTER' })); } catch (error) { this.error.set(humanError(error)); } finally { this.restoring.set(false); } }
  basicStateLabel(): string { return this.basicState() === 'saving' ? 'Guardando…' : this.basicState() === 'saved' ? 'Guardado' : this.basicState() === 'error' ? 'Error al guardar' : ''; }
  private setSectionState(key: string, state: SaveState): void { this.saveStates.update(current => ({ ...current, [key]: state })); }
}
