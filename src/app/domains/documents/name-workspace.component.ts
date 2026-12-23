import {uiText} from '../../shared/i18n/ui-locale';
import { AdvancedSectionComponent } from '../../shared/components/advanced-section.component';
import {ChangeDetectionStrategy,Component,DestroyRef,computed,effect,inject,input,output,signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {EntityRepository} from '../../data/repositories/entity.repository';
import {SessionService,humanError} from '../../core/services';
import {dataFailureKind} from '../../core/data-access-failure';
import {ProgressionAccessService} from '../gamification/progression-access.service';
import {ReferenceSuggestionService} from '../writing-surface/reference-suggestion.service';
import {ensureReferenceType} from '../writing-surface/reference-type';
import type {ReferenceCandidate} from '../writing-surface/writing-surface.models';
import type {NarrativeEntity} from '../entities/entity.models';
import {ScriptoriaIconComponent} from '../../shared/components/scriptoria-icon.component';
import {NAME_KINDS,NAME_MODES,NAME_INSPIRATIONS,NAME_FAVORITE_LIMIT,appendNameHistory,encodeNameHistory,generateNameProposals,nameDestination,nameEntityId,readNameHistory,similarProjectNames,type NameProposal} from './name-workspace.models';

@Component({selector:'app-name-workspace',standalone:true,imports:[AdvancedSectionComponent, RouterLink,ScriptoriaIconComponent],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<section class="name-workspace" [attr.aria-label]="tr('Generador de nombres profesional')">
 <header><app-icon name="sparkles" [size]="28"/><div><small>{{ tr('LABORATORIO DE NOMBRES · PROPUESTAS') }}</small><h3>{{ tr('Encuentra una voz para tu mundo') }}</h3><p>{{ tr('Genera, compara con tu universo y conserva solo lo que te inspira.') }}</p></div></header>
 @if(!access.has('NAMES')){<p>{{access.requirement('NAMES')}} · <a routerLink="/recompensas">{{ tr('Ver desbloqueo') }}</a></p>}
 @else{
 <div class="workspace-grid"><details class="controls" open><summary>{{ tr('Sonido y forma') }}</summary><div class="fields">
  <label>{{ tr('Tipo') }}<select [value]="field('kind')||'CHARACTER'" (change)="set('kind',value($event))">@for(kind of kinds;track kind[0]){<option [value]="kind[0]">{{kind[1]}}</option>}</select></label>
  <label>{{ tr('Modo') }}<select [value]="field('mode')||'FANTASY'" (change)="set('mode',value($event))">@for(mode of modes;track mode[0]){<option [value]="mode[0]">{{mode[1]}}</option>}</select></label>
  <label class="wide">{{ tr('Banco de inspiración') }}<select [value]="field('style')" (change)="set('style',value($event))"><option value="">{{ tr('Según el modo') }}</option>@for(style of inspirations;track style[0]){<option [value]="style[0]">{{style[1]}}</option>}</select></label>
  <scr-advanced-section [label]="tr('Sonido y sílabas')"><label>{{ tr('Longitud') }}<select [value]="field('length')||'SHORT'" (change)="set('length',value($event))"><option value="SHORT">{{ tr('Breve') }}</option><option value="LONG">{{ tr('Larga') }}</option></select></label>
  <label>{{ tr('Sonoridad') }}<select [value]="field('sound')||'SOFT'" (change)="set('sound',value($event))"><option value="SOFT">{{ tr('Suave') }}</option><option value="STRONG">{{ tr('Fuerte') }}</option></select></label>
  <label>{{ tr('Inicial') }}<input maxlength="8" [value]="field('initial')" (change)="set('initial',value($event))" /></label>
  <label>{{ tr('Final fonético') }}<input maxlength="12" [value]="field('ending')" (change)="set('ending',value($event))" /></label>
  <label class="wide">{{ tr('Prefijo') }}<input maxlength="20" [value]="field('prefix')" (change)="set('prefix',value($event))" /></label>
  <label class="wide">{{ tr('Tus sílabas (opcional)') }}<textarea rows="2" maxlength="400" [value]="field('syllables')" (change)="set('syllables',value($event))" [placeholder]="tr('ar, en, la, ver')"></textarea></label>
</scr-advanced-section> </div><p class="quiet">{{ tr('Invención silábica, no etimologías ni nombres históricos auténticos. Las sílabas propias sustituyen el banco del modo.') }}</p>
 <button type="button" class="primary" (click)="generate()"><app-icon name="sparkles" [size]="18"/>  {{ tr('Generar propuestas') }}</button>
 <p class="quiet">{{documentId()?tr('Opciones e historial usan el autosave de este documento.'):tr('Sin documento activo: las propuestas son temporales.')}}</p>
 </details>
 <div class="results"><nav [attr.aria-label]="tr('Vistas de nombres')">@for(tab of tabs;track tab.key){<button type="button" [attr.aria-pressed]="view()===tab.key" (click)="view.set(tab.key)">{{tab.label}}</button>}</nav>
 @if(!history().valid){<p role="alert">{{ tr('El historial no se puede interpretar. No se reemplazará. Copia su contenido para recuperarlo.') }}</p><button type="button" (click)="copy(field('nameHistory'))">{{ tr('Copiar historial original') }}</button>}
 @if(cataloguePartial()){<p class="quiet">{{ tr('Avisos de similitud sobre el catálogo cargado, que puede ser parcial. No certifican que un nombre sea único en toda la obra.') }}</p>}
 @for(item of visible();track item.id){<article class="name-result" [class.favorite]="item.favorite">
  <div class="result-heading"><div><small>{{kindLabel(item.kind)}} · {{item.entityId?tr('FICHA CREADA'):tr('PROPUESTA')}}</small><h4>{{item.name}}</h4></div><button type="button" [attr.aria-label]="(item.favorite?tr('Quitar favorito'):tr('Guardar favorito'))+item.name" [attr.aria-pressed]="item.favorite" [disabled]="readOnly()" (click)="favorite(item)"><app-icon name="star" [size]="19"/></button></div>
  @if(collisions(item.name).length){<div class="collision" role="note"><app-icon name="alert-triangle" [size]="17"/><span>{{ tr('Ya existe un nombre parecido:') }} @for(other of collisions(item.name);track other.entityId){<button type="button" (click)="openExisting.emit(other)">{{other.name}}</button>}  {{ tr('No impide usar tu propuesta.') }}</span></div>}
  @if(editing()===item.id){<label>{{ tr('Editar propuesta') }}<input maxlength="64" [value]="editedName()" (input)="editedName.set(value($event))" /></label><button type="button" (click)="saveEdit(item)">{{ tr('Guardar nombre') }}</button><button type="button" (click)="editing.set(null)">{{ tr('Cancelar') }}</button>}
  <div class="actions"><button type="button" (click)="copy(item.name)">{{ tr('Copiar') }}</button><button type="button" (click)="similar(item)">{{ tr('Similares') }}</button>
   @if(!item.entityId){<button type="button" [disabled]="readOnly()||busy()" (click)="editing.set(item.id);editedName.set(item.name)">{{ tr('Editar') }}</button><button type="button" class="primary" [disabled]="busy()||readOnly()||!documentId()||!history().valid" (click)="confirmation.set(item)">{{ tr('Crear {p0}…', {p0: (destinationLabel(item.kind))}) }}</button>}
   @else{<a [routerLink]="entityRoute(item)">{{ tr('Abrir ficha') }}</a>}
   @if(view()!=='RESULTS'){<button type="button" [disabled]="readOnly()||busy()" (click)="remove(item)">{{ tr('Quitar del historial') }}</button>}
  </div>
 </article>}@empty{<div class="empty"><app-icon name="feather" [size]="34"/><h4>{{view()==='FAVORITES'?tr('Todavía no tienes favoritos'):tr('Un buen nombre puede abrir una historia')}}</h4><p>{{ tr('Elige un sonido y genera propuestas. Nada se escribe en el manuscrito ni se convierte en entidad sin tu confirmación.') }}</p></div>}
 </div></div>
 @if(confirmation();as item){<section class="confirmation" role="region" [attr.aria-label]="tr('Confirmar creación de entidad')"><h4>{{ tr('Crear {p0} «{p1}»', {p0: (destinationLabel(item.kind)), p1: (item.name)}) }}</h4><p>{{ tr('Se añadirá una ficha al proyecto actual con este nombre. No se enlazará ni se reemplazará texto del manuscrito. Revisa los avisos de similitud antes de confirmar.') }}</p><button type="button" class="primary" [disabled]="busy()||readOnly()" (click)="create(item)">{{busy()?tr('Guardando…'):tr('Confirmar creación')}}</button><button type="button" [disabled]="busy()" (click)="confirmation.set(null)">{{ tr('Cancelar') }}</button></section>}
 <footer>{{ tr('Historial: hasta 12 propuestas recientes, conservando hasta 6 favoritas. Las anteriores no fijadas caducan; no se borran fichas ni Bóveda. {p0}', {p0: (readOnly()?tr('Modo de solo lectura.'):'')}) }}</footer>
 }
 @if(notice()){<p role="status">{{tr(notice())}}</p>}
 </section>`,styleUrl:'./name-workspace.component.scss'})
export class NameWorkspaceComponent {
  readonly tr = uiText;

 readonly projectId=input.required<string>();readonly documentId=input('');readonly fields=input<Record<string,string>>({});readonly candidates=input<readonly ReferenceCandidate[]>([]);readonly readOnly=input(false);
 readonly fieldsChange=output<Record<string,string>>();readonly created=output<void>();readonly openExisting=output<ReferenceCandidate>();
 readonly access=inject(ProgressionAccessService);private readonly entities=inject(EntityRepository);private readonly sessions=inject(SessionService);private readonly suggestions=inject(ReferenceSuggestionService);
 readonly kinds=NAME_KINDS;readonly modes=NAME_MODES;readonly inspirations=NAME_INSPIRATIONS;readonly tabs=[{key:'RESULTS',get label(){return uiText("Propuestas");}},{key:'FAVORITES',get label(){return uiText("Favoritos");}},{key:'HISTORY',get label(){return uiText("Historial");}}] as const;
 readonly view=signal<'RESULTS'|'FAVORITES'|'HISTORY'>('RESULTS');readonly results=signal<NameProposal[]>([]);readonly history=computed(()=>readNameHistory(this.fields()['nameHistory']));
 readonly visible=computed(()=>this.view()==='FAVORITES'?this.history().items.filter(p=>p.favorite):this.view()==='HISTORY'?this.history().items:this.results().map(p=>this.history().items.find(h=>h.id===p.id)??p));
 private readonly collisionMap=computed(()=>new Map(this.visible().map(p=>[p.name,similarProjectNames(p.name,this.candidates())])));
 readonly confirmation=signal<NameProposal|null>(null);readonly editing=signal<string|null>(null);readonly editedName=signal('');readonly busy=signal(false);readonly notice=signal('');
 private epoch=0;private sequence=0;
 constructor(){const clear=()=>{this.epoch++;this.results.set([]);this.confirmation.set(null);this.editing.set(null);this.busy.set(false);this.notice.set('');};effect(()=>{this.projectId();this.documentId();clear();});inject(DestroyRef).onDestroy(this.sessions.onUserChange(clear));inject(DestroyRef).onDestroy(()=>{this.epoch++;});}
 field(key:string):string{return this.fields()[key]??'';}value(event:Event):string{return(event.target as HTMLInputElement).value;}
 cataloguePartial():boolean{return this.suggestions.catalogueIsPartial(this.projectId());}
 kindLabel(kind:string):string{return this.kinds.find(k=>k[0]===kind)?.[1]??kind;}
 destinationLabel(kind:NameProposal['kind']):string{const type=nameDestination(kind);return type==='LOCATION'?'lugar':type==='FACTION'?'facción':type==='CHARACTER'?'personaje':type==='CREATURE'?'criatura':'objeto';}
 collisions(name:string):readonly ReferenceCandidate[]{return this.collisionMap().get(name)??[];}
 set(key:string,value:string):void{if(!this.access.has('NAMES')||this.readOnly())return;this.results.set([]);this.confirmation.set(null);this.fieldsChange.emit({...this.fields(),[key]:value.slice(0,400)});}
 private persist(items:NameProposal[]):boolean{if(!this.access.has('NAMES')||this.readOnly()||!this.documentId()||!this.history().valid)return false;const raw=encodeNameHistory(items);if(raw===null){this.notice.set(uiText("El historial alcanzó su límite. Copia o elimina una propuesta antes de guardar otra; los favoritos no se recortan."));return false;}this.fieldsChange.emit({...this.fields(),nameHistory:raw});return true;}
 generate():void{if(!this.access.has('NAMES'))return;const seed=++this.sequence+Math.max(0,...this.history().items.map(p=>p.seed));const items=generateNameProposals(this.fields(),seed);this.results.set(items);this.view.set('RESULTS');const merged=appendNameHistory(this.history().items,items);if(items.length&&merged&&!this.persist(merged))this.notice.set(uiText("Propuestas temporales: el historial requiere un documento editable y válido."));else this.notice.set(items.length?'Propuestas locales; ningún significado lingüístico está validado.':'Escribe al menos dos sílabas válidas para el banco personalizado.');}
 similar(item:NameProposal):void{if(!this.access.has('NAMES'))return;const items=generateNameProposals({...this.fields(),initial:item.name.replace(/[^\p{L}]/gu,'').slice(0,2)},++this.sequence+item.seed+97);this.results.set(items);this.view.set('RESULTS');const next=appendNameHistory(this.history().items,items);if(next)this.persist(next);}
 favorite(item:NameProposal):void{const entries=this.history().items;if(!item.favorite&&entries.filter(p=>p.favorite).length>=NAME_FAVORITE_LIMIT){this.notice.set(uiText("Puedes fijar hasta seis favoritas. No se elimina ninguna anterior."));return;}const next=appendNameHistory(entries.filter(p=>p.id!==item.id),[{...item,favorite:!item.favorite}]);if(next)this.persist(next);}
 remove(item:NameProposal):void{if(this.persist(this.history().items.filter(p=>p.id!==item.id)))this.results.update(items=>items.filter(p=>p.id!==item.id));}
 saveEdit(item:NameProposal):void{const name=this.editedName().trim().normalize('NFC');if(!name||name.length>64||item.entityId||this.busy())return;const next=appendNameHistory(this.history().items.filter(p=>p.id!==item.id),[{...item,name}]);if(next&&this.persist(next)){this.results.update(items=>items.map(p=>p.id===item.id?{...p,name}:p));this.editing.set(null);}}
 async copy(text:string):Promise<void>{try{await navigator.clipboard.writeText(text);this.notice.set('Copiado.');}catch{this.notice.set(uiText("No se pudo copiar; selecciona el nombre para copiarlo manualmente."));}}
 entityRoute(item:NameProposal):readonly string[]{return ['/projects',this.projectId(),nameDestination(item.kind)==='CHARACTER'?'characters':'worldbuilding',item.entityId!];}
 async create(item:NameProposal):Promise<void>{
  if(!this.access.has('NAMES')||this.readOnly()||this.busy()||!this.documentId()||!this.history().valid||this.confirmation()?.id!==item.id)return;
  if(typeof navigator!=='undefined'&&navigator.onLine===false){this.notice.set(uiText("Conserva la propuesta offline; conecta para verificar el tipo y crear la ficha."));return;}
  const epoch=this.epoch,project=this.projectId(),owner=this.sessions.user()?.id;
  if(!owner){this.notice.set(uiText("Inicia sesión para crear la ficha; la propuesta se conserva."));return;}
  const current=()=>epoch===this.epoch&&project===this.projectId()&&owner===this.sessions.user()?.id&&!this.readOnly()&&this.access.has('NAMES');
  this.busy.set(true);
  try{
   const id=await nameEntityId(project,item.id);let entity:NarrativeEntity|null=null;
   try{entity=await this.entities.get(project,id);}catch(e){if(dataFailureKind(e)!=='NOT_FOUND'&&(e as {code?:string})?.code!=='PGRST116')throw e;}
   if(!current())return;
   if(!entity){const type=await ensureReferenceType(this.entities,project,nameDestination(item.kind),current);if(!current())return;
    try{entity=await this.entities.create({id,projectId:project,entityTypeId:type.id,typeKey:type.typeKey,name:item.name,summary:'',data:{writerNameProposal:item.id}});}
    catch(e){try{entity=await this.entities.get(project,id);}catch{throw e;}}
   }
   if(!current())return;
   if(entity.projectId!==project||entity.data['writerNameProposal']!==item.id||entity.name!==item.name||entity.status==='TRASHED'){this.notice.set(uiText("La ficha de este intento ya cambió. Ábrela y revísala; no se sobrescribió ni se duplicó."));return;}
   const saved={...item,entityId:entity.id};const next=appendNameHistory(this.history().items.filter(p=>p.id!==item.id),[saved]);
   const retained=next&&this.persist(next);this.results.update(items=>items.map(p=>p.id===item.id?saved:p));
   this.suggestions.invalidate(project);this.created.emit();this.confirmation.set(null);this.notice.set(retained?'Ficha creada y catálogo actualizado; no se cambió el manuscrito.':'Ficha creada. El historial está lleno: abre o copia la ficha antes de salir. No se cambió el manuscrito.');
  }catch(e){if(current())this.notice.set(humanError(e));}finally{if(current())this.busy.set(false);}
 }
}
