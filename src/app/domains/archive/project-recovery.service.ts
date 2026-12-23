import { Injectable, inject } from '@angular/core';
import { SessionService } from '../../core/services';
import {SupabaseProjectRecoveryRepository} from '../../data/supabase/supabase-project-recovery.repository';
import { OfflineLibraryStore } from '../offline/offline-library.store';
import { libraryKey } from '../offline/offline-library';
import { MediaStoragePort } from '../media/media-storage.port';
import { ProjectRecoveryBackup, RecoveryRow, RecoverySnapshot, createRecoveryBackup, readRecoveryBackup, encodeRecoveryBytes, recoveryHash } from './project-recovery-backup';
import { OfflineStoreService } from '../offline/offline-store.service';
import { RecoveryJob, executeRecoveryRestore, newRecoveryJob } from './project-recovery-restore';
import { projectExportFileBase } from '../export/project-export.models';

@Injectable({providedIn:'root'})
export class ProjectRecoveryService {
 private readonly remote=inject(SupabaseProjectRecoveryRepository);
 private readonly session=inject(SessionService);
 private readonly store=inject(OfflineLibraryStore);
 private readonly media=inject(MediaStoragePort);
 private readonly drafts=inject(OfflineStoreService);
 private owner():string {const id=this.session.user()?.id;if(!id)throw Error('Inicia sesión para acceder a tus respaldos locales.');return id;}
 private guard(id:string):void{if(this.owner()!==id)throw Error('La cuenta cambió. La recuperación se detuvo.');}
 async create(projectId:string):Promise<ProjectRecoveryBackup>{
  const owner=this.owner();const snapshot=await this.remote.rpc('export_project_recovery',{target_project_id:projectId}) as RecoverySnapshot;this.guard(owner);
  if((snapshot.project['config'] as RecoveryRow|undefined)?.['recoveryState']==='IMAGES_PENDING')throw Error('Termina o reanuda la restauración de esta obra antes de crear otro respaldo. La copia original se conserva.');
  const copies=(await this.drafts.list(projectId)).filter(r=>r.syncState!=='SYNCED') as unknown as RecoveryRow[];
  const pendingImages=[];
  for(const upload of await this.drafts.mediaUploads(projectId)){const bytes=new Uint8Array(await upload.file.arrayBuffer());pendingImages.push({id:upload.id,mime:upload.fileType,size:bytes.length,sha256:await recoveryHash(bytes),base64:encodeRecoveryBytes(bytes),input:upload.input as unknown as RecoveryRow});}this.guard(owner);
  const backup=await createRecoveryBackup(snapshot,async row=>{
   const blob=await this.media.download({id:String(row['id']),provider:row['storage_provider']==='R2'?'R2':'SUPABASE',storagePath:typeof row['storage_path']==='string'?row['storage_path']:null,objectKey:typeof row['object_key']==='string'?row['object_key']:null});this.guard(owner);return new Uint8Array(await blob.arrayBuffer());
  },{copies,images:pendingImages});this.guard(owner);
  await this.stage(backup);return backup;
 }
 async download(projectId:string):Promise<void>{const backup=await this.create(projectId);this.downloadPackage(backup);}
 downloadPackage(backup:ProjectRecoveryBackup):void{const url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));const anchor=document.createElement('a');anchor.href=url;anchor.download=projectExportFileBase(String(backup.snapshot.project['title']))+'-'+backup.createdAt.replace(/[^0-9]/g,'')+'-'+backup.sha256.slice(0,12)+'.recovery.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async stage(backup:ProjectRecoveryBackup):Promise<RecoveryJob>{
  const owner=this.owner();const validated=await readRecoveryBackup(JSON.stringify(backup));this.guard(owner);
  const previous=(await this.jobs()).find(job=>job.archiveHash===validated.sha256);if(previous)return previous;
  const job=newRecoveryJob(validated,owner);await this.persist(job);return job;
 }
 async persist(job:RecoveryJob):Promise<void>{
  // Separate job namespace within the EXISTING durable library. Removing a
  // downloaded/restored project must not silently erase its recovery package.
  this.guard(job.ownerId);await this.store.put([{key:libraryKey(job.ownerId,'PROJECT_RECOVERY',job.id),userId:job.ownerId,projectId:job.id,kind:'PROJECT_RECOVERY',id:job.id,payload:job,cachedAt:new Date().toISOString()}]);this.guard(job.ownerId);
 }
 async jobs():Promise<RecoveryJob[]>{const owner=this.owner();const entries=await this.store.listRecovery(owner);this.guard(owner);return entries.map(e=>e.payload as RecoveryJob);}
 async restore(job:RecoveryJob){
  this.guard(job.ownerId);
  return executeRecoveryRestore(job,this.remote,j=>this.persist(j),()=>this.guard(job.ownerId));
 }
 async read(file:File):Promise<ProjectRecoveryBackup>{if(file.size>128*1024*1024)throw Error('El respaldo supera 128 MiB.');return readRecoveryBackup(await file.text());}
 async verifyLocal(job:RecoveryJob):Promise<ProjectRecoveryBackup>{this.guard(job.ownerId);const b=await readRecoveryBackup(JSON.stringify(job.backup));this.guard(job.ownerId);return b;}
 async restoreAnother(job:RecoveryJob){const backup=await this.verifyLocal(job);const next=newRecoveryJob(backup,this.owner());await this.persist(next);return this.restore(next);}
 async removeLocal(job:RecoveryJob):Promise<void>{this.guard(job.ownerId);await this.store.removeProject(job.ownerId,job.id);this.guard(job.ownerId);}
}
