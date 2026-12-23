import {ChangeDetectionStrategy,Component,DestroyRef,effect,inject,input,output,signal}from '@angular/core';
import {ProjectRepository,SessionService}from '../../../core/services';
import {uiText,formatUiNumber,formatUiDate}from '../../../shared/i18n/ui-locale';
import {SupabaseOmnisRepository}from '../../../data/supabase/supabase-omnis.repository';
import {OmnisIndexService}from './omnis-index.service';
import type {OmnisScope}from './omnis.models';
import {OfflineStoreService}from '../../offline/offline-store.service';
import {searchOmnisLocal}from './omnis-local';

@Component({selector:'scr-omnis-context',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<details class="omnis"><summary>{{ tr('Memoria narrativa de la obra') }}</summary>
 <label>{{ tr('Alcance de la consulta') }}<select [value]="scope()" [disabled]="disabled()" (change)="changeScope($any($event.target).value)">
 <option value="SCENE">{{ tr('Escena · respetar el POV') }}</option><option value="WORK">{{ tr('Obra completa · análisis del autor') }}</option>
 <option value="UNIVERSE">{{ tr('Libros vinculados · análisis del autor') }}</option></select></label>
 @if(scope()==='UNIVERSE'){
 <label>{{ tr('Universo autorizado') }}<select [value]="universeId()??''" [disabled]="disabled()" (change)="universeChanged.emit($any($event.target).value||null)">
 <option value="">{{ tr('Selecciona un universo') }}</option>@for(u of index.universes();track u.id){<option [value]="u.id">{{u.title}}</option>}</select></label>}
 <p>{{ scope()==='SCENE'?tr('Los fragmentos de otros capítulos no demuestran lo que conoce el personaje.') :tr('Consulta de la obra guardada: puede incluir revelaciones futuras. No se insertará en el manuscrito. Los cambios locales pendientes no forman parte del índice remoto.') }}</p>
 @if(index.coverage();as c){<p role="status">{{tr('{p0} de {p1} documentos indexados',{p0:number(c.indexed),p1:number(c.total)})}}</p>
 <progress max="100" [value]="c.percent" [attr.aria-label]="tr('Cobertura documental del índice')"></progress>
 <p>{{tr('Pendientes {p0} · obsoletos {p1} · fallidos {p2}',{p0:number(c.pending+c.processing),p1:number(c.stale),p2:number(c.failed)})}}</p>
 @if(c.updatedAt){<p>{{tr('Última indexación: {p0}',{p0:date(c.updatedAt)})}}</p>}}
 <p>{{tr('Indexar todos los documentos no garantiza entender todos los hechos; cada respuesta identifica la evidencia consultada.')}}</p>
 @if(index.error()){<p role="status">{{tr('La memoria remota no está disponible o necesita reintentarse. Puedes seguir escribiendo y usar Story Compiler local.')}}</p>}
 <div class="buttons"><button type="button" [disabled]="index.busy()||disabled()" (click)="index.process(projectId(),universeId())">{{tr('Indexar o continuar')}}</button>
 <button type="button" [disabled]="index.busy()||disabled()" (click)="index.retry(projectId(),universeId())">{{tr('Reintentar fallidos')}}</button>
 @if(index.busy()){<button type="button" (click)="index.cancel()">{{tr('Pausar indexación')}}</button>}</div>
 <details><summary>{{tr('Buscar evidencia local sin IA')}}</summary>
 <p>{{tr('Solo datos descargados de esta cuenta. No certifica la cobertura remota ni genera una respuesta de IA.')}}</p>
 <label>{{tr('Buscar en las copias locales')}}<input maxlength="500" [value]="localQuery()" (input)="localQuery.set($any($event.target).value)"/></label>
 <button type="button" [disabled]="localBusy()||!localQuery().trim()" (click)="searchLocal()">{{tr('Buscar evidencia local')}}</button>
 @if(localResult();as result){<p role="status">{{tr('{p0} documentos locales consultados',{p0:number(result.localDocuments)})}}</p>
 @for(source of result.sources;track source.id){<p><strong>{{source.title}}</strong> · {{source.from}}–{{source.to}}</p><blockquote>{{source.text}}</blockquote>}}
 </details>
 <details><summary>{{tr('Vincular libros propios')}}</summary>
 <p>{{tr('Vincular permite recuperar contexto entre estos libros. El envío a una IA requiere además tu autorización para cada consulta.')}}</p>
 <button type="button" [disabled]="linking()||disabled()" (click)="loadBooks()">{{tr('Elegir libros')}}</button>
 @for(book of books();track book.id){<label class="check"><input type="checkbox" [checked]="selected().includes(book.id)" (change)="toggle(book.id,$any($event.target).checked)"/>{{book.title}}</label>}
 @if(books().length){<label>{{tr('Nombre del universo')}}<input maxlength="120" [value]="title()" (input)="title.set($any($event.target).value)"/></label>
 <label class="check"><input type="checkbox" [checked]="consent()" (change)="consent.set($any($event.target).checked)"/>{{tr('Autorizo vincular exclusivamente los libros seleccionados.')}}</label>
 <button type="button" [disabled]="!consent()||!selected().length||!title().trim()||linking()||disabled()" (click)="link()">{{tr('Crear vínculo autorizado')}}</button>}
 @for(u of index.universes();track u.id){<div class="revoke"><span>{{u.title}}</span><button type="button" [disabled]="linking()||disabled()" (click)="revoke(u.id)">{{tr('Revocar vínculo')}}</button></div>}
 @if(notice()){<p role="status">{{notice()}}</p>}</details></details>`,
 styles:[`.omnis{margin:12px 0;padding:10px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);font-size:var(--scr-type-micro);overflow-wrap:anywhere}summary{min-height:44px;display:flex;align-items:center;cursor:pointer}label{display:grid;gap:6px;margin:10px 0}input,select,button{font:inherit;color:var(--ion-text-color);background:var(--scr-input-bg);border:1px solid var(--scr-border);border-radius:var(--scr-radius-sm);min-height:44px;max-width:100%;padding:8px;min-width:0}.check{display:flex;align-items:center;gap:10px}.check input{flex:none;width:22px;height:22px}button:disabled{opacity:.6}p{line-height:1.5;color:var(--scr-text-secondary)}progress{width:100%;accent-color:var(--scr-primary)}.buttons{display:flex;flex-wrap:wrap;gap:8px}.revoke{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px}:focus-visible{outline:2px solid var(--scr-primary);outline-offset:3px}`]})
export class OmnisContextComponent{
 readonly tr=uiText;readonly number=formatUiNumber;readonly date=(value:string)=>formatUiDate(value,{dateStyle:'medium',timeStyle:'short'});
 readonly index=inject(OmnisIndexService);private readonly repo=inject(SupabaseOmnisRepository);
 private readonly projects=inject(ProjectRepository);private readonly session=inject(SessionService);
 private readonly offline=inject(OfflineStoreService);
 readonly projectId=input.required<string>();readonly scope=input<OmnisScope>('SCENE');readonly universeId=input<string|null>(null);readonly disabled=input(false);
 readonly scopeChanged=output<OmnisScope>();readonly universeChanged=output<string|null>();
 readonly books=signal<readonly {id:string;title:string}[]>([]);readonly selected=signal<readonly string[]>([]);
 readonly title=signal('');readonly consent=signal(false);readonly linking=signal(false);readonly notice=signal('');private generation=0;
 readonly localQuery=signal('');readonly localBusy=signal(false);readonly localResult=signal<Awaited<ReturnType<typeof searchOmnisLocal>>|null>(null);
 constructor(){effect(()=>{this.projectId();this.session.user()?.id;this.books.set([]);this.selected.set([]);this.consent.set(false);this.title.set('');this.notice.set('');this.localResult.set(null);this.localQuery.set('');this.generation++;});
  effect(()=>{const project=this.projectId(),universe=this.scope()==='UNIVERSE'?this.universeId():null;void this.index.refresh(project,universe);});
  inject(DestroyRef).onDestroy(()=>{this.generation++;this.index.cancel();});}
 changeScope(scope:OmnisScope){this.scopeChanged.emit(scope);if(scope!=='UNIVERSE')this.universeChanged.emit(null);}
 toggle(id:string,checked:boolean){this.consent.set(false);this.selected.update(ids=>checked?[...new Set([...ids,id])]:ids.filter(x=>x!==id));}
 async searchLocal(){if(this.localBusy())return;const owner=this.session.user()?.id,project=this.projectId(),version=this.generation;if(!owner)return;
  this.localBusy.set(true);this.localResult.set(null);const current=()=>version===this.generation&&owner===this.session.user()?.id;
  try{const records=await this.offline.list(project);if(!current())return;const result=await searchOmnisLocal(records,owner,project,this.localQuery(),current);if(current())this.localResult.set(result);}
  catch{if(current())this.notice.set(uiText('No se pudo consultar la copia local. Tu obra no se modificó.'));}finally{this.localBusy.set(false);}}
 async loadBooks(){const owner=this.session.user()?.id,version=this.generation;try{const books=await this.projects.list();if(version!==this.generation||owner!==this.session.user()?.id)return;
  this.books.set(books.filter(p=>p.userId===owner&&p.id!==this.projectId()).map(p=>({id:p.id,title:p.title})));}catch{this.notice.set(uiText('No se pudieron consultar los libros.'));}}
 async link(){if(this.linking()||!this.consent()||!this.selected().length||!this.title().trim())return;const version=this.generation;this.linking.set(true);
  try{const id=await this.repo.link(this.title().trim(),[this.projectId(),...this.selected()],true);if(version!==this.generation)return;
   this.consent.set(false);await this.index.refresh(this.projectId(),null);this.scopeChanged.emit('UNIVERSE');this.universeChanged.emit(id);
  }catch{if(version===this.generation)this.notice.set(uiText('No se pudo vincular. Comprueba que todos los libros sean tuyos.'));}finally{this.linking.set(false);}}
 async revoke(id:string){if(this.linking())return;const version=this.generation;this.linking.set(true);try{await this.repo.revoke(id);if(version!==this.generation)return;
  if(this.universeId()===id){this.scopeChanged.emit('WORK');this.universeChanged.emit(null);}await this.index.refresh(this.projectId(),null);
 }catch{if(version===this.generation)this.notice.set(uiText('No se pudo revocar el vínculo. Reintenta.'));}finally{this.linking.set(false);}}
}
