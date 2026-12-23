import {uiText} from '../../shared/i18n/ui-locale';
import {DestroyRef,Injectable,inject,signal} from '@angular/core';
import {SessionService,humanError} from '../../core/services';
import {WritingRepository} from '../../data/repositories/writing.repository';
import {ProjectContextRepository} from '../../data/repositories/project-context.repository';
import type {SceneMemory} from '../project-context/project-context.models';
import {activityWindow,type ProductivitySample} from './productivity.models';

/** Component-scoped view state, not another session/XP store or global cache. */
@Injectable()
export class ProductivityContextService{
 private readonly writing=inject(WritingRepository);private readonly context=inject(ProjectContextRepository);private readonly sessions=inject(SessionService);
 readonly sample=signal<ProductivitySample|null>(null);readonly loading=signal(false);readonly error=signal('');readonly memory=signal<SceneMemory|null>(null);readonly memoryLoading=signal(false);readonly memoryError=signal('');
 private epoch=0;private memoryEpoch=0;private abort?:AbortController;private key='';private memoryKey='';private loaded=0;private pending:Promise<void>|null=null;private owner=this.sessions.user()?.id??null;
 constructor(){const stop=this.sessions.onUserChange(user=>{const next=user?.id??null;if(next!==this.owner){this.owner=next;this.clear();}});inject(DestroyRef).onDestroy(()=>{stop();this.clear();});}
 private clear():void{this.epoch++;this.memoryEpoch++;this.abort?.abort();this.key='';this.memoryKey='';this.pending=null;this.sample.set(null);this.memory.set(null);this.error.set('');this.memoryError.set('');this.loading.set(false);this.memoryLoading.set(false);}
 load(projectId:string|undefined,days:number,force=false):Promise<void>{
  const owner=this.sessions.user()?.id;if(!owner){this.clear();return Promise.resolve();}
  if(projectId!==undefined&&!projectId){this.clear();this.error.set(uiText("Abre un proyecto para consultar su actividad."));return Promise.resolve();}
  const key=`${owner}:${projectId??'all'}:${days}`;
  if(key===this.key&&this.pending)return this.pending;
  if(key===this.key&&this.sample()&&!force&&Date.now()-this.loaded<60_000)return Promise.resolve();
  const previous=this.sample(),same=key===this.key;this.abort?.abort();const controller=new AbortController();this.abort=controller;const epoch=++this.epoch;this.key=key;
  if(!same)this.sample.set(null);this.loading.set(true);this.error.set('');
  this.pending=(async()=>{await Promise.resolve();try{
    if(typeof navigator!=='undefined'&&navigator.onLine===false){this.error.set(same&&previous?'Sin conexión: muestra anterior, no datos en directo.':'Conecta para cargar estadísticas. No se inventa actividad ni se bloquea el editor.');return;}
    const window=activityWindow(days);const sample=await this.writing.productivitySample({userId:owner,...(projectId?{projectId}:{}),...window},controller.signal);
    if(epoch!==this.epoch||owner!==this.sessions.user()?.id)return;this.sample.set(sample);this.loaded=Date.now();
   }catch(error){if(epoch===this.epoch&&owner===this.sessions.user()?.id&&!controller.signal.aborted)this.error.set(same&&previous?'No se pudo actualizar. Se conserva la muestra anterior con su fecha.':humanError(error));}
   finally{if(epoch===this.epoch){this.loading.set(false);this.pending=null;}}
  })();return this.pending;
 }
 async loadMemory(projectId:string,documentId:string,force=false):Promise<void>{
  const owner=this.sessions.user()?.id,key=`${owner}:${projectId}:${documentId}`;if(!owner||!projectId||!documentId)return;
  if(key===this.memoryKey&&!force&&(this.memoryLoading()||this.memory()))return;
  const epoch=++this.memoryEpoch;this.memoryKey=key;this.memory.set(null);this.memoryLoading.set(true);this.memoryError.set('');
  try{const memory=await this.context.getSceneMemory(projectId,documentId);if(epoch!==this.memoryEpoch||owner!==this.sessions.user()?.id)return;this.memory.set(memory);if(!memory)this.memoryError.set(uiText("No hay memoria de escena disponible; puedes continuar con tu documento y tus notas locales."));}
  catch{if(epoch===this.memoryEpoch&&owner===this.sessions.user()?.id)this.memoryError.set(uiText("Contexto remoto no disponible. Las notas locales y el manuscrito no se modifican."));}
  finally{if(epoch===this.memoryEpoch)this.memoryLoading.set(false);}
 }
}
