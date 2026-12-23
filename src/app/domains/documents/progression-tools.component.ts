import {uiText} from '../../shared/i18n/ui-locale';
import { SIMPLE_RECOMMENDED_TOOLS, matchesToolSearch } from '../../core/experience-presentation.policy';
import { ProjectExperienceService } from '../../core/project-experience.service';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import { inject as experienceInject } from '@angular/core';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProgressionAccessService } from '../gamification/progression-access.service';
import { PROGRESSION_FEATURES, ProgressionFeature } from '../gamification/progression-catalog';
import { creativeNames, literalMatches, paragraphRhythm } from './progression-tools.models';
import { BASE_WRITING_FEATURES, EXTRA_WRITING_FEATURES } from '../gamification/writing-reward-features';
import { WritingRewardToolComponent, WritingToolAction } from './writing-reward-tool.component';
import { WriterToolState, writerToolState } from './writing-reward-tools.models';
import {CREATIVE_WORKSHOP_FEATURES,isCreativeWorkshopFeature,type CreativeWorkshopFeature} from '../gamification/creative-workshop-features';
import {CreativeWorkshopComponent} from './creative-workshop.component';
import {CREATIVE_WORKSHOP_CATALOG} from './creative-workshop.catalog';
import {WRITING_TOOL_PRESENTATION} from './writing-tool-presentation';
import {SMART_WRITER_FEATURES,type SmartWriterFeature} from '../gamification/smart-writer-features';
import type {SmartStudioTool} from './smart-studio.models';
import type {ReplaceRequest,RichReplacePreview} from './rich-replace-preview';
import {ReplacementPreviewComponent} from './replacement-preview.component';
import type {WritingSession} from './writing.models';

export const EDITOR_REWARD_TOOL_KEYS:readonly ProgressionFeature[]=['NAMES','ADVANCED_SEARCH','FLOATING_NOTES','ADVANCED_TTS','RHYTHM','AMBIENCE','HEATMAP','DICTATION','GEMINI','MASTER_PACK',
 ...Object.keys(BASE_WRITING_FEATURES) as (keyof typeof BASE_WRITING_FEATURES)[], ...Object.keys(EXTRA_WRITING_FEATURES) as (keyof typeof EXTRA_WRITING_FEATURES)[], ...Object.keys(CREATIVE_WORKSHOP_FEATURES) as CreativeWorkshopFeature[],...Object.keys(SMART_WRITER_FEATURES) as SmartWriterFeature[]];

@Component({
 selector:'app-progression-tools',standalone:true,imports:[AdvancedSectionComponent, RouterLink,WritingRewardToolComponent,CreativeWorkshopComponent,ReplacementPreviewComponent],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`
 <aside class="tools" [class.floating]="floating() && selected()==='FLOATING_NOTES'" [attr.aria-label]="tr('Herramientas de progresión')">
  <header><strong>{{ tr('Herramientas de escritura') }}</strong><button type="button" (click)="closed.emit()" [attr.aria-label]="tr('Cerrar herramientas')">×</button></header>
  <label>{{ tr('Buscar herramientas') }}<input type="search" [value]="toolSearch()" (input)="toolSearch.set(value($event))" [placeholder]="tr('Nombre de la herramienta')" /></label>
  <label>{{ tr('Herramienta') }}<select [value]="selected()" (change)="selectValue(value($event))">
   <optgroup [label]="tr('Recomendadas y favoritas')">@for(key of recommendedKeys();track key){<option [value]="key">{{catalog[key].name}}</option>}</optgroup>
   @if(experience.advanced() || showAdvancedTools() || toolSearch().trim()){
    @for (group of groups; track group) {<optgroup [label]="group">@for (key of groupKeys(group); track key) {<option [value]="key" [selected]="selected()===key">{{catalog[key].name}}</option>}</optgroup>}
   }
  </select></label>
  @if(!experience.advanced()){<button type="button" [attr.aria-expanded]="showAdvancedTools()" (click)="showAdvancedTools.set(!showAdvancedTools())">{{ tr('Herramientas avanzadas') }}</button>}
  <button type="button" [attr.aria-pressed]="favoriteTools().includes(selected())" (click)="toggleToolFavorite()">{{favoriteTools().includes(selected())?tr('Quitar de favoritas'):tr('Guardar herramienta favorita')}}</button>
  @if (access.loading()) {<p role="status">{{ tr('Verificando tus desbloqueos…') }}</p>}
  @if (access.error()) {<p role="status">{{tr(access.error())}} <button type="button" (click)="access.refresh()">{{ tr('Reintentar') }}</button></p>}
  @if (!access.has(selected())) {<p>{{access.requirement(selected())}} · <a routerLink="/recompensas">{{ tr('Ver recompensas') }}</a></p>}
  @else {
   @switch (selected()) {
    @case ('SMART_LINKS') {<p>{{ tr('Resalta coincidencias del universo en los bloques visibles. Vincular siempre requiere tu decisión; los homónimos ofrecen opciones.') }}</p><button type="button" (click)="smartAction.emit('SMART_LINKS')">{{ tr('Activar enlaces inteligentes') }}</button>}
    @case ('QUICK_ENTITY_PREVIEW') {<p>{{ tr('Toca una referencia del manuscrito para consultar su ficha y apariciones sin salir del editor.') }}</p><button type="button" (click)="smartAction.emit('QUICK_ENTITY_PREVIEW')">{{ tr('Activar vista rápida') }}</button>}
    @case ('UNIVERSE_AUTOCOMPLETE') {<p>{{ tr('Sugiere nombres y aliases mientras escribes, sin consultas por pulsación ni IA.') }}</p><button type="button" (click)="smartAction.emit('UNIVERSE_AUTOCOMPLETE')">{{ tr('Activar autocompletado') }}</button>}
    @case ('NAMES') {
     <p>{{ tr('Compara propuestas con tu universo, conserva favoritas y crea una ficha solo al confirmar. El historial pertenece a este documento y usa su autosave.') }}</p>
     <button type="button" (click)="studioAction.emit('NAMES')">{{ tr('Abrir laboratorio de nombres') }}</button>
    }
    @case ('ADVANCED_SEARCH') {
     <label>{{ tr('Buscar texto literal') }}<input maxlength="500" [value]="query()" (input)="query.set(value($event))" /></label>
     <label>{{ tr('Reemplazo') }}<input maxlength="2000" [value]="replacement()" (input)="replacement.set(value($event))" /></label>
     <scr-advanced-section [label]="tr('Opciones de búsqueda')"><label><input type="checkbox" [checked]="sensitive()" (change)="sensitive.set(checked($event))" />  {{ tr('Distinguir mayúsculas') }}</label>
     <label><input type="checkbox" [checked]="wholeWord()" (change)="wholeWord.set(checked($event))" />  {{ tr('Palabra completa') }}</label>
</scr-advanced-section>     <p>{{ tr('Documento actual · búsqueda literal, sin regex. Preparar no cambia el manuscrito.') }}</p>
     <button type="button" [disabled]="!richEditor() || !query()" (click)="replaceRequested.emit({query:query(),replacement:replacement(),sensitive:sensitive(),wholeWord:wholeWord()})">{{ tr('Preparar vista previa') }}</button>
     @if(matchingPreview();as preview){@defer(on immediate){<app-replacement-preview [preview]="preview" (confirmed)="replacementConfirmed.emit($event)" />}}
     @if (!richEditor()) {<p>{{ tr('Este editor especializado no admite reemplazo enriquecido. No se modificará su estructura.') }}</p>}
    }
    @case ('FLOATING_NOTES') {
     <button type="button" [attr.aria-pressed]="floating()" (click)="floating.set(!floating())">{{floating()?tr('Anclar al documento'):tr('Flotar junto al editor')}}</button>
     <label>{{ tr('Notas del documento') }}<textarea rows="5" maxlength="10000" [value]="notes()" (input)="notesChange.emit(value($event))"></textarea></label>
     <p>{{ tr('Usa el autosave y las notas existentes del documento, no una copia aparte.') }}</p>
    }
    @case ('ADVANCED_TTS') {
     <scr-advanced-section [label]="tr('Elegir voz')"><button type="button" (click)="loadVoices()">{{ tr('Cargar voces del dispositivo') }}</button>
     <label>{{ tr('Voz') }}<select [value]="voiceUri()" (change)="voiceUri.set(value($event))"><option value="">{{ tr('Predeterminada del sistema') }}</option>@for (voice of voices(); track voice.voiceURI) {<option [value]="voice.voiceURI">{{voice.name}} · {{voice.lang}}</option>}</select></label>
</scr-advanced-section>     <label>{{ tr('Velocidad') }} <input type="range" min="0.6" max="1.5" step="0.1" [value]="rate()" (input)="rate.set(+value($event))" /> {{rate()}}×</label>
     <button type="button" [disabled]="!canSpeak() || !text().trim()" (click)="read()">{{ tr('Leer') }}</button>
     <button type="button" [disabled]="!speaking()" (click)="pause()">{{ tr('Pausar / continuar') }}</button>
     <button type="button" [disabled]="!speaking()" (click)="stop()">{{ tr('Detener') }}</button>
     <p>{{ tr('Solo voces locales del dispositivo: no se envía el texto a La Musa ni se seleccionan voces remotas. Instala una voz local si tu sistema no dispone de ninguna.') }}</p>
    }
    @case ('RHYTHM') {
     <p>{{ tr('Extensión de párrafos: descripción del ritmo, no puntuación literaria.') }}</p>
     <div class="rhythm">@for (row of rhythmPage(); track row.index) {<div><span>{{row.index}}</span><meter min="0" [max]="rhythmMax()" [value]="row.words" [attr.aria-label]="tr('Párrafo {p0}: {p1} palabras', {p0: (row.index), p1: (row.words)})"></meter><span>{{row.words}}</span></div>}</div>
     <button type="button" [disabled]="page()===0" (click)="page.set(page()-1)">{{ tr('Anterior') }}</button>
     <button type="button" [disabled]="(page()+1)*40>=rhythm().length" (click)="page.set(page()+1)">{{ tr('Siguiente') }}</button>
    }
    @default {
     @if(activeWorkshop();as feature) {
      @defer(on immediate) {<app-creative-workshop [feature]="feature" [state]="toolState()" [text]="text()" [words]="words()" [notes]="notes()" (stateChange)="toolStateChange.emit($event)" (notesChange)="notesChange.emit($event)" />}
     } @else {
     @defer (on immediate) {
      <app-writing-reward-tool [feature]="selected()" [text]="text()" [notes]="notes()" [words]="words()"
       [sessionWords]="sessionWords()" [activeSeconds]="activeSeconds()" [session]="session()" [lastSession]="lastSession()" [projectId]="projectId()" [documentId]="documentId()" [state]="toolState()"
       (stateChange)="toolStateChange.emit($event)" (notesChange)="notesChange.emit($event)" (action)="toolAction.emit($event)" />
     }
     }
    }
   }
  }
  @if (notice()) {<p role="status">{{tr(notice())}}</p>}
 </aside>`,
 styles:[`:host{display:block}.tools{margin:12px 0;padding:16px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);background:var(--scr-panel-bg);color:var(--scr-text-primary)}.tools.floating{position:fixed;z-index:80;right:16px;bottom:calc(80px + env(safe-area-inset-bottom));width:min(360px,calc(100vw - 32px));max-height:50dvh;overflow:auto;box-sizing:border-box;box-shadow:var(--scr-shadow-soft)}header{display:flex;justify-content:space-between;align-items:center}nav{display:flex;gap:6px;overflow-x:auto;margin:12px 0}button,a{min-height:44px}button{padding:8px 12px;border:1px solid var(--scr-border);border-radius:8px;background:var(--scr-panel-strong);color:inherit}button[aria-pressed=true]{border-color:var(--scr-primary)}button:disabled{opacity:.5}label{display:block;margin:10px 0}input:not([type=checkbox]),textarea,select{display:block;width:100%;box-sizing:border-box;padding:8px;color:inherit;background:var(--scr-bg);border:1px solid var(--scr-border);border-radius:8px}p{font-size:var(--scr-type-small);color:var(--scr-muted)}a{color:var(--scr-primary)}.rhythm>div{display:grid;grid-template-columns:32px 1fr 48px;gap:8px;align-items:center}meter{width:100%}`],
})
export class ProgressionToolsComponent implements OnDestroy, OnInit {
  readonly tr = uiText;

  readonly experience = experienceInject(ProjectExperienceService);
 readonly access=inject(ProgressionAccessService);
 readonly text=input('');readonly notes=input('');readonly richEditor=input(false);
 readonly initialTool=input<ProgressionFeature>('NAMES');readonly words=input(0);readonly sessionWords=input(0);readonly activeSeconds=input(0);
 readonly session=input<WritingSession|null>(null);readonly lastSession=input<WritingSession|null>(null);
 readonly projectId=input('');readonly documentId=input('');readonly toolState=input<WriterToolState>(writerToolState(null));
 readonly toolStateChange=output<WriterToolState>();readonly toolAction=output<WritingToolAction>();
 readonly closed=output<void>();readonly notesChange=output<string>();
 readonly smartAction=output<SmartWriterFeature>();
 readonly studioAction=output<SmartStudioTool>();
 readonly replaceRequested=output<ReplaceRequest>();readonly replacementPreview=input<RichReplacePreview|null>(null);readonly replacementConfirmed=output<number[]>();
 readonly toolSearch=signal('');readonly showAdvancedTools=signal(false);
 readonly favoriteTools=signal<readonly string[]>(this.readToolFavorites());
 private readToolFavorites():readonly string[]{try{const data=JSON.parse(localStorage.getItem('scriptoria.tool-favorites.v1')??'[]');return Array.isArray(data)?data.filter((k):k is string=>typeof k==='string'&&EDITOR_REWARD_TOOL_KEYS.includes(k as ProgressionFeature)):[];}catch{return [];}}
 toggleToolFavorite():void{const key=this.selected();this.favoriteTools.update(keys=>keys.includes(key)?keys.filter(k=>k!==key):[...keys,key]);try{localStorage.setItem('scriptoria.tool-favorites.v1',JSON.stringify(this.favoriteTools()));}catch{/* The choice remains available in this session. */}}
 readonly recommendedKeys=computed(()=>this.keys.filter(key=>(SIMPLE_RECOMMENDED_TOOLS.has(key)||this.favoriteTools().includes(key)||key===this.selected())&&matchesToolSearch(this.catalog[key].name,this.toolSearch())));
 readonly catalog=PROGRESSION_FEATURES;
 readonly keys=EDITOR_REWARD_TOOL_KEYS;
 readonly groups=['Universo','Productividad','Inspiración','Planificación','Lectura','Estadísticas','Revisión'];
 groupKeys(group:string):readonly ProgressionFeature[]{return this.keys.filter(key=>this.groupFor(key)===group&&!this.recommendedKeys().includes(key)&&matchesToolSearch(this.catalog[key].name,this.toolSearch()));}
 groupFor(key:ProgressionFeature):string{return Object.hasOwn(SMART_WRITER_FEATURES,key)?'Universo':isCreativeWorkshopFeature(key)?CREATIVE_WORKSHOP_CATALOG[key].group:Object.hasOwn(WRITING_TOOL_PRESENTATION,key)?WRITING_TOOL_PRESENTATION[key as keyof typeof WRITING_TOOL_PRESENTATION].group:key==='NAMES'?'Inspiración':key==='ADVANCED_TTS'?'Lectura':key==='RHYTHM'?'Estadísticas':'Revisión';}
 readonly activeWorkshop=computed(()=>isCreativeWorkshopFeature(this.selected())?this.selected() as CreativeWorkshopFeature:null);
 readonly selected=signal<ProgressionFeature>('NAMES');readonly names=signal<string[]>([]);
 readonly query=signal('');readonly replacement=signal('');readonly sensitive=signal(false);
 readonly wholeWord=signal(false);
 readonly matchingPreview=computed(()=>{const preview=this.replacementPreview(),request=preview?.request;return request&&request.query===this.query()&&request.replacement===this.replacement()&&request.sensitive===this.sensitive()&&!!request.wholeWord===this.wholeWord()?preview:null;});
  readonly rate=signal(1);readonly speaking=signal(false);readonly notice=signal('');readonly page=signal(0);
 readonly floating=signal(false);readonly voices=signal<SpeechSynthesisVoice[]>([]);readonly voiceUri=signal('');
 private speechRevision=0;
 constructor(){void this.access.refresh();effect(()=>{if(!this.access.has('ADVANCED_TTS'))this.stop();});}
 ngOnInit():void{if(this.keys.includes(this.initialTool()))this.selected.set(this.initialTool());}
 selectValue(key:string):void{if(this.keys.includes(key as ProgressionFeature))this.select(key as ProgressionFeature);}
 value(event:Event):string{return (event.target as HTMLInputElement).value;}
 checked(event:Event):boolean{return (event.target as HTMLInputElement).checked;}
 select(key:ProgressionFeature):void{this.stop();this.selected.set(key);}
 newNames():void{if(this.access.has('NAMES'))this.names.set(creativeNames(Math.floor(Math.random()*64)));}
 matchLabel():string{const matches=literalMatches(this.text(),this.query(),this.sensitive());return matches===null?'>1000; acota la búsqueda':String(matches.length);}
 readonly rhythm=computed(()=>paragraphRhythm(this.text()));
 readonly rhythmMax=computed(()=>this.rhythm().reduce((max,p)=>Math.max(max,p.words),1));
 readonly rhythmPage=computed(()=>this.rhythm().slice(this.page()*40,(this.page()+1)*40));
 canSpeak():boolean{return typeof speechSynthesis!=='undefined' && typeof SpeechSynthesisUtterance!=='undefined';}
 loadVoices():void{if(this.canSpeak())this.voices.set(speechSynthesis.getVoices().filter(voice=>voice.localService));}
 read():void{
  if(!this.access.has('ADVANCED_TTS')||!this.canSpeak())return;
  this.loadVoices();
  const voice=this.voices().find(item=>item.voiceURI===this.voiceUri())??this.voices().find(item=>item.lang.startsWith('es'))??this.voices()[0];
  if(!voice){this.notice.set(uiText("No hay voces locales disponibles. Instala una voz en el dispositivo y vuelve a cargarla."));return;}
  this.stop();const revision=++this.speechRevision;
  // Queue one small utterance at a time; never enqueue a whole novel.
  const source=this.text();let offset=0;this.speaking.set(true);
  const next=()=>{
   if(revision!==this.speechRevision)return;
   if(offset>=source.length){this.speaking.set(false);return;}
   let chunk=source.slice(offset,offset+800);
   if(offset+chunk.length<source.length && chunk.lastIndexOf(' ')>400)chunk=chunk.slice(0,chunk.lastIndexOf(' ')+1);
   offset+=chunk.length;
   const utterance=new SpeechSynthesisUtterance(chunk);utterance.lang='es';utterance.rate=this.rate();
   utterance.voice=voice;utterance.lang=voice.lang;
   utterance.onend=next;utterance.onerror=()=>{if(revision===this.speechRevision){this.speaking.set(false);this.notice.set(uiText("La voz del dispositivo no pudo continuar."));}};
   speechSynthesis.speak(utterance);
  };next();
 }
 pause():void{if(this.canSpeak()&&this.speaking())speechSynthesis.paused?speechSynthesis.resume():speechSynthesis.pause();}
 stop():void{this.speechRevision++;if(this.canSpeak()&&this.speaking())speechSynthesis.cancel();this.speaking.set(false);}
 ngOnDestroy():void{this.stop();}
}
