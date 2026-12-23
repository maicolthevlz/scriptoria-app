import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProgressionAccessService } from '../gamification/progression-access.service';
import { ProgressionFeature } from '../gamification/progression-catalog';
import { isExtraWritingFeature } from '../gamification/writing-reward-features';
import { WRITING_TOOL_DESCRIPTIONS } from './writing-tool-descriptions';
import { GamificationService } from '../gamification/gamification.service';
import { SprintRoomComponent } from '../writing-engine/sprint-room.component';
import { DeskPreset, DESK_PRESETS, WriterToolState, creativeBundle, deadlinePlan, goalProgress, readingEstimate, textStatistics, wordAllocation, writerToolState } from './writing-reward-tools.models';
import {DocumentStatisticsComponent} from './document-statistics.component';
import {ProductivityWorkspaceComponent} from './productivity-workspace.component';
import {isProductivityFeature} from './productivity.models';
import type {WritingSession} from './writing.models';

export type WritingToolAction='FOCUS'|'TYPEWRITER'|'ASSISTANT'|'DICTATE'|'RETURN_TO_EDITOR'|DeskPreset;
@Component({selector:'app-writing-reward-tool',standalone:true,imports:[RouterLink,SprintRoomComponent,DocumentStatisticsComponent,ProductivityWorkspaceComponent],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`
 <section class="kit" [attr.data-feature]="feature()">
  <p class="hint">{{description()}}</p>
  @if (!access.has(feature())) {<p>{{access.requirement(feature())}} · <a routerLink="/recompensas" [queryParams]="{vista:'tienda'}">{{ tr('Abrir tienda') }}</a></p>}
  @else {
   @if(productivityFeature();as productivity){@defer(on immediate){<app-productivity-workspace [feature]="productivity" [projectId]="projectId()" [documentId]="documentId()" [notes]="notes()" [session]="session()" [lastSession]="lastSession()" [words]="sessionWords()" [activeSeconds]="activeSeconds()" (resumed)="action.emit('RETURN_TO_EDITOR')" />}}
   @else{
   @switch (feature()) {
    @case ('AMBIENCE') {<p>{{ tr('Ambientes y sonidos usan tu equipamiento y los controles existentes.') }}</p><a routerLink="/settings">{{ tr('Elegir ambiente y ajustar efectos') }}</a>}
    @case ('HEATMAP') {<a routerLink="/gamification/stats">{{ tr('Abrir mapa de actividad') }}</a>}
    @case ('GEMINI') {<p>{{ tr('La Musa conserva sus límites de uso y proveedor; abrirla no consume una solicitud.') }}</p><button type="button" (click)="runAction('ASSISTANT')">{{ tr('Abrir La Musa') }}</button>}
    @case ('DICTATION') {<p>{{ tr('Usa el dictado del dispositivo y su permiso de micrófono; disponible según plataforma.') }}</p><button type="button" (click)="runAction('DICTATE')">{{ tr('Iniciar / detener dictado') }}</button>}
    @case ('MASTER_PACK') {<a routerLink="/recompensas">{{ tr('Ver colección y equipamiento del maestro') }}</a>}
    @case ('SPRINT_ROOMS') {<p>{{ tr('Las salas usan el sprint existente y requieren conexión; no crean XP por pulsar botones.') }}</p><app-sprint-room [words]="words()" />}
    @case ('FOCUS_MODE') {<button type="button" (click)="runAction('FOCUS')">{{ tr('Alternar modo enfoque') }}</button>}
    @case ('TYPEWRITER_MODE') {<button type="button" (click)="runAction('TYPEWRITER')">{{ tr('Alternar typewriter') }}</button>}
    @case ('READER_MODE') {<a [routerLink]="['/projects',projectId(),'leer']" [queryParams]="{documentId:documentId()}">{{ tr('Abrir lectura limpia') }}</a>}
    @case ('WEEKLY_GOALS') {<a routerLink="/gamification/goals">{{ tr('Ver y editar metas semanales') }}</a>}
    @case ('SCENE_CARDS') {<a [routerLink]="['/projects',projectId(),'story-cards']">{{ tr('Abrir tarjetas de escena') }}</a>}
    @case ('SCOPED_GOALS') {
     <label>{{ tr('Meta de este documento (capítulo / escena)') }}<input type="number" min="50" max="1000000" [value]="state().wordGoal ?? ''" (change)="numberState('wordGoal',$event)" /></label>
     @if (goal(); as value) {<progress max="100" [value]="value.percent" [attr.aria-label]="tr('Progreso de la meta')"></progress><p>{{ tr('{p0} % · faltan {p1} palabras', {p0: (value.percent), p1: (value.remaining)}) }}</p>}
     <button type="button" (click)="patch({wordGoal:null})">{{ tr('Quitar meta') }}</button><p>{{ tr('No se interpreta como tiempo narrativo ni paga XP al configurarla.') }}</p>
    }
    @case ('WEEKLY_PLANNER') {
     <label>{{ tr('Palabras de la semana') }}<input type="number" min="100" max="1000000" [value]="state().weeklyWords" (change)="numberState('weeklyWords',$event)" /></label>
     <label>{{ tr('Días disponibles') }}<input type="number" min="1" max="7" [value]="state().writingDays" (change)="numberState('writingDays',$event)" /></label>
     <ol>@for (value of weeklyPlan(); track $index) {<li>{{ tr('Día {p0}: {p1} palabras', {p0: ($index+1), p1: (value)}) }}</li>}</ol><a routerLink="/gamification/goals">{{ tr('Aplicar una meta global desde Metas') }}</a>
    }
    @case ('WRITING_SCHEDULE') {
     <label>{{ tr('Fecha objetivo') }}<input type="date" [value]="state().deadline" (change)="patch({deadline:value($event)})" /></label>
     @if(state().wordGoal===null) {<label>{{ tr('Palabras pendientes para este cálculo') }}<input type="number" min="0" max="1000000" [value]="budget()" (change)="budget.set(number($event))" /></label><p>{{ tr('Cantidad de planificación temporal; no crea una meta ni modifica tu manuscrito.') }}</p>}
     @if (schedule(); as plan) {<p>{{ tr('{p0} días · {p1} palabras por día para tu meta pendiente', {p0: (plan.days), p1: (plan.wordsPerDay)}) }}</p>}
     @else {<p>{{ tr('Define una fecha válida, de hoy en adelante. Usa la meta pendiente si existe o la cantidad de este cálculo. Calendario UTC; sin recordatorios externos.') }}</p>}
    }
    @case ('BEAT_BUDGET') {
     <label>{{ tr('Palabras a repartir') }}<input type="number" min="1" max="1000000" [value]="budget()" (change)="budget.set(number($event))" /></label>
     <label>{{ tr('Beats (1–30)') }}<input type="number" min="1" max="30" [value]="beats()" (change)="beats.set(number($event))" /></label>
     <ol>@for (value of beatPlan(); track $index) {<li>{{ tr('Beat {p0}: {p1} palabras', {p0: ($index+1), p1: (value)}) }}</li>}</ol><p>{{ tr('Plan sugerido; no crea eventos ni cambia los beats registrados.') }}</p>
    }
    @case ('READING_PACE') {
     <label>{{ tr('Ritmo de lectura (80–600 palabras/min)') }}<input type="number" min="80" max="600" [value]="state().readingWpm" (change)="numberState('readingWpm',$event)" /></label><p>{{ tr('{p0} segundos estimados · {p1} palabras', {p0: (readingSeconds()), p1: (words())}) }}</p><p>{{ tr('Estimación configurable, no una evaluación literaria.') }}</p>
    }
    @case ('FOCUS_PRESETS') {<div class="actions">@for (key of presetKeys; track key) {<button type="button" (click)="runAction(key)">{{presets[key].label}}</button>}</div><p>{{ tr('No cambia tu tema, fondo, marco ni fuente equipada.') }}</p>}
    @case ('TEXT_STATS') {
     @defer(on immediate){<app-document-statistics [text]="text()" />}
    }
    @case ('SESSION_INSIGHTS') {<dl><dt>{{ tr('Palabras de la sesión') }}</dt><dd>{{sessionWords()}}</dd><dt>{{ tr('Segundos activos') }}</dt><dd>{{activeSeconds()}}</dd><dt>{{ tr('Palabras/min activo') }}</dt><dd>{{sessionPace() ?? tr('Sin muestra suficiente')}}</dd></dl><p>{{ tr('Métricas locales de la sesión abierta; no son un recibo de XP.') }}</p>}
    @case ('SESSION_RECAP') {<pre>{{recap()}}</pre><button type="button" (click)="copy(recap())">{{ tr('Copiar resumen sin manuscrito') }}</button>}
    @case ('WRITING_RECORDS') {
     @if (gamification.progression(); as data) {<dl><dt>{{ tr('Mejor día de la muestra') }}</dt><dd>{{ tr('{p0} palabras', {p0: (data.records.bestDayWords)}) }}</dd><dt>{{ tr('Sesión más larga') }}</dt><dd>{{data.records.longestSessionSeconds}} s</dd><dt>{{ tr('Más palabras por sesión') }}</dt><dd>{{data.records.mostWordsInSession}}</dd></dl>}
     <a routerLink="/gamification/stats">{{ tr('Ver récords y estadísticas') }}</a>
    }
    @case ('WEEKLY_REVIEW') {
     @if (gamification.progression(); as data) {<p>{{data.weekly.periodStart}} → {{data.weekly.periodEnd}}</p><dl><dt>{{ tr('Palabras') }}</dt><dd>{{data.weekly.wordsWritten}}</dd><dt>{{ tr('Sesiones completadas') }}</dt><dd>{{data.weekly.sessionsCompleted}}</dd><dt>{{ tr('Revisiones resueltas') }}</dt><dd>{{data.weekly.revisionsResolved}}</dd><dt>{{ tr('Días activos') }}</dt><dd>{{data.weekly.activeDays}}</dd></dl>}
     @else {<p>{{ tr('No hay una semana verificada disponible.') }} <button type="button" (click)="loadStatistics()">{{ tr('Actualizar con conexión') }}</button></p>}
    }
    @case ('FAVORITE_HOUR') {
     @if (gamification.progression()?.records?.favoriteHour; as hour) {<p>{{ tr('{p0} · {p1} sesiones significativas registradas', {p0: (hour.hour === null ? tr('Sin muestra suficiente') : hour.hour + ':00 UTC'), p1: (hour.sessions)}) }}</p>}
     @else {<p>{{ tr('Necesitamos al menos tres sesiones significativas con fecha válida.') }} <button type="button" (click)="loadStatistics()">{{ tr('Actualizar con conexión') }}</button></p>}
     <p>{{ tr('Frecuencia de inicio, no «la mejor hora» ni recomendación obligatoria. La muestra del dashboard cubre hasta 84 días / 5.000 sesiones.') }}</p>
    }
    @default {
     @if (feature()==='TITLE_IDEAS') {<label>{{ tr('Palabra o idea central') }}<input maxlength="80" [value]="topic()" (input)="topic.set(value($event))" /></label>}
     <button type="button" (click)="generate()">{{generated().length ? tr('Otra propuesta') : tr('Generar propuesta offline')}}</button>
     @if (generated().length) {
      <ul>@for (line of generated(); track $index) {<li>{{line}}</li>}</ul>
      <div class="actions"><button type="button" (click)="copy(generated().join('
'))">{{ tr('Copiar') }}</button><button type="button" (click)="appendProposal()">{{ tr('Añadir propuesta a notas') }}</button></div>
      @if (feature()==='REVISION_CHECKLISTS') {<button type="button" (click)="patch({checklist:generated().map(checklistItem)})">{{ tr('Guardar lista en este documento') }}</button>}
     }
     @if (feature()==='REVISION_CHECKLISTS' && state().checklist.length) {<div class="checklist">@for (item of state().checklist; track $index) {<label><input type="checkbox" [checked]="item.done" (change)="toggleItem($index)" />{{item.label}}</label>}</div>}
     <p>{{ tr('Propuesta local, no canon confirmado. Nada se inserta en tu manuscrito automáticamente.') }}</p>
    }
   }
  }
  }
  @if (notice()) {<p role="status">{{tr(notice())}}</p>}
 </section>`,
 styles:[`.kit{padding:8px 0}.hint{color:var(--scr-text-secondary)}button,a{display:inline-flex;align-items:center;min-height:44px;box-sizing:border-box;padding:8px 12px;border:1px solid var(--scr-border);border-radius:8px;background:var(--scr-panel-strong);color:var(--scr-text-primary);font:inherit}a{color:var(--scr-primary)}label{display:block;margin:12px 0}input:not([type=checkbox]){display:block;max-width:100%;width:100%;box-sizing:border-box;padding:10px;background:var(--scr-bg);color:inherit;border:1px solid var(--scr-border);border-radius:8px}dl{display:grid;grid-template-columns:1fr auto;gap:8px}dd{margin:0;font-weight:600}.actions{display:flex;flex-wrap:wrap;gap:8px}pre{white-space:pre-wrap;overflow-wrap:anywhere}.checklist label{display:flex;align-items:center;gap:8px;min-height:44px}progress{width:100%}li{margin:8px 0}p{font-size:.9rem}button:focus-visible,a:focus-visible{outline:2px solid var(--scr-primary);outline-offset:2px}`]})
export class WritingRewardToolComponent {
  readonly tr = uiText;

 readonly access=inject(ProgressionAccessService);
 readonly gamification=inject(GamificationService);
 readonly feature=input.required<ProgressionFeature>();readonly text=input('');readonly notes=input('');readonly words=input(0);
 readonly sessionWords=input(0);readonly activeSeconds=input(0);readonly projectId=input('');readonly documentId=input('');
 readonly session=input<WritingSession|null>(null);readonly lastSession=input<WritingSession|null>(null);
 readonly productivityFeature=computed(()=>isProductivityFeature(this.feature())?this.feature() as import('./productivity.models').ProductivityFeature:null);
 readonly state=input<WriterToolState>(writerToolState(null));readonly stateChange=output<WriterToolState>();readonly notesChange=output<string>();readonly action=output<WritingToolAction>();
 readonly topic=signal('');readonly generated=signal<string[]>([]);readonly notice=signal('');readonly statistics=signal<ReturnType<typeof textStatistics>|null>(null);
 readonly budget=signal(1000);readonly beats=signal(5);readonly presetKeys:DeskPreset[]=['DRAFT','DEEP','REVIEW','PLAN'];readonly presets=DESK_PRESETS;
 readonly description=computed(()=>isExtraWritingFeature(this.feature()) ? WRITING_TOOL_DESCRIPTIONS[this.feature() as keyof typeof WRITING_TOOL_DESCRIPTIONS] : 'Abre la función existente; se conserva su disponibilidad y equipamiento.');
 readonly goal=computed(()=>goalProgress(this.words(),this.state().wordGoal));readonly weeklyPlan=computed(()=>wordAllocation(this.state().weeklyWords,this.state().writingDays));
 readonly beatPlan=computed(()=>wordAllocation(this.budget(),this.beats()));readonly readingSeconds=computed(()=>readingEstimate(this.words(),this.state().readingWpm));
 readonly schedule=computed(()=>deadlinePlan(this.state().wordGoal===null?Math.max(0,Math.min(1_000_000,this.budget())):Math.max(0,this.state().wordGoal!-this.words()),this.state().deadline));
 readonly sessionPace=computed(()=>this.activeSeconds()>=60?Math.round(this.sessionWords()*60/this.activeSeconds()):null);
 readonly recap=computed(()=>`Sesión local\n${this.sessionWords()} palabras\n${this.activeSeconds()} segundos activos\n${this.sessionPace() ?? 'Sin muestra suficiente'} palabras/min activo\nEstimación; consulta Progreso para XP confirmado.`);
 readonly checklistItem=(label:string)=>({label,done:false});
 constructor(){effect(()=>{this.feature();this.generated.set([]);this.notice.set('');this.statistics.set(null);});}
 value(event:Event):string{return(event.target as HTMLInputElement).value;}
 number(event:Event):number{const value=Number(this.value(event));return Number.isFinite(value)?value:0;}
 numberState(key:'wordGoal'|'weeklyWords'|'writingDays'|'readingWpm',event:Event):void{this.patch({[key]:this.number(event)});}
 patch(patch:Partial<WriterToolState>):void{if(this.access.has(this.feature()))this.stateChange.emit(writerToolState({...this.state(),...patch}));}
 toggleItem(index:number):void{this.patch({checklist:this.state().checklist.map((item,i)=>i===index?{...item,done:!item.done}:item)});}
 runAction(action:WritingToolAction):void{if(this.access.has(this.feature()))this.action.emit(action);}
 generate():void{if(this.access.has(this.feature()))this.generated.set(creativeBundle(this.feature(),Math.floor(Math.random()*64),this.topic()));}
 capture():void{if(this.access.has(this.feature()))this.statistics.set(textStatistics(this.text()));}
 appendProposal():void{
  if(!this.access.has(this.feature())||!this.generated().length)return;
  const next=`${this.notes()}\n\nPropuesta de herramienta local (no canon):\n${this.generated().join('\n')}`.trim();
  if(next.length>10000){this.notice.set(uiText("Las notas superarían 10.000 caracteres. Copia la propuesta; no se recortó ni reemplazó nada."));return;}
  this.notesChange.emit(next);this.notice.set(uiText("Propuesta añadida a tus notas; usa el autosave existente."));
 }
 async copy(text:string):Promise<void>{try{await navigator.clipboard.writeText(text);this.notice.set(uiText("Copiado por tu solicitud."));}catch{this.notice.set(uiText("El navegador no permitió copiar. Puedes seleccionar el texto."));}}
 async loadStatistics():Promise<void>{if(this.access.has(this.feature())&&!this.gamification.loading())await this.gamification.loadDashboard();}
}
