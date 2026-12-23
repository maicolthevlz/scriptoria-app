import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { PathEdge, PathNode, describePath, neighboursOf } from './relation-paths';
import { IonContent, IonSpinner } from '@ionic/angular/standalone';
import { humanError } from '../../core/services';
import { ConnectionRepository } from '../../data/repositories/connection.repository';
import { SupabaseConnectionRepository } from '../../data/supabase/supabase-connection.repository';
import { entityNavigationRoute } from '../../data/repositories/entity-navigation';
import { ConnectionKind, ConnectionOption, ConnectionWorkspace, ProjectConnection, connectionMatches } from './connection.models';

const EMPTY_WORKSPACE: ConnectionWorkspace = { connections: [], entities: [], documents: [], events: [] };
const RELATION_TYPES = [['FAMILY', 'Familia'], ['FRIENDSHIP', 'Amistad'], ['ROMANCE', 'Romance'], ['RIVALRY', 'Rivalidad'], ['ENMITY', 'Enemistad'], ['MENTORSHIP', 'Mentoría'], ['ALLIANCE', 'Alianza'], ['CUSTOM', 'Personalizada']] as const;
const DOCUMENT_ROLES = [['PRESENT', 'Aparece'], ['POV', 'Punto de vista'], ['LOCATION', 'Ubicación'], ['MENTIONED', 'Mencionado'], ['OWNER', 'Propietario'], ['REVEALED', 'Revelado'], ['ACQUIRED', 'Adquirido'], ['LOST', 'Perdido'], ['CREATED', 'Creado'], ['DESTROYED', 'Destruido']] as const;
const EVENT_ROLES = [['PARTICIPANT', 'Participa'], ['WITNESS', 'Presencia'], ['RESPONSIBLE', 'Responsable'], ['AFFECTED', 'Afectado']] as const;

@Component({
  standalone: true,
  imports: [AdvancedSectionComponent, CommonModule, ReactiveFormsModule, RouterLink, IonContent, IonSpinner],
  providers: [{provide:ConnectionRepository,useExisting:SupabaseConnectionRepository}],
  template: `
    <ion-content [fullscreen]="true"><div class="page connections-page">
      <header><a [routerLink]="['/projects', projectId]">{{ tr('← Proyecto') }}</a></header>
      <p class="eyebrow">{{ tr('Mapa narrativo en lista') }}</p><h1>{{ tr('Relaciones y conexiones') }}</h1>
      <p class="muted">{{ tr('Une personajes y elementos del mundo, o registra dónde aparecen dentro del manuscrito y la cronología.') }}</p>

      <p class="error" role="alert" *ngIf="error()">{{tr(error())}}</p>
      <div class="center" *ngIf="loading()"><ion-spinner [attr.aria-label]="tr('Cargando conexiones')" /></div>
      <ng-container *ngIf="!loading()">
        <details class="connection-creator">
          <summary><span><strong>{{ tr('Nueva conexión') }}</strong><small>{{ tr('Elige dos extremos y guarda un vínculo real.') }}</small></span></summary>
          <form [formGroup]="form" (ngSubmit)="create()" class="section-fields">
            <label>{{ tr('Tipo de conexión') }}
              <select formControlName="kind" (change)="changeKind()">
                <option value="ENTITY">{{ tr('Entre entidades') }}</option><option value="DOCUMENT">{{ tr('Con capítulo o escena') }}</option><option value="EVENT">{{ tr('Con evento') }}</option>
              </select>
            </label>
            <label>{{ tr('Entidad de origen') }}
              <select formControlName="sourceId"><option value="">{{ tr('Selecciona') }}</option><option *ngFor="let item of workspace().entities; trackBy: trackOption" [value]="item.id">{{item.name}} · {{typeLabel(item.type)}}</option></select>
            </label>
            <label>{{targetLabel()}}
              <select formControlName="targetId"><option value="">{{ tr('Selecciona') }}</option><option *ngFor="let item of targetOptions(); trackBy: trackOption" [value]="item.id">{{item.name}} · {{typeLabel(item.type)}}</option></select>
            </label>

            <ng-container *ngIf="form.controls.kind.value === 'ENTITY'">
              <label>{{ tr('Familia de relación') }}<select formControlName="relationType"><option *ngFor="let type of relationTypes" [value]="type[0]">{{type[1]}}</option></select></label>
              <scr-advanced-section [label]="tr('Cómo lo vive cada persona')"><label>{{ tr('Lo que A siente o expresa') }}<input formControlName="forwardLabel" maxlength="120" [placeholder]="tr('Confianza, rivalidad, protección…')"></label></scr-advanced-section>
              <scr-advanced-section [label]="tr('La otra perspectiva')"><label>{{ tr('Lo que B siente o expresa') }}<input formControlName="reverseLabel" maxlength="120" [placeholder]="tr('Admiración, temor, cariño…')"></label></scr-advanced-section>
              <label>{{ tr('Contexto') }}<textarea formControlName="description" rows="3" maxlength="1000"></textarea></label>
            </ng-container>
            <label *ngIf="form.controls.kind.value === 'DOCUMENT'">{{ tr('Papel en el texto') }}<select formControlName="role"><option *ngFor="let role of documentRoles" [value]="role[0]">{{role[1]}}</option></select></label>
            <label *ngIf="form.controls.kind.value === 'EVENT'">{{ tr('Papel en el evento') }}<select formControlName="role"><option *ngFor="let role of eventRoles" [value]="role[0]">{{role[1]}}</option></select></label>
            <button class="primary" [disabled]="saving() || form.controls.sourceId.invalid || form.controls.targetId.invalid">{{saving() ? tr('Conectando…') : tr('Crear conexión')}}</button>
          </form>
        </details>

        <section class="connection-toolbar">
          <label class="search-label">{{ tr('Buscar conexiones') }}<input type="search" [value]="search()" (input)="setSearch($event)" [placeholder]="tr('Nombre, vínculo o tipo')"></label>
          <div class="filter-pills" [attr.aria-label]="tr('Filtrar conexiones')">
            <button *ngFor="let option of filters" type="button" [class.active]="filter() === option[0]" (click)="filter.set(option[0])">{{option[1]}}</button>
          </div>
        </section>

        <scr-advanced-section [label]="tr('Explorar caminos entre conexiones')"><section class="paths" *ngIf="pathNodesCount() > 1">
          <h2>{{ tr('Cómo se conecta') }}</h2>
          <p class="paths-hint">
            
            {{ tr('Elige a alguien y verás por dónde llega hasta el resto. Se lee como una frase porque una maraña de nodos no se lee.') }}
          </p>
          <label class="paths-pick">
            <span>{{ tr('Desde') }}</span>
            <select [value]="pathOrigin()" (change)="pathOrigin.set($any($event.target).value)">
              <option value="">{{ tr('Elige un personaje o lugar') }}</option>
              <option *ngFor="let node of pathNodes()" [value]="node.entityId">{{ node.name }}</option>
            </select>
          </label>

          <ul class="paths-list" *ngIf="reachable().length">
            <li *ngFor="let entry of reachable()">
              <span class="hops">{{ entry.length }}</span>
              <span class="sentence">{{ entry.sentence }}</span>
            </li>
          </ul>

          <p class="paths-empty" *ngIf="pathOrigin() && !reachable().length">
            
            {{ tr('No conecta con nadie todavía.') }}
          </p>

          <p class="paths-isolated" *ngIf="isolated().length">
            {{ tr('Sin ninguna conexión: {p0}.', {p0: (isolated().join(', '))}) }}</p>
        </section></scr-advanced-section>

        <section class="connection-list" aria-live="polite">
          <div class="empty compact-empty" *ngIf="!filtered().length"><h2>{{ tr('No hay conexiones para mostrar') }}</h2><p class="muted">{{ tr('Crea la primera o cambia el filtro.') }}</p></div>
          <article *ngFor="let item of filtered(); trackBy: trackConnection">
            <small class="eyebrow">{{kindLabel(item.kind)}} · {{typeLabel(item.sourceType)}} → {{typeLabel(item.targetType)}}</small>
            <div class="connection-line">
              <a [routerLink]="sourceRoute(item)" [attr.aria-disabled]="!sourceRoute(item) || null">{{item.sourceName}}</a><span>{{label(item.forwardLabel)}}</span><a [routerLink]="targetRoute(item)" [attr.aria-disabled]="!targetRoute(item) || null">{{item.targetName}}</a>
            </div>
            <p *ngIf="item.reverseLabel"><strong>{{ tr('De regreso:') }}</strong> {{item.reverseLabel}}</p><p *ngIf="item.description">{{item.description}}</p>
            <button type="button" class="danger-link" [disabled]="busyId() === item.id" (click)="remove(item)">{{ tr('Eliminar conexión') }}</button>
          </article>
        </section>
      </ng-container>
    </div></ion-content>
  `,
  styles: [`
    /* Un camino se lee; una madeja no. Por eso esto es una lista de frases y
       no un lienzo de nodos. */
    .paths { display: grid; gap: var(--scr-space-3); padding: var(--scr-space-4); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-lg); background: var(--scr-panel-bg); }
    .paths h2 { margin: 0; font-size: var(--scr-type-heading); }
    .paths-hint { margin: 0; color: var(--scr-text-muted); font-size: var(--scr-type-micro); line-height: var(--scr-leading-normal); }
    .paths-pick { display: grid; gap: 5px; }
    .paths-pick span { color: var(--scr-text-muted); font-size: var(--scr-type-micro); }
    .paths-pick select { min-height: var(--scr-touch-target); padding: 0 var(--scr-space-3); border: 1px solid var(--scr-border-subtle); border-radius: var(--scr-radius-sm); background: var(--scr-panel-inset); color: var(--scr-text-primary); }
    .paths-list { display: grid; gap: var(--scr-space-2); margin: 0; padding: 0; list-style: none; }
    .paths-list li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--scr-space-3); align-items: baseline; }
    .hops { display: grid; place-items: center; min-width: 22px; padding: 2px 0; border-radius: var(--scr-radius-xs); background: var(--scr-violet-soft); color: var(--scr-accent-contrast); font-size: var(--scr-type-nano); }
    .sentence { font-size: var(--scr-type-micro); line-height: var(--scr-leading-relaxed); }
    .paths-empty, .paths-isolated { margin: 0; color: var(--scr-text-muted); font-size: var(--scr-type-micro); }

    .connection-creator{margin:24px 0}.connection-toolbar{display:grid;gap:12px;margin:20px 0}.search-label{display:grid;gap:6px}.filter-pills{display:flex;gap:8px;overflow:auto;padding-bottom:4px}.filter-pills button{white-space:nowrap;border:1px solid var(--scr-border);background:var(--scr-surface);border-radius:999px;padding:10px 14px;color:var(--ion-text-color);font-weight: var(--scr-weight-bold)}.filter-pills button.active{background:var(--scr-primary);border-color:var(--scr-primary);color:white}/* A constellation, not a table. Each connection is two named stars joined by a
   drawn thread, and the relation rides on the thread itself. */
.connection-list{display:grid;gap:0}
.connection-list article{position:relative;padding:18px 16px 18px 26px;border:0;border-bottom:1px solid var(--scr-divider);border-radius:0;background:transparent;transition:background var(--scr-duration-fast) var(--scr-ease)}
.connection-list article:hover{background:var(--scr-panel-hover)}
/* The thread runs down the left edge and passes between entries, so the list
   reads as one continuous web rather than separate rows. */
.connection-list article::before{content:'';position:absolute;top:0;bottom:0;left:9px;width:1px;background:var(--scr-border-subtle)}
.connection-list article:first-child::before{top:50%}
.connection-list article:last-child::before{bottom:50%}
.connection-list article::after{content:'';position:absolute;top:50%;left:6px;width:7px;height:7px;margin-top:-3.5px;border-radius:50%;background:var(--scr-accent);box-shadow:0 0 0 3px var(--scr-bg)}
.connection-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:8px}
/* The two ends are the stars: display face, so they read as names in a web. */
.connection-line a{position:relative;color:var(--scr-text-primary);font-family:var(--scr-font-display);font-size:1.02rem;font-weight: var(--scr-weight-semibold);text-decoration:none}
.connection-line a:hover{color:var(--scr-accent-contrast)}
/* The relation itself sits on the thread between them. */
.connection-line span{display:inline-flex;align-items:center;gap:8px;color:var(--scr-text-muted);font-size:var(--scr-type-micro);font-weight: var(--scr-weight-semibold);letter-spacing:.02em;text-transform:lowercase}
.connection-line span::before,.connection-line span::after{content:'';width:18px;height:1px;background:var(--scr-border-strong)}
.connection-list p{margin:.6rem 0 0;color:var(--scr-text-secondary)}.danger-link{border:0;background:transparent;color:var(--scr-danger);min-height:44px;padding:12px 0 0;font-weight: var(--scr-weight-bold)}.compact-empty{min-height:260px}select{width:100%;min-height:50px;border:1px solid var(--scr-border);border-radius: var(--scr-radius-lg);padding:12px 14px;background:var(--scr-surface);color:var(--ion-text-color)}
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionsPage implements OnInit {
  readonly tr = uiText;

  readonly projectId: string;
  readonly workspace = signal<ConnectionWorkspace>(EMPTY_WORKSPACE);
  readonly loading = signal(true); readonly saving = signal(false); readonly busyId = signal(''); readonly error = signal('');
  readonly search = signal(''); readonly filter = signal<ConnectionKind | 'ALL'>('ALL');
  readonly relationTypes = RELATION_TYPES; readonly documentRoles = DOCUMENT_ROLES; readonly eventRoles = EVENT_ROLES;
  readonly filters: readonly [ConnectionKind | 'ALL', string][] = [['ALL', 'Todas'], ['ENTITY', 'Entidades'], ['DOCUMENT', 'Texto'], ['EVENT', 'Eventos']];
  readonly filtered = computed(() => this.workspace().connections.filter(item => connectionMatches(item, this.search(), this.filter())));
  readonly form;

  /* ── Caminos ──────────────────────────────────────────────────────
     La única lente que va de conexiones, y a propósito sin dibujar un grafo:
     una madeja se mira una vez y se cierra, mientras que «Elena → hermana de →
     Marcus → sirvió bajo → Vega» se lee. */

  readonly pathOrigin = signal('');

  /** Solo entidad↔entidad: un documento no es un paso de una relación. */
  private readonly entityEdges = computed<PathEdge[]>(() =>
    (this.workspace()?.connections ?? [])
      .filter(item => item.kind === 'ENTITY')
      .map(item => ({
        sourceEntityId: item.sourceId,
        targetEntityId: item.targetId,
        // Sin `relationType`: la lectura ya viene resuelta en las etiquetas,
        // y el motor solo cae al tipo cuando no hay ninguna.
        relationType: '',
        sourceLabel: item.forwardLabel,
        targetLabel: item.reverseLabel ?? undefined,
      })),
  );

  readonly pathNodes = computed<PathNode[]>(() =>
    (this.workspace()?.entities ?? []).map(entity => ({ entityId: entity.id, name: entity.name })),
  );

  readonly pathNodesCount = computed(() => this.pathNodes().length);

  readonly reachable = computed(() => {
    const origin = this.pathOrigin();
    if (!origin) return [];
    return neighboursOf(origin, this.pathNodes(), this.entityEdges())
      .map(entry => ({ name: entry.node.name, length: entry.path.length, sentence: describePath(entry.path) }));
  });

  /** Con quién no conecta nadie: se dice, porque suele ser un olvido. */
  readonly isolated = computed(() => {
    const edges = this.entityEdges();
    if (!edges.length) return [];
    const connected = new Set(edges.flatMap(edge => [edge.sourceEntityId, edge.targetEntityId]));
    return this.pathNodes().filter(node => !connected.has(node.entityId)).map(node => node.name);
  });


  constructor(route: ActivatedRoute, fb: FormBuilder, private readonly repository: ConnectionRepository) {
    this.projectId = route.snapshot.paramMap.get('projectId') ?? '';
    this.form = fb.nonNullable.group({ kind: ['ENTITY' as ConnectionKind], sourceId: ['', Validators.required], targetId: ['', Validators.required], relationType: ['FRIENDSHIP'], forwardLabel: ['', Validators.maxLength(120)], reverseLabel: ['', Validators.maxLength(120)], description: ['', Validators.maxLength(1000)], role: ['PRESENT'] });
  }

  async ngOnInit(): Promise<void> { await this.reload(); }
  async reload(): Promise<void> { this.loading.set(true); this.error.set(''); try { this.workspace.set(await this.repository.workspace(this.projectId)); } catch (error) { this.error.set(humanError(error)); } finally { this.loading.set(false); } }
  changeKind(): void { const kind = this.form.controls.kind.value; this.form.controls.targetId.setValue(''); this.form.controls.role.setValue(kind === 'EVENT' ? 'PARTICIPANT' : 'PRESENT'); }
  targetOptions(): ConnectionOption[] { const value = this.workspace(); const kind = this.form.controls.kind.value; return kind === 'ENTITY' ? value.entities : kind === 'DOCUMENT' ? value.documents : value.events; }
  targetLabel(): string { const kind = this.form.controls.kind.value; return kind === 'ENTITY' ? uiText('Entidad de destino') : kind === 'DOCUMENT' ? uiText('Capítulo o escena') : uiText('Evento'); }
  setSearch(event: Event): void { this.search.set((event.target as HTMLInputElement).value); }

  async create(): Promise<void> {
    this.form.markAllAsTouched(); if (this.form.controls.sourceId.invalid || this.form.controls.targetId.invalid || this.saving()) return;
    const value = this.form.getRawValue();
    if (value.kind === 'ENTITY' && value.sourceId === value.targetId) { this.error.set(uiText("Elige dos entidades diferentes.")); return; }
    if (value.kind === 'ENTITY' && !value.forwardLabel.trim()) { this.error.set(uiText("Describe lo que la entidad de origen siente o expresa.")); return; }
    this.saving.set(true); this.error.set('');
    try {
      const item = value.kind === 'ENTITY'
        ? await this.repository.connectEntities({ projectId: this.projectId, sourceId: value.sourceId, targetId: value.targetId, relationType: value.relationType, forwardLabel: value.forwardLabel, reverseLabel: value.reverseLabel, description: value.description, strength: 50 })
        : value.kind === 'DOCUMENT'
          ? await this.repository.connectDocument({ projectId: this.projectId, entityId: value.sourceId, documentId: value.targetId, role: value.role })
          : await this.repository.connectEvent({ projectId: this.projectId, entityId: value.sourceId, eventId: value.targetId, role: value.role });
      this.workspace.update(current => ({ ...current, connections: [item, ...current.connections] }));
      this.form.patchValue({ targetId: '', forwardLabel: '', reverseLabel: '', description: '' });
    } catch (error) { this.error.set(humanError(error)); } finally { this.saving.set(false); }
  }

  async remove(item: ProjectConnection): Promise<void> { if (this.busyId() || !confirm(uiText("¿Eliminar la conexión entre {p0} y {p1}?", {p0: (item.sourceName), p1: (item.targetName)}))) return; this.busyId.set(item.id); this.error.set(''); try { await this.repository.remove(this.projectId, item); this.workspace.update(current => ({ ...current, connections: current.connections.filter(connection => connection.id !== item.id) })); } catch (error) { this.error.set(humanError(error)); } finally { this.busyId.set(''); } }
  sourceRoute(item: ProjectConnection): readonly string[] | null {
    return entityNavigationRoute(this.projectId, item.sourceId, item.sourceNavigation);
  }
  targetRoute(item: ProjectConnection): readonly string[] | null {
    if (item.kind === 'DOCUMENT') return ['/projects', this.projectId, 'documents', item.targetId];
    if (item.kind === 'EVENT') return ['/projects', this.projectId, 'timeline', item.targetId];
    return item.targetNavigation
      ? entityNavigationRoute(this.projectId, item.targetId, item.targetNavigation)
      : null;
  }
  kindLabel(kind: ConnectionKind): string { return kind === 'ENTITY' ? 'Relación' : kind === 'DOCUMENT' ? 'Texto' : 'Cronología'; }
  typeLabel(value: string): string { return ({ CHARACTER: 'Personaje', PLACE: 'Lugar', OBJECT: 'Objeto', POWER: 'Poder', ORGANIZATION: 'Organización', CULTURE: 'Cultura', SPECIES: 'Especie', RELIGION: 'Religión', CREATURE: 'Criatura', CHAPTER: 'Capítulo', SCENE: 'Escena', NOTE: 'Nota', EVENT: 'Evento' } as Record<string, string>)[value] ?? value.replaceAll('_', ' ').toLocaleLowerCase('es'); }
  label(value: string): string { return value.replaceAll('_', ' ').toLocaleLowerCase('es'); }
  trackOption(_index: number, item: ConnectionOption): string { return item.id; } trackConnection(_index: number, item: ProjectConnection): string { return `${item.kind}:${item.id}`; }
}
