import {LocalizedDatePipe} from '../../shared/i18n/localized-format.pipe';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { humanError } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { RelationRepository } from '../../data/repositories/relation.repository';
import { EntityRelation } from '../relations/relation.models';
import { NarrativeEntity } from '../entities/entity.models';
import { NarrativeInspectorComponent } from '../story-compiler/narrative-inspector.component';
import { StoryCompilerService } from '../story-compiler/story-compiler.service';
import { StoryCompilerSourceRepository } from '../../data/repositories/story-compiler-source.repository';
import { StoryCompilerRepository } from '../../data/repositories/story-compiler.repository';
import { SupabaseStoryCompilerSourceRepository } from '../../data/supabase/supabase-story-compiler-source.repository';
import { SupabaseStoryCompilerRepository } from '../../data/supabase/supabase-story-compiler.repository';

const RELATION_TYPES = [
  ['FAMILY', 'Familia'], ['FRIENDSHIP', 'Amistad'], ['ROMANCE', 'Romance'], ['RIVALRY', 'Rivalidad'],
  ['ENMITY', 'Enemistad'], ['MENTORSHIP', 'Mentoría'], ['ALLIANCE', 'Alianza'], ['CUSTOM', 'Personalizada'],
] as const;

@Component({
  standalone: true,
  imports: [LocalizedDatePipe, AdvancedSectionComponent, CommonModule, ReactiveFormsModule, RouterLink, IonContent, IonSpinner, NarrativeInspectorComponent],
  providers: [
    StoryCompilerService,
    { provide: StoryCompilerSourceRepository, useClass: SupabaseStoryCompilerSourceRepository },
    { provide: StoryCompilerRepository, useClass: SupabaseStoryCompilerRepository },
  ],
  template: `
    <ion-content [fullscreen]="true">
      <div class="page relations-page">
        <header><a [routerLink]="['/projects', projectId, 'characters', entityId]">{{ tr('← Perfil') }}</a></header>
        <div class="center" *ngIf="loading()"><ion-spinner [attr.aria-label]="tr('Cargando relaciones')" /></div>
        <p class="error" role="alert" *ngIf="error()">{{tr(error())}}</p>
        <ng-container *ngIf="character() as item">
          <p class="eyebrow">{{ tr('Conexiones de {p0}', {p0: (item.name)}) }}</p>
          <h1>{{ tr('Relaciones') }}</h1>
          <p class="muted">{{ tr('Registra lo que cada persona siente y cómo cambia el vínculo durante la historia.') }}</p>

          <app-narrative-inspector
            [projectId]="projectId"
            [characterId]="entityId"
            [characterName]="item.name"
          />

          <details class="create-relation">
            <summary><span><strong>{{ tr('Nueva relación') }}</strong><small>{{ tr('Conecta a {p0} con otro personaje.', {p0: (item.name)}) }}</small></span></summary>
            <form [formGroup]="form" (ngSubmit)="create()" class="section-fields">
              <label>{{ tr('Personaje') }}
                <select formControlName="targetEntityId">
                  <option value="">{{ tr('Selecciona un personaje') }}</option>
                  <option *ngFor="let target of targets(); trackBy: trackEntity" [value]="target.id">{{target.name}}</option>
                </select>
              </label>
              <label>{{ tr('Tipo de relación') }}
                <select formControlName="relationType">
                  <option *ngFor="let type of relationTypes" [value]="type[0]">{{type[1]}}</option>
                </select>
              </label>
              <label *ngIf="form.controls.relationType.value === 'CUSTOM'">{{ tr('Nombre de la relación') }}<input formControlName="customType" maxlength="50" [placeholder]="tr('Juramento, deuda, protección…')"></label>
              <scr-advanced-section [label]="tr('Cómo vive cada persona la relación')"><label>{{ tr('Lo que {p0} siente o expresa', {p0: (item.name)}) }}<input formControlName="sourceLabel" maxlength="120" [placeholder]="tr('Confianza, admiración, temor…')"></label>
              <label>{{ tr('Lo que la otra persona siente o expresa') }}<input formControlName="targetLabel" maxlength="120" [placeholder]="tr('Recelo, cariño, lealtad…')"></label>
              </scr-advanced-section><label>{{ tr('Descripción') }}<textarea formControlName="description" maxlength="1000" rows="3"></textarea></label>
              <scr-advanced-section [label]="tr('Intensidad de la relación')"><label>{{ tr('Intensidad: {p0}', {p0: (form.controls.strength.value)}) }}<input type="range" min="0" max="100" formControlName="strength"></label></scr-advanced-section>
              <button class="primary" [disabled]="form.invalid || saving()">{{saving() ? tr('Guardando…') : tr('Crear relación')}}</button>
            </form>
          </details>

          <section class="relation-list" aria-live="polite">
            <div class="empty compact-empty" *ngIf="!relations().length">
              <h2>{{ tr('Aún no hay relaciones') }}</h2><p class="muted">{{ tr('Crea la primera conexión cuando tengas otro personaje.') }}</p>
            </div>
            <article class="relation-card" *ngFor="let relation of relations(); trackBy: trackRelation">
              <div class="relation-title">
                <div><small class="eyebrow">{{relationTypeLabel(relation.relationType)}}</small><h2>{{otherName(relation)}}</h2></div>
                <span class="strength" *ngIf="relation.strength !== null">{{relation.strength}}%</span>
              </div>
              <dl>
                <dt>{{item.name}} →</dt><dd>{{feelingFromCharacter(relation) || tr('Sin definir')}}</dd>
                <dt>← {{otherName(relation)}}</dt><dd>{{feelingTowardCharacter(relation) || tr('Sin definir')}}</dd>
              </dl>
              <p *ngIf="relation.description">{{relation.description}}</p>
              <scr-advanced-section [label]="tr('Historia de la relación')"><details class="evolution">
                <summary><span><strong>{{ tr('Evolución') }}</strong><small>{{ tr('{p0} cambios registrados', {p0: (relation.history.length)}) }}</small></span></summary>
                <ol *ngIf="relation.history.length">
                  <li *ngFor="let entry of relation.history"><span>{{entry.note}}</span><small>{{entry.createdAt | scrDate:'mediumDate'}}</small></li>
                </ol>
                <label>{{ tr('Nuevo cambio') }}<textarea rows="2" maxlength="600" [value]="evolutionDraft(relation.id)" (input)="setEvolutionDraft(relation.id, $event)" [placeholder]="tr('¿Qué cambió entre ellos?')"></textarea></label>
                <button class="secondary" type="button" (click)="addEvolution(relation)" [disabled]="!evolutionDraft(relation.id).trim() || busyRelation() === relation.id">{{ tr('Registrar cambio') }}</button>
              </details></scr-advanced-section>
              <button type="button" class="danger-link" (click)="remove(relation)" [disabled]="busyRelation() === relation.id">{{ tr('Eliminar relación') }}</button>
            </article>
          </section>
        </ng-container>
      </div>
    </ion-content>
  `,
  styles: [`
    select{width:100%;min-height:50px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);padding:12px 14px;background:var(--scr-surface);color:var(--ion-text-color)}
    .create-relation{margin:24px 0}.relation-list{display:grid;gap:14px;margin-top:18px}.relation-card{background:var(--scr-surface);border:1px solid var(--scr-border);border-radius: var(--scr-radius-xl);padding:18px}.relation-title{display:flex;justify-content:space-between;gap:12px;align-items:start}.relation-title h2{margin:.2rem 0}.strength{background:var(--scr-surface-soft);border-radius:999px;padding:7px 10px;font-weight: var(--scr-weight-bold)}.compact-empty{min-height:260px}.evolution{margin-top:14px;background:var(--scr-surface-soft)}ol{display:grid;gap:8px;padding-left:20px}li span,li small{display:block}li small{color:var(--scr-muted);margin-top:3px}.danger-link{border:0;background:transparent;color:var(--scr-danger);padding:12px 0 0;min-height:44px;font-weight: var(--scr-weight-bold)}dl{grid-template-columns:minmax(90px,auto) 1fr}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CharacterRelationsPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly entityId: string;
  readonly relationTypes = RELATION_TYPES;
  readonly character = signal<NarrativeEntity | null>(null);
  readonly targets = signal<NarrativeEntity[]>([]);
  readonly relations = signal<EntityRelation[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly busyRelation = signal('');
  readonly error = signal('');
  readonly form;
  private readonly evolutionDrafts = signal<Record<string, string>>({});

  constructor(route: ActivatedRoute, fb: FormBuilder, private readonly entities: EntityRepository, private readonly relationRepository: RelationRepository) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.entityId = route.snapshot.paramMap.get('entityId') ?? '';
    this.form = fb.nonNullable.group({
      targetEntityId: ['', Validators.required], relationType: ['FRIENDSHIP', Validators.required], customType: [''],
      sourceLabel: ['', [Validators.required, Validators.maxLength(120)]], targetLabel: ['', Validators.maxLength(120)],
      description: ['', Validators.maxLength(1000)], strength: [50],
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [character, targetsPage, relations] = await Promise.all([
        this.entities.get(this.projectId, this.entityId),
        this.entities.list({ projectId: this.projectId, typeKey: 'CHARACTER', pageSize: 50 }),
        this.relationRepository.listForEntity(this.projectId, this.entityId),
      ]);
      if (character.typeKey !== 'CHARACTER') throw new Error('La entidad solicitada no es un personaje.');
      this.character.set(character);
      this.targets.set(targetsPage.items.filter(item => item.id !== this.entityId));
      this.relations.set(relations);
    } catch (error) { this.error.set(humanError(error)); }
    finally { this.loading.set(false); }
  }

  async create(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const value = this.form.getRawValue();
    if (value.relationType === 'CUSTOM' && !value.customType.trim()) { this.error.set(uiText("Escribe el nombre de la relación personalizada.")); return; }
    this.saving.set(true); this.error.set('');
    try {
      const relation = await this.relationRepository.create({
        projectId: this.projectId, sourceEntityId: this.entityId, targetEntityId: value.targetEntityId,
        relationType: value.relationType === 'CUSTOM' ? value.customType : value.relationType,
        sourceLabel: value.sourceLabel, targetLabel: value.targetLabel, description: value.description, strength: value.strength,
      });
      this.relations.update(items => [relation, ...items]);
      this.form.reset({ targetEntityId: '', relationType: 'FRIENDSHIP', customType: '', sourceLabel: '', targetLabel: '', description: '', strength: 50 });
    } catch (error) { this.error.set(humanError(error)); }
    finally { this.saving.set(false); }
  }

  async addEvolution(relation: EntityRelation): Promise<void> {
    const note = this.evolutionDraft(relation.id).trim(); if (!note || this.busyRelation()) return;
    this.busyRelation.set(relation.id); this.error.set('');
    try {
      const updated = await this.relationRepository.addHistory(this.projectId, relation, { id: crypto.randomUUID(), note, createdAt: new Date().toISOString() });
      this.replace(updated); this.evolutionDrafts.update(items => ({ ...items, [relation.id]: '' }));
    } catch (error) { this.error.set(humanError(error)); }
    finally { this.busyRelation.set(''); }
  }

  async remove(relation: EntityRelation): Promise<void> {
    if (!confirm(uiText("¿Eliminar la relación con {p0}?", {p0: (this.otherName(relation))})) || this.busyRelation()) return;
    this.busyRelation.set(relation.id); this.error.set('');
    try { await this.relationRepository.remove(this.projectId, relation.id); this.relations.update(items => items.filter(item => item.id !== relation.id)); }
    catch (error) { this.error.set(humanError(error)); }
    finally { this.busyRelation.set(''); }
  }

  otherName(relation: EntityRelation): string { return relation.sourceEntityId === this.entityId ? relation.targetName : relation.sourceName; }
  feelingFromCharacter(relation: EntityRelation): string | null { return relation.sourceEntityId === this.entityId ? relation.sourceLabel : relation.targetLabel; }
  feelingTowardCharacter(relation: EntityRelation): string | null { return relation.sourceEntityId === this.entityId ? relation.targetLabel : relation.sourceLabel; }
  relationTypeLabel(value: string): string { return RELATION_TYPES.find(item => item[0] === value)?.[1] ?? value.replaceAll('_', ' '); }
  evolutionDraft(id: string): string { return this.evolutionDrafts()[id] ?? ''; }
  setEvolutionDraft(id: string, event: Event): void { this.evolutionDrafts.update(items => ({ ...items, [id]: (event.target as HTMLTextAreaElement).value })); }
  trackEntity(_index: number, item: NarrativeEntity): string { return item.id; }
  trackRelation(_index: number, item: EntityRelation): string { return item.id; }
  private replace(updated: EntityRelation): void { this.relations.update(items => items.map(item => item.id === updated.id ? updated : item)); }
}
