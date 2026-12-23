import {uiText} from '../../shared/i18n/ui-locale';
import {ChangeDetectionStrategy,Component,DestroyRef,ElementRef,EventEmitter,HostListener,Input,OnChanges,OnDestroy,Output,computed,inject,signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {EntityRepository} from '../../data/repositories/entity.repository';
import {ProjectContextRepository} from '../../data/repositories/project-context.repository';
import {SessionService} from '../../core/services';
import {entityNavigationRoute,resolveEntityNavigation} from '../../data/repositories/entity-navigation';
import type {NarrativeEntity} from '../entities/entity.models';
import type {EntityBacklinks} from '../project-context/project-context.models';
import type {ReferenceCandidate} from './writing-surface.models';
import {REFERENCE_KIND_LABELS} from './writing-surface.models';
import type {SmartMentionActivation} from './smart-mention.plugin';
import {foldName} from './entity-mentions';
@Component({selector:'app-smart-reference-popover',standalone:true,imports:[RouterLink],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<aside class="mention-popover" role="dialog" [attr.aria-label]="tr('Referencia narrativa')" [style.left.px]="left()" [style.top.px]="top()" [style.max-height.px]="availableHeight()">
 <header><small>{{mention.existing?tr('Referencia vinculada'):tr('Coincidencia: tú decides')}}</small><button type="button" (click)="closed.emit()" [attr.aria-label]="tr('Cerrar referencia')">×</button></header>
 <h3>{{entity()?.name||selected()?.name||mention.matched}}</h3>
 @if(mention.candidates.length>1){<p>{{ tr('Este nombre corresponde a varias fichas. No se vinculará automáticamente.') }}</p><div class="choices">@for(option of mention.candidates;track option.entityId){<button type="button" [attr.aria-pressed]="selected()?.entityId===option.entityId" (click)="choose(option)">{{option.name}} · {{labels[option.kind]}} · {{option.typeKey}}</button>}</div>}
 @if(selected();as choice){<small>{{labels[choice.kind]}} · {{entity()?.status||tr('Fuente por verificar')}}</small>
 @if(loading()){<p role="status">{{ tr('Consultando la fuente…') }}</p>}
 @if(error()){<p role="status">{{tr(error())}}</p>}
 @if(previewEnabled&&entity();as current){<p>{{current.summary||tr('Sin resumen registrado.')}}</p>
 @if(choice.thumbnailUrl&&!imageFailed()){<img class="portrait" [src]="choice.thumbnailUrl" [alt]="tr('Retrato de {p0}', {p0: (current.name)})" loading="lazy" decoding="async" (error)="imageFailed.set(true)"/>}
 @if(current.aliases.length){<div class="aliases" [attr.aria-label]="tr('Aliases')">@for(alias of current.aliases.slice(0,8);track alias){<span>{{alias}}</span>}</div>}
 @if(role()){<p><strong>{{ tr('Rol registrado:') }}</strong> {{role()}}</p>}
 <nav class="actions" [attr.aria-label]="tr('Explorar ficha')"><button type="button" [attr.aria-pressed]="view()==='SUMMARY'" (click)="view.set('SUMMARY');page.set(0)">{{ tr('Resumen') }}</button><button type="button" [attr.aria-pressed]="view()==='APPEARANCES'" (click)="view.set('APPEARANCES');page.set(0)">{{ tr('Apariciones') }}</button><button type="button" [attr.aria-pressed]="view()==='RELATIONS'" (click)="view.set('RELATIONS');page.set(0)">{{ tr('Relaciones') }}</button></nav>
 @if(view()==='SUMMARY'&&notes()){<details><summary>{{ tr('Notas de la ficha') }}</summary><p class="entity-notes">{{notes()}}</p><small>{{ tr('Fragmento de la ficha, no notas privadas del manuscrito.') }}</small></details>}
 @if(formerName()&&mention.existing){<p>{{ tr('Texto conservado: «{p0}». Nombre actual: «{p1}». No se reemplaza sin tu decisión.', {p0: (mention.matched), p1: (current.name)}) }}</p>}
 @if(backlinks();as links){<p>{{ tr('{p0} apariciones y {p1} menciones vinculadas. No es un conteo exhaustivo del texto libre.', {p0: (links.appearsInCount), p1: (links.mentionedInCount)}) }}</p>
 @if(links.partial){<p>{{ tr('Cobertura parcial de vínculos.') }}</p>}
 @if(links.appearanceOrder;as order){@if(order.first?.route){<p>{{ tr('Primera vinculada:') }} <a [routerLink]="order.first!.route">{{order.first!.label}}</a></p>}@if(order.last?.route){<p>{{ tr('Última vinculada:') }} <a [routerLink]="order.last!.route">{{order.last!.label}}</a></p>}<small>{{order.note}}</small>}
 @if(view()!=='SUMMARY'){
 <p>{{view()==='RELATIONS'?tr('Conexiones registradas: no se infieren relaciones a partir de coapariciones.'):tr('Fuentes vinculadas: no es un barrido completo del manuscrito.')}}</p>
 @for(link of visibleLinks();track $index){<article class="connection"><small>{{link.confidence==='LINKED'?tr('VÍNCULO DECLARADO'):tr('DETECCIÓN · NO CANON')}} · {{relationLabel(link.relation)}}</small><p>@if(link.target.route){<a [routerLink]="link.target.route">{{link.target.label}}</a>}@else{ {{link.target.label}} }</p>@if(link.context){<p>{{link.context}}</p>}</article>}@empty{<p>{{ tr('Sin {p0} en las fuentes disponibles. Puedes declararlas desde la ficha; no se inventan conexiones.', {p0: (view()==='RELATIONS'?tr('relaciones'):tr('apariciones'))}) }}</p>}
 @if(filteredLinks().length>8){<div class="actions"><button type="button" [disabled]="page()===0" (click)="page.set(page()-1)">{{ tr('Anterior') }}</button><button type="button" [disabled]="(page()+1)*8>=filteredLinks().length" (click)="page.set(page()+1)">{{ tr('Siguiente') }}</button></div>}
 }
 }}
 <div class="actions">@if(route();as target){<a [routerLink]="target">{{ tr('Abrir ficha') }}</a>}
 @if(!mention.existing){<button type="button" [disabled]="!entity()||loading()" (click)="linked.emit(choice)">{{ tr('Vincular esta mención') }}</button>}
 @else{<button type="button" (click)="unlinked.emit()">{{ tr('Desvincular') }}</button>}
 <button type="button" [disabled]="!entity()" (click)="pinned.emit(choice)">{{ tr('Fijar referencia') }}</button>
 <button type="button" [disabled]="!entity()" (click)="inspect.emit(choice)">{{ tr('Estado y fuentes') }}</button></div>}
 @if(!mention.existing){<button type="button" (click)="ignored.emit(mention.matched)">{{ tr('No sugerir esta palabra en este documento') }}</button>}
 </aside>`,
 styles:[`:host{display:block}.mention-popover{position:fixed;z-index:150;width:min(360px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;box-sizing:border-box;padding:16px;border:1px solid color-mix(in srgb,var(--scr-accent) 55%,transparent);background:var(--scr-bg-sunken);color:var(--scr-text-primary);border-radius:12px;box-shadow:0 16px 60px #0008;overflow-wrap:anywhere}header{display:flex;align-items:center;justify-content:space-between}h3{font:22px var(--scr-font-reading,Georgia,serif);margin:10px 0}p{font-size:13px;line-height:1.6}small{color:var(--scr-text-muted)}button,a{color:inherit;background:var(--scr-panel-strong);border:1px solid color-mix(in srgb,var(--scr-accent) 45%,transparent);border-radius:7px;padding:8px 10px;min-height:44px;box-sizing:border-box;font-size:12px;text-decoration:none;display:inline-flex;align-items:center;cursor:pointer}a{margin:4px;max-width:100%}.choices,.actions{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}button:disabled{opacity:.5}button:focus-visible,a:focus-visible{outline:2px solid var(--scr-accent-contrast);outline-offset:2px}.portrait{width:100%;height:140px;object-fit:contain;border-radius:8px;background:var(--scr-panel-inset)}.aliases{display:flex;flex-wrap:wrap;gap:5px}.aliases span{padding:4px 8px;border:1px solid color-mix(in srgb,var(--scr-accent) 45%,transparent);border-radius:20px;font-size:12px}.entity-notes{white-space:pre-wrap}.connection{padding:10px 0;border-top:1px solid color-mix(in srgb,var(--scr-accent) 40%,transparent)}.connection p{margin:4px 0}summary{min-height:44px;display:flex;align-items:center;cursor:pointer}button[aria-pressed=true]{border-color:var(--scr-accent-quiet);background:color-mix(in srgb,var(--scr-accent) 25%,var(--scr-panel-inset))}@media(max-width:760px){.mention-popover{left:12px!important;top:auto!important;bottom:calc(12px + env(safe-area-inset-bottom));max-height:70dvh}}`],
})
export class SmartReferencePopoverComponent implements OnChanges,OnDestroy {
  readonly tr = uiText;

 @Input({required:true})projectId='';@Input({required:true})documentId='';@Input({required:true})mention!:SmartMentionActivation;@Input()previewEnabled=false;
 @Output()readonly closed=new EventEmitter<void>();@Output()readonly linked=new EventEmitter<ReferenceCandidate>();@Output()readonly ignored=new EventEmitter<string>();@Output()readonly unlinked=new EventEmitter<void>();@Output()readonly pinned=new EventEmitter<ReferenceCandidate>();@Output()readonly inspect=new EventEmitter<ReferenceCandidate>();
 private readonly entities=inject(EntityRepository);private readonly context=inject(ProjectContextRepository);private readonly sessions=inject(SessionService);private readonly host=inject(ElementRef<HTMLElement>);
 readonly labels=REFERENCE_KIND_LABELS;readonly selected=signal<ReferenceCandidate|null>(null);readonly entity=signal<NarrativeEntity|null>(null);readonly backlinks=signal<EntityBacklinks|null>(null);readonly error=signal('');readonly loading=signal(false);
 private generation=0;private sourceKey='';
 readonly imageFailed=signal(false);readonly view=signal<'SUMMARY'|'APPEARANCES'|'RELATIONS'>('SUMMARY');readonly page=signal(0);
 readonly role=computed(()=>this.field('role')||this.field('rol'));
 readonly notes=computed(()=>this.field('notes',1000)||this.field('notas',1000));
 readonly filteredLinks=computed(()=>this.backlinks()?.links.filter(link=>this.view()==='RELATIONS'?link.target.kind==='ENTITY':link.target.kind==='DOCUMENT'||link.target.kind==='TIMELINE_EVENT')??[]);
 readonly visibleLinks=computed(()=>this.filteredLinks().slice(this.page()*8,(this.page()+1)*8));
 private field(key:string,limit=140):string{const value=this.entity()?.data[key];return typeof value==='string'?value.slice(0,limit):'';}
 relationLabel(relation:string):string{return ({APPEARS_IN:'Aparece en',MENTIONED_IN:'Mencionado en',RELATED_TO:'Relacionado con',LOCATED_AT:'Ubicado en',PARTICIPATES_IN:'Participa en',REFERENCED_BY:'Referenciado por'} as Record<string,string>)[relation]??relation;}
 // WorldbuildingDetail already supports arbitrary non-character types and their
 // custom fields. Use that real dossier as a safe fallback, never a guessed module.
 readonly route=computed(()=>{const row=this.entity();return row?(this.backlinks()?.subject.route??entityNavigationRoute(this.projectId,row.id,resolveEntityNavigation(row.typeKey,row.entityTypeId,{moduleByEntityType:new Map(),worldbuildingEntityTypeIds:new Set([row.entityTypeId])}))):null;});
 left():number{return Math.max(12,Math.min(this.mention.rect.left,(typeof innerWidth==='number'?innerWidth:390)-372));}
 top():number{return Math.max(12,Math.min(this.mention.rect.bottom+8,(typeof innerHeight==='number'?innerHeight:844)-380));}
 availableHeight():number{const height=typeof innerHeight==='number'?innerHeight:844;return typeof innerWidth==='number'&&innerWidth<=760?Math.floor(height*.7):Math.max(120,height-this.top()-12);}
 formerName():boolean{const entity=this.entity();return !!entity&&![entity.name,...entity.aliases].map(foldName).includes(foldName(this.mention.matched.replace(/^@/u,'')));}
 constructor(){const owner=this.sessions.user()?.id;inject(DestroyRef).onDestroy(this.sessions.onUserChange(user=>{if(user?.id!==owner){this.generation++;this.entity.set(null);this.backlinks.set(null);this.closed.emit();}}));}
 ngOnChanges():void{const key=`${this.projectId}:${this.documentId}:${this.mention?.matched}:${this.mention?.candidates.map(c=>c.entityId).join(',')}`;if(key===this.sourceKey)return;this.sourceKey=key;this.generation++;this.selected.set(null);this.entity.set(null);this.backlinks.set(null);if(this.mention?.candidates.length===1)this.choose(this.mention.candidates[0]);}
 choose(choice:ReferenceCandidate):void{this.selected.set(choice);this.imageFailed.set(false);this.view.set('SUMMARY');this.page.set(0);void this.load(choice);}
 private async load(choice:ReferenceCandidate):Promise<void>{
  const generation=++this.generation,owner=this.sessions.user()?.id,project=this.projectId;this.loading.set(true);this.error.set('');this.entity.set(null);this.backlinks.set(null);
  const [entity,links]=await Promise.allSettled([this.entities.get(project,choice.entityId),this.previewEnabled?this.context.getEntityBacklinks(project,choice.entityId):Promise.resolve(null)]);
  if(generation!==this.generation||this.sessions.user()?.id!==owner||this.projectId!==project)return;
  if(entity.status==='fulfilled')this.entity.set(entity.value);else this.error.set(uiText("Fuente eliminada o no disponible. Se conserva el texto y cualquier referencia anterior."));
  if(links.status==='fulfilled')this.backlinks.set(links.value);else if(entity.status==='fulfilled')this.error.set(uiText("Ficha disponible; cobertura de apariciones no disponible en este momento."));
  this.loading.set(false);
 }
 @HostListener('document:keydown.escape')close():void{this.closed.emit();}
 @HostListener('document:pointerdown',['$event'])outside(event:PointerEvent):void{if(!this.host.nativeElement.contains(event.target as Node)&&!(event.target as HTMLElement)?.closest('[data-smart-mention],[data-entity-id],[data-narrative-entity-id]'))this.closed.emit();}
 ngOnDestroy():void{this.generation++;}
}
