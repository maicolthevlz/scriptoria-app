import { ProjectRecoveryBackup, RecoverySnapshot, ALL_RECOVERY_TABLES, canonicalJson, decodeRecoveryBytes, readRecoveryBackup, recoveryHash, remapRecoverySnapshot, validateRecoverySnapshot } from './project-recovery-backup';
export interface RecoveryJob { id:string; ownerId:string; projectId:string; archiveHash:string; ids:Record<string,string>; state:'LOCAL'|'RESTORING'|'VERIFIED'; backup:ProjectRecoveryBackup; updatedAt:string; }
export function newRecoveryJob(backup:ProjectRecoveryBackup,ownerId:string):RecoveryJob {
 const projectId=crypto.randomUUID(),ids:Record<string,string>={[String(backup.snapshot.project['id'])]:projectId};
 for(const table of ALL_RECOVERY_TABLES)for(const row of backup.snapshot.tables[table]??[])if(row['id'])ids[String(row['id'])]??=crypto.randomUUID();
 return {id:crypto.randomUUID(),ownerId,projectId,archiveHash:backup.sha256,ids,state:'LOCAL',backup,updatedAt:new Date().toISOString()};
}
export interface RecoveryRemote {
 rpc(name:string,args:Record<string,unknown>):Promise<unknown>;
 readImage(path:string):Promise<Uint8Array|null>;
 writeImage(path:string,bytes:Uint8Array,mime:string):Promise<void>;
}
/** Content comparison deliberately ignores server touch timestamps and job status only. */
export function recoveryContent(snapshot:RecoverySnapshot):string {
 const copy=structuredClone(snapshot);
 const clean=(row:Record<string,unknown>)=>{delete row['updated_at'];};
 clean(copy.project);delete copy.project['last_opened_at'];
 const config=copy.project['config'];if(config&&typeof config==='object')delete (config as Record<string,unknown>)['recoveryState'];
 for(const table of ALL_RECOVERY_TABLES){const rows=copy.tables[table]??=[];for(const row of rows)clean(row);rows.sort((a,b)=>{const left=canonicalJson(a),right=canonicalJson(b);return left<right?-1:left>right?1:0;});}
 return canonicalJson(copy);
}
/** Can restart after any await, including a lost COMMIT response. No overwrite/upsert. */
export async function executeRecoveryRestore(job:RecoveryJob,remote:RecoveryRemote,checkpoint:(job:RecoveryJob)=>Promise<void>,assertAccount:()=>void):Promise<{projectId:string;records:number;images:number;contentHash:string}> {
 assertAccount();const backup=await readRecoveryBackup(JSON.stringify(job.backup));
 if(backup.sha256!==job.archiveHash)throw Error('El archivo cambió desde el inicio de la restauración.');
 const snapshot=remapRecoverySnapshot(backup.snapshot,job.projectId,job.ownerId,job.ids);validateRecoverySnapshot(snapshot);
 job={...job,state:'RESTORING',updatedAt:new Date().toISOString()};await checkpoint(job);assertAccount();
 await remote.rpc('begin_project_recovery',{restore_id:job.id,target_project_id:job.projectId,archive_hash:job.archiveHash,project_data:snapshot.project});assertAccount();
 await remote.rpc('apply_project_recovery',{restore_id:job.id,archive_hash:job.archiveHash,snapshot});assertAccount();
 for(const image of backup.images){
  const id=job.ids[image.id],path=`${job.ownerId}/${job.projectId}/recovery/${id}`;
  let existing=await remote.readImage(path);assertAccount();
  if(existing===null){await remote.writeImage(path,decodeRecoveryBytes(image.base64),image.mime);assertAccount();existing=await remote.readImage(path);assertAccount();}
  if(existing===null||await recoveryHash(existing)!==image.sha256)throw Error('La imagen restaurada no coincide. No se sobrescribió el objeto; conserva el respaldo.');
 }
 const actual=await remote.rpc('export_project_recovery',{target_project_id:job.projectId}) as RecoverySnapshot;assertAccount();validateRecoverySnapshot(actual);
 const expectedContent=recoveryContent(snapshot),actualContent=recoveryContent(actual);
 if(expectedContent!==actualContent)throw Error('La comparación del proyecto restaurado falló. El respaldo original se conserva.');
 await remote.rpc('finish_project_recovery',{restore_id:job.id,archive_hash:job.archiveHash});assertAccount();
 await checkpoint({...job,state:'VERIFIED',updatedAt:new Date().toISOString()});
 return {projectId:job.projectId,records:ALL_RECOVERY_TABLES.reduce((n,t)=>n+(actual.tables[t]?.length??0),0),images:backup.images.length,contentHash:await recoveryHash(actualContent)};
}
