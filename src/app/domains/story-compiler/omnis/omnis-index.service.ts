import {Injectable,inject,signal,DestroyRef}from '@angular/core';
import {SessionService}from '../../../core/services';
import {SupabaseOmnisRepository}from '../../../data/supabase/supabase-omnis.repository';
import type {OmnisCoverage,OmnisUniverse}from './omnis.models';

/** Runs the existing database index jobs, never edits or flushes manuscripts. */
@Injectable({providedIn:'root'})
export class OmnisIndexService{
 private readonly repository=inject(SupabaseOmnisRepository);
 private readonly session=inject(SessionService);
 private revision=0;private running=false;
 readonly coverage=signal<OmnisCoverage|null>(null);
 readonly universes=signal<readonly OmnisUniverse[]>([]);
 readonly busy=signal(false);readonly error=signal<string|null>(null);
 constructor(){const unsubscribe=this.session.onUserChange(()=>{this.cancel();this.coverage.set(null);this.universes.set([]);this.error.set(null);});inject(DestroyRef).onDestroy(()=>{unsubscribe();this.cancel();});}
 cancel():void{this.revision++;this.running=false;this.busy.set(false);}
 async refresh(projectId:string,universeId:string|null=null):Promise<void>{
  this.cancel();
  const actor=this.session.user()?.id,revision=++this.revision;
  if(!actor)return;this.error.set(null);
  try{const [status,universes]=await Promise.all([this.repository.status(projectId,universeId),this.repository.universes(projectId)]);
   if(revision!==this.revision||actor!==this.session.user()?.id)return;
   this.coverage.set(status.coverage);this.universes.set(universes);
   if(typeof navigator!=='undefined'&&navigator.onLine&&(status.coverage.pending>0||status.coverage.stale>0))void this.process(projectId,universeId);
  }catch(e){if(revision===this.revision)this.error.set(e instanceof Error?e.message:'OMNIS_UNAVAILABLE');}
 }
 async process(projectId:string,universeId:string|null=null):Promise<void>{
  if(this.running)return;
  const actor=this.session.user()?.id;if(!actor)return;
  const revision=++this.revision;this.running=true;this.busy.set(true);this.error.set(null);
  const current=()=>revision===this.revision&&actor===this.session.user()?.id;
  try{
   let status=await this.repository.status(projectId,universeId);if(!current())return;this.coverage.set(status.coverage);
   for(const id of status.projectIds){
    let work=await this.repository.status(id,null);
    // A bounded foreground campaign can be resumed; checkpoints live in SQL.
    for(let batch=0;work.coverage.total>0&&!work.coverage.complete&&batch<2000&&current();batch++){
     const coverage=await this.repository.process(id);if(!current())return;
     work={projectIds:[id],coverage};status=await this.repository.status(projectId,universeId);if(!current())return;
     this.coverage.set(status.coverage);
     if(coverage.failed>0&&coverage.pending===0&&coverage.processing===0&&coverage.stale===0){this.error.set('OMNIS_INDEX_FAILED');break;}
     await new Promise<void>(resolve=>setTimeout(resolve,30));
    }
   }
   if(current()&&(this.coverage()?.total??0)>0&&!this.coverage()?.complete&&!this.error())this.error.set('OMNIS_INDEX_INCOMPLETE');
  }catch(e){if(current())this.error.set(e instanceof Error?e.message:'OMNIS_UNAVAILABLE');}
  finally{if(current()){this.running=false;this.busy.set(false);}}
 }
 async retry(projectId:string,universeId:string|null=null):Promise<void>{
  if(this.running)return;try{const status=await this.repository.status(projectId,universeId);for(const id of status.projectIds)await this.repository.retry(id);await this.process(projectId,universeId);}
  catch{this.error.set('OMNIS_UNAVAILABLE');}
 }
}
