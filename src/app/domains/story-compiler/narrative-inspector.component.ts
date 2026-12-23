import {uiText} from '../../shared/i18n/ui-locale';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  Input,
  OnChanges,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { StoryCompilerExecution, StoryCompilerService } from './story-compiler.service';
import { TimelineEvent } from '../timeline/timeline.models';
import {
  InspectorKnowledgeRow,
  InspectorFindingRow,
  InspectorStateRow,
  InspectorThreadRow,
  inspectorCausalJourney,
  inspectorCharacterJourney,
  inspectorInitialEvent,
  inspectorFindingRows,
  inspectorKnowledgeRows,
  inspectorSourceRoute,
  inspectorStateRows,
  inspectorThreadRows,
} from './narrative-inspector.models';

const KNOWLEDGE_LABELS: Readonly<Record<string, string>> = {
  get KNOWS(){return uiText("Sabe");}, get DOES_NOT_KNOW(){return uiText("No sabe");}, get SUSPECTS(){return uiText("Sospecha");}, get UNKNOWN(){return uiText("Desconocido");}, get CONFLICTING(){return uiText("En conflicto");},
  get BELIEVES(){return uiText("Cree");}, get WAS_TOLD(){return uiText("Se lo dijeron");}, get WITNESSED(){return uiText("Lo presenció");}, get ASSUMES(){return uiText("Supone");}, get LIES_ABOUT(){return uiText("Miente sobre");},
};

@Component({
  selector: 'app-narrative-inspector',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="narrative-inspector" (toggle)="onToggle($event)">
      <summary>{{ tr('Inspector narrativo') }} <span class="summary-note">{{ characterId ? tr('Conocimiento · estado · hilos') : tr('Estado · hilos y promesas') }}</span></summary>
      <div class="inspector-body">
        <div class="inspector-context">
          <label for="inspector-event">{{ tr('Punto narrativo') }}</label>
          <select id="inspector-event" [value]="selectedEventId() ?? ''" (change)="selectEvent($any($event.target).value)">
            <option value="">{{ documentId ? tr('Sin instante inequívoco') : tr('Selecciona un evento') }}</option>
            @for (event of events(); track event.id) {
              <option [value]="event.id">{{ event.title }}{{ event.displayDate ? ' · ' + event.displayDate : '' }}</option>
            }
          </select>
          <button type="button" class="refresh" (click)="refresh()" [disabled]="loading()" [attr.aria-label]="tr('Actualizar datos del inspector')">{{ loading() ? tr('Actualizando…') : tr('Actualizar') }}</button>
        </div>

        @if (loading()) { <p class="inspector-status" role="status">{{ tr('Consultando los datos estructurados de la historia…') }}</p> }
        @else if (error()) { <p class="inspector-status error" role="alert">{{ tr(error()) }} <button type="button" (click)="refresh()">{{ tr('Reintentar') }}</button></p> }
        @else if (stale()) { <p class="inspector-status" role="status">{{ tr('La fuente cambió. Actualiza para no usar una vista anterior.') }}</p> }
        @else if (!currentExecution()) { <p class="inspector-status">{{ tr('Elige Actualizar para consultar el compilador. No se infieren datos desde el texto libre.') }}</p> }
        @else {
          @if (coverageMessage(); as coverage) { <p class="coverage" role="status">{{ coverage }}</p> }
          @if (currentExecution()?.snapshotSource === 'OFFLINE_CACHE') { <p class="coverage">{{ tr('Datos de caché sin conexión; pueden estar desactualizados.') }}</p> }
          @if (currentExecution()?.persistenceWarning) { <p class="coverage">{{ currentExecution()?.persistenceWarning }}</p> }
          @if (pointNotice(); as notice) { <p class="coverage" role="status">{{ notice }}</p> }

          @if (characterId) {
            <section aria-labelledby="inspector-knowledge-title">
              <h3 id="inspector-knowledge-title">{{ tr('¿Qué sabe {p0}?', {p0: (characterName || tr('este personaje'))}) }}</h3>
              @if (!selectedEventId()) { <p>{{ tr('Sin un evento seleccionado, el conocimiento temporal se muestra como desconocido.') }}</p> }
              @if (knowledgeRows().length) {
                <ul class="inspector-list">
                  @for (row of knowledgeRows(); track row.factId + row.status + row.sourceEventId) {
                    <li><span class="status" [attr.data-status]="row.status">{{ knowledgeLabel(row.status) }}</span> {{ row.label }} <span class="source">{{ sourceLabel(row.sourceEventId) }}</span>
                      @if (sourceRoute(row.sourceEventId); as route) { <a [routerLink]="route">{{ tr('Ver fuente') }}</a> }
                    </li>
                  }
                </ul>
              } @else { <p>{{ tr('No hay afirmaciones de conocimiento registradas para este personaje en los datos disponibles.') }}</p> }
            </section>
          }

          @if (characterId) {
            <section aria-labelledby="inspector-state-title">
              <h3 id="inspector-state-title">{{ tr('Estado registrado') }}</h3>
              @if (!selectedEventId()) { <p>{{ tr('Selecciona un evento para consultar el checkpoint temporal.') }}</p> }
              @else if (stateRows().length) {
                <ul class="inspector-list">
                  @for (row of stateRows(); track row.id) { <li><strong>{{ propertyLabel(row.property) }}:</strong> {{ row.value }} <span class="source">{{ sourceLabel(row.sourceEventId) }}</span> @if (row.notes) { <span class="source">{{ row.notes }}</span> } @if (sourceRoute(row.sourceEventId); as route) { <a [routerLink]="route">{{ tr('Ver fuente') }}</a> }</li> }
                </ul>
              } @else { <p>{{ tr('No hay propiedades de estado activas registradas en este checkpoint.') }}</p> }
              @if (multipleStates()) { <p class="coverage">{{ tr('Hay varios registros activos para una propiedad; se muestran tal cual, sin resolverlos ni asumir contradicción.') }}</p> }
            </section>
          }

          @if (characterId) {
            <section aria-labelledby="inspector-journey-title">
              <h3 id="inspector-journey-title">{{ tr('Recorrido registrado') }}</h3>
              @if (characterJourney().entries.length) {
                <ol class="journey-list">
                  @for (row of characterJourney().entries; track row.id) {
                    <li>
                      <span class="status">{{ journeyKindLabel(row.kind) }}</span>
                      <strong>{{ row.label }}</strong>
                      <p>{{ row.detail }}</p>
                      <span class="source">{{ journeyOrderLabel(row.presentationOrder, row.storyOrder, row.narrativeMode) }}</span>
                      @if (sourceRoute(row.eventId, row.documentId); as route) { <a [routerLink]="route">{{ tr('Ver fuente') }}</a> }
                    </li>
                  }
                </ol>
              } @else { <p>{{ tr('No hay registros estructurados para construir un recorrido. Esto no demuestra ausencia.') }}</p> }
              @if (characterJourney().coverage !== 'ANALYSED') { <p class="coverage">{{ tr('Recorrido con cobertura {p0}.', {p0: (characterJourney().coverage === 'PARTIAL' ? tr('parcial') : tr('no analizada'))}) }}</p> }
            </section>
          }

          <section aria-labelledby="inspector-causal-title">
            <h3 id="inspector-causal-title">{{ tr('Causa y efecto declarados') }}</h3>
            @if (causalJourney().rows.length) {
              <ul class="inspector-list">
                @for (row of causalJourney().rows; track row.id) {
                  <li>
                    <strong>{{ row.sourceLabel }}</strong> <span class="status">{{ row.relation }}</span> <strong>{{ row.targetLabel }}</strong>
                    <p>{{ tr('Orden de lectura: {p0} · Cronología: {p1}', {p0: (orderLabel(row.presentationOrder)), p1: (orderLabel(row.chronologicalOrder))}) }}</p>
                    @if (sourceRoute(row.sourceEventId, row.sourceDocumentId); as source) { <a [routerLink]="source">{{ tr('Ver causa') }}</a> }
                    @if (sourceRoute(row.targetEventId, row.targetDocumentId); as target) { <a [routerLink]="target">{{ tr('Ver efecto') }}</a> }
                  </li>
                }
              </ul>
            } @else { <p>{{ tr('No hay una relación causal explícita vinculada a este punto. No se infiere causalidad por cercanía.') }}</p> }
            @if (causalJourney().hasCycle) { <p class="coverage">{{ tr('El grafo causal contiene un ciclo declarado; se conserva y no se inventa un orden lineal.') }}</p> }
            @if (causalJourney().coverage !== 'ANALYSED') { <p class="coverage">{{ tr('Cobertura causal incompleta o no disponible.') }}</p> }
          </section>

          @if (characterId) {
            <section aria-labelledby="inspector-findings-title">
              <h3 id="inspector-findings-title">{{ tr('Hallazgos existentes del compilador') }}</h3>
              @if (!selectedEventId()) { <p>{{ tr('Selecciona un evento para consultar hallazgos enlazados a ese punto.') }}</p> }
              @if (findingRows().length) {
                <ul class="inspector-list">
                  @for (finding of findingRows(); track finding.id) {
                    <li><span class="status">{{ finding.severity }}</span> <strong>{{ tr(finding.title) }}</strong><p>{{ tr(finding.message) }}</p>
                      @if (sourceRoute(finding.eventId, finding.documentId); as route) { <a [routerLink]="route">{{ tr('Ver evidencia') }}</a> }
                    </li>
                  }
                </ul>
              } @else if (selectedEventId()) { <p>{{ tr('No hay hallazgos activos del compilador enlazados explícitamente a este personaje y evento.') }}</p> }
            </section>
          }

          <section aria-labelledby="inspector-threads-title">
            <h3 id="inspector-threads-title">{{ tr('Hilos y promesas vinculados') }}</h3>
            @if (!selectedEventId()) { <p>{{ tr('Selecciona un evento para limitar los resultados a este punto narrativo.') }}</p> }
            @if (threadRows().length) {
              @for (thread of threadRows(); track thread.id) {
                <article class="thread-row">
                  <strong>{{ thread.title }}</strong><span class="status">{{ threadStatusLabel(thread.status) }}</span>
                  @for (beat of thread.beats; track beat.id) {
                    <p>{{ beatLabel(beat.type) }}: {{ beat.title }} @if (sourceRoute(beat.eventId, beat.documentId); as route) { <a [routerLink]="route">{{ tr('Abrir fuente') }}</a> }</p>
                  }
                  @for (setup of thread.setups; track setup.beatId) { <p>{{ tr('Setup: {p0}{p1}', {p0: (setupStatusLabel(setup.status)), p1: (setup.payoffBeatId ? tr('· payoff registrado') : '')}) }}@if (setup.payoffBeatId && sourceRoute(setup.payoffEventId, setup.payoffDocumentId); as route) { <a [routerLink]="route">{{ tr('Ver payoff') }}</a> }</p> }
                  @for (promise of thread.promises; track promise.beatId) { <p>{{ tr('Promesa: {p0}{p1}{p2}', {p0: (promiseStatusLabel(promise.status)), p1: (promise.deadlineEventId ? tr('· fecha límite registrada') : ''), p2: (promise.fulfilledByBeatId ? tr('· cumplimiento registrado') : '')}) }}@if (promise.deadlineEventId && sourceRoute(promise.deadlineEventId); as deadlineRoute) { <a [routerLink]="deadlineRoute">{{ tr('Ver límite') }}</a> } @if (promise.fulfilledByBeatId && sourceRoute(promise.fulfilledEventId, promise.fulfilledDocumentId); as fulfilledRoute) { <a [routerLink]="fulfilledRoute">{{ tr('Ver cumplimiento') }}</a> }</p> }
                </article>
              }
            } @else { <p>{{ tr('No hay beats, setups o promesas vinculados explícitamente a esta unidad en la fuente disponible. Esto no indica que un hilo esté olvidado.') }}</p> }
          </section>
        }
      </div>
    </details>
  `,
  styles: [`
    :host{display:block;min-width:0}.narrative-inspector{border:1px solid var(--scr-border,var(--ion-color-step-200));border-radius:14px;background:var(--scr-surface,var(--ion-background-color));color:var(--ion-text-color)}
    summary{display:flex;flex-wrap:wrap;gap:8px;align-items:center;min-height:48px;padding:10px 14px;cursor:pointer;font-weight:650;list-style-position:inside}.summary-note,.source{color:var(--scr-text-muted,var(--ion-color-medium));font-size:.88em;font-weight:400}
    .inspector-body{display:grid;gap:14px;padding:0 14px 14px}.inspector-context{display:grid;grid-template-columns:minmax(120px,.45fr) minmax(0,1fr) auto;gap:8px;align-items:center}.inspector-context label{font-size:.9em}.inspector-context select,.refresh{box-sizing:border-box;min-height:44px;border:1px solid var(--scr-border);border-radius:10px;background:var(--scr-surface);color:inherit;padding:8px 10px}.refresh{cursor:pointer}.inspector-body section{border-top:1px solid var(--scr-border);padding-top:10px}.inspector-body h3{margin:0 0 7px;font-size:1rem}.inspector-body p{margin:5px 0;color:var(--scr-text-secondary,var(--ion-color-medium))}.inspector-list,.journey-list{display:grid;gap:8px;margin:0;padding:0;list-style:none}.inspector-list li,.journey-list li,.thread-row{padding:9px 10px;border:1px solid var(--scr-border);border-radius:10px;background:color-mix(in srgb,var(--scr-surface) 88%,transparent)}.status{display:inline-block;margin-right:5px;color:var(--scr-accent,var(--ion-color-primary));font-size:.86em;font-weight:650}.status[data-status="UNKNOWN"]{color:var(--ion-color-medium)}.coverage{padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--ion-color-warning) 10%,transparent)}.error{color:var(--ion-color-danger)!important}.thread-row{margin:7px 0}.thread-row p,.journey-list p{line-height:1.45}.thread-row a,.inspector-list a,.journey-list a{margin-inline-start:6px;color:var(--scr-accent,var(--ion-color-primary));white-space:nowrap}
    @media(max-width:560px){.inspector-context{grid-template-columns:1fr}.inspector-context label{margin-top:4px}.refresh{width:100%}.summary-note{flex-basis:100%;padding-inline-start:22px}}
    @media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;transition:none!important;animation:none!important}}
  `],
})
export class NarrativeInspectorComponent implements OnChanges {
  readonly tr = uiText;

  @Input({ required: true }) projectId = '';
  @Input() documentId: string | null = null;
  @Input() linkedEventId: string | null = null;
  @Input() allowDocumentFallback = true;
  @Input() characterId: string | null = null;
  @Input() characterName = '';
  @Input() execution: StoryCompilerExecution | null = null;
  @Input() sourceRevision: number | string | null = null;

  private readonly compiler = inject(StoryCompilerService);
  private readonly host=inject(ElementRef<HTMLElement>);
  private readonly subjectRevision=signal(0);
  private readonly executionState = signal<StoryCompilerExecution | null>(null);
  readonly currentExecution = computed(() => this.stale() ? null : (this.executionState() ?? this.execution));
  readonly selectedEventId = signal<string | null>(null);
  readonly loading = signal(false);
  readonly stale = signal(false);
  readonly error = signal('');
  readonly events = computed(() => this.currentExecution()?.snapshot.timelineEvents ?? []);
  readonly pointNotice = computed(() => {
    const eventId = this.selectedEventId();
    if (!eventId) return '';
    const current = this.events().find(event => event.id === eventId);
    if (!current || current.sortValue === null) return 'Este evento no tiene posición temporal registrada; el orden relativo se considera desconocido.';
    if (this.events().some(event => event.id !== current.id && event.sortValue === current.sortValue)) {
      return 'Este evento comparte posición temporal con otro; no se asume cuál ocurre primero.';
    }
    return '';
  });
  readonly knowledgeRows = computed(() => {
    this.subjectRevision();
    const execution = this.currentExecution();
    return execution && this.characterId ? inspectorKnowledgeRows(execution.snapshot, this.characterId, this.selectedEventId()) : [];
  });
  readonly stateRows = computed(() => {
    this.subjectRevision();
    const execution = this.currentExecution();
    return execution && this.characterId ? inspectorStateRows(execution.snapshot, this.characterId, this.selectedEventId()) : [];
  });
  readonly findingRows = computed(() => {
    this.subjectRevision();
    const execution = this.currentExecution();
    return execution && this.characterId
      ? inspectorFindingRows(execution.build.findings, this.characterId, this.selectedEventId())
      : [];
  });
  readonly characterJourney = computed(() => {
    this.subjectRevision();
    const execution = this.currentExecution();
    return execution && this.characterId
      ? inspectorCharacterJourney(execution.snapshot, this.characterId)
      : { entries: [], coverage: 'NOT_ANALYSED' as const, limitations: [] };
  });
  readonly causalJourney = computed(() => {
    const execution = this.currentExecution();
    return execution
      ? inspectorCausalJourney(execution.snapshot, this.selectedEventId(), this.documentId)
      : { rows: [], hasCycle: false, coverage: 'NOT_ANALYSED' as const, limitations: [] };
  });
  readonly threadRows = computed(() => {
    const execution = this.currentExecution();
    return execution ? inspectorThreadRows(execution.snapshot, this.selectedEventId(), this.documentId) : [];
  });
  readonly coverageMessage = computed(() => {
    const coverage = this.currentExecution()?.snapshot.coverage;
    if (!coverage) return '';
    const missing = [
      !coverage.knowledge && this.characterId ? 'conocimiento' : '',
      !coverage.timeline ? 'cronología/estados' : '',
      !coverage.plot ? 'hilos' : '',
      !coverage.promises ? 'promesas' : '',
    ].filter(Boolean);
    return missing.length ? `Cobertura parcial: no está disponible ${missing.join(', ')}.` : '';
  });
  private requestGeneration = 0;
  private sourceRevisionKey: string | null = null;
  private open = false;

  ngOnChanges(changes: SimpleChanges): void {
    if(changes['characterId']||changes['characterName'])this.subjectRevision.update(value=>value+1);
    if (changes['projectId']) {
      this.requestGeneration++;
      this.executionState.set(null);
      this.error.set('');
      this.stale.set(false);
      this.loading.set(false);
    }
    if (changes['sourceRevision'] && !changes['sourceRevision'].firstChange) {
      const next = String(this.sourceRevision ?? '');
      if (this.sourceRevisionKey !== null && next !== this.sourceRevisionKey) {
        this.requestGeneration++;
        this.loading.set(false);
        this.stale.set(true);
        if (this.open) queueMicrotask(() => void this.load(true));
      }
      this.sourceRevisionKey = next;
    }
    if (changes['execution'] && this.execution) {
      this.executionState.set(this.execution);
      this.stale.set(false);
      this.error.set('');
      if (this.sourceRevision !== null) this.sourceRevisionKey = String(this.sourceRevision);
    }
    if (changes['documentId'] || changes['linkedEventId'] || changes['allowDocumentFallback'] || changes['execution'] || changes['projectId']) {
      const events = this.execution?.snapshot.timelineEvents ?? this.executionState()?.snapshot.timelineEvents ?? [];
      this.selectedEventId.set(inspectorInitialEvent(events, this.documentId, this.linkedEventId, this.allowDocumentFallback)?.id ?? null);
    }
  }

  onToggle(event: Event): void {
    this.open = (event.currentTarget as HTMLDetailsElement).open;
    if (this.open && !this.currentExecution() && !this.loading()) void this.load(true);
  }

  @HostListener('window:online')
  onOnline(): void {
    if (this.open) this.refresh();
  }

  selectEvent(value: string): void { this.selectedEventId.set(value || null); }

  refresh(): void { void this.load(true); }
  showForCharacter(id:string|null,name:string):void {
    this.characterId=id;this.characterName=name;this.subjectRevision.update(value=>value+1);this.open=true;
    const details=this.host.nativeElement.querySelector('details');if(details)details.open=true;
    if(!this.currentExecution()&&!this.loading())this.refresh();
    details?.scrollIntoView({block:'nearest'});
  }

  private async load(force: boolean): Promise<void> {
    if (!this.projectId || this.loading()) return;
    if (this.execution && !force && !this.stale()) return;
    const generation = ++this.requestGeneration;
    const projectId = this.projectId;
    this.loading.set(true); this.error.set('');
    try {
      const result = await this.compiler.compile(projectId, { force });
      if (generation !== this.requestGeneration || projectId !== this.projectId) return;
      this.executionState.set(result); this.stale.set(false);
      if (this.sourceRevision !== null) this.sourceRevisionKey = String(this.sourceRevision);
      if (!this.selectedEventId()) this.selectedEventId.set(inspectorInitialEvent(result.snapshot.timelineEvents, this.documentId, this.linkedEventId, this.allowDocumentFallback)?.id ?? null);
    } catch {
      if (generation === this.requestGeneration) this.error.set('No se pudieron consultar los datos del Story Compiler. La escritura no se ha interrumpido.');
    } finally {
      if (generation === this.requestGeneration) this.loading.set(false);
    }
  }

  knowledgeLabel(status: string): string { return KNOWLEDGE_LABELS[status] ?? status; }
  propertyLabel(property: string): string {
    return ({ LOCATION: 'Ubicación', LIFE_STATUS: 'Estado vital', OWNER: 'Propiedad', TRANSFORMATION: 'Transformación', POWER_ACQUIRED: 'Poder', RELATIONSHIP: 'Relación' } as Record<string, string>)[property] ?? property;
  }
  threadStatusLabel(status: string): string { return ({ PLANNED: 'Planeado', ACTIVE: 'Activo', PAUSED: 'En pausa', RESOLVED: 'Cerrado', DROPPED: 'Abandonado', ARCHIVED: 'Archivado' } as Record<string, string>)[status] ?? status; }
  setupStatusLabel(status: string): string { return ({ OPEN: 'Pendiente según el registro', PLANNED: 'Planeado', INTENTIONAL: 'Abierto intencionalmente', RESOLVED: 'Resuelto' } as Record<string, string>)[status] ?? status; }
  promiseStatusLabel(status: string): string { return ({ OPEN: 'Pendiente según el registro', PLANNED: 'Planeada', FULFILLED: 'Cumplida', WAIVED: 'Retirada' } as Record<string, string>)[status] ?? status; }
  beatLabel(type: string): string { return ({ SETUP: 'Setup', SEED: 'Semilla', QUESTION: 'Pregunta', CLUE: 'Pista', REVELATION: 'Revelación', RESOLUTION: 'Cierre', PROMISE: 'Promesa', FULFILLMENT: 'Cumplimiento' } as Record<string, string>)[type] ?? 'Beat'; }
  journeyKindLabel(kind: string): string {
    return ({ MENTION: 'Mención', PHYSICAL_PRESENCE: 'Presencia', EVENT_PARTICIPATION: 'Participación', STATE_CHANGE: 'Estado', RELATIONSHIP_CHANGE: 'Relación', KNOWLEDGE_ACQUIRED: 'Conocimiento' } as Record<string, string>)[kind] ?? kind;
  }
  journeyOrderLabel(presentation: number | null, story: number | null, mode: string | null): string {
    const parts = [presentation === null ? 'orden de lectura desconocido' : `orden de lectura ${presentation}`, story === null ? 'tiempo desconocido' : `tiempo ${story}`];
    if (mode && mode !== 'CANONICAL') parts.push(mode.toLowerCase());
    return uiText("· {p0}", {p0: (parts.join(' · '))});
  }
  orderLabel(order: string): string {
    return ({ BEFORE: 'antes', AFTER: 'después', SAME: 'misma posición', SIMULTANEOUS: 'simultáneo', UNKNOWN: 'desconocido' } as Record<string, string>)[order] ?? order;
  }
  sourceLabel(eventId: string | null): string {
    if (!eventId) return uiText("· sin evento fuente vinculado");
    const event = this.events().find(item => item.id === eventId);
    return event ? `· Fuente: ${event.title}` : '· Fuente no disponible en esta proyección';
  }
  sourceRoute(eventId: string | null, documentId?: string | null): string[] | null {
    return inspectorSourceRoute(this.projectId, eventId, documentId ?? null, this.events());
  }
  multipleStates(): boolean {
    const seen = new Set<string>();
    for (const row of this.stateRows()) {
      if (seen.has(row.property)) return true;
      seen.add(row.property);
    }
    return false;
  }
}
