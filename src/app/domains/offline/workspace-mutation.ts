import type { Project, ProjectModule } from '../../shared/models';
import type { OfflineRecord } from './offline.models';
import type { ProjectListQuery, ProjectSummary } from '../../core/services';

export type WorkspaceTarget = 'PROJECT' | 'MODULE';
export const PROJECT_COLUMNS: Record<string,string> = {
 title:'title', description:'description', projectType:'project_type', writingLocale:'writing_locale',
 primaryGenre:'primary_genre', secondaryGenres:'secondary_genres', customGenre:'custom_genre',
 templateId:'template_id', coverMediaId:'cover_media_id', representativeMediaId:'representative_media_id',
 primaryColor:'primary_color', icon:'icon', tagline:'tagline', progress:'progress', status:'status', isFavorite:'is_favorite',
};
export const MODULE_COLUMNS: Record<string,string> = {
 name:'display_name',description:'description',icon:'icon',color:'color',viewMode:'view_mode',cardSize:'card_size',
 isHidden:'is_hidden',isFavorite:'is_favorite',position:'position',config:'config',
};
export function workspaceConflict(message='La configuración cambió. Compara ambas versiones antes de sincronizar.'):Error {
 return Object.assign(new Error(message),{code:'PT409',context:'WORKSPACE'});
}
export function object(value:unknown):Record<string,unknown>{
 return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
}
export function workspaceSnapshot(base:Project|ProjectModule,target:WorkspaceTarget,mutation:Record<string,unknown>,configPatch:Record<string,unknown>={}):Project|ProjectModule {
 const next={...base} as unknown as Record<string,unknown>;
 for(const [field,column] of Object.entries(target==='PROJECT'?PROJECT_COLUMNS:MODULE_COLUMNS))if(column in mutation)next[field]=mutation[column];
 if(target==='PROJECT'&&Object.keys(configPatch).length){
  next['config']={...object(next['config']),...configPatch};
  for(const field of ['formatKey','scope','experienceMode','editorExperience','writingProfile'])if(field in configPatch)next[field]=configPatch[field];
 }
 return next as unknown as Project|ProjectModule;
}
export function overlayWorkspace<T extends {project:Project;modules:ProjectModule[]}>(workspace:T,records:readonly OfflineRecord[]):T{
 const result={...workspace,project:{...workspace.project},modules:workspace.modules.map(module=>({...module}))};
 for(const record of records){
  if(record.kind!=='WORKSPACE'||record.projectId!==workspace.project.id)continue;
  const target=record.payload['target'] as WorkspaceTarget;
  const current=target==='PROJECT'?result.project:result.modules.find(module=>module.id===record.remoteId);
  if(!current)continue;
  if(record.syncState==='SYNCED'&&record.serverUpdatedAt&&new Date(current.updatedAt).getTime()>new Date(record.serverUpdatedAt).getTime())continue;
  const next=workspaceSnapshot(current,target,object(record.payload['mutation']),object(record.payload['configPatch']));
  next.localRevision=record.localRevision;
  next.updatedAt=new Date(record.syncState==='SYNCED'&&record.serverUpdatedAt?record.serverUpdatedAt:record.updatedAt);
  if(record.syncState==='SYNCED'&&record.serverUpdatedAt)next.revisionToken=record.serverUpdatedAt;
  // Never turn the device's clock into a remote CAS revision.
  if(target==='PROJECT')result.project=next as Project;
  else result.modules=result.modules.map(module=>module.id===next.id?next as ProjectModule:module);
 }
 return result;
}
/** Order-insensitive JSON equality, including nested config and arrays. */
export function sameJson(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameJson(v,b[i]));
 if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
 const x=object(a),y=object(b),keys=Object.keys(x);
 return keys.length===Object.keys(y).length&&keys.every(key=>key in y&&sameJson(x[key],y[key]));
}

export function mergeWorkspaceCatalog<T extends Project|ProjectSummary>(items:T[],local:Project[],pending:Set<string>,query:ProjectListQuery,includePending:boolean):T[]{
 const byId=new Map(items.filter(item=>includePending||!pending.has(item.id)).map(item=>[item.id,item]));
 for(const item of local)if(pending.has(item.id))byId.set(item.id,{...byId.get(item.id),...item} as T);
 const search=query.search?.trim().toLocaleLowerCase();
 return [...byId.values()].filter(item=>item.status===(query.status??'ACTIVE')&&(!query.favoritesOnly||item.isFavorite)
  &&(!search||item.title.toLocaleLowerCase().includes(search))&&(!query.projectTypes?.length||query.projectTypes.includes(item.projectType)))
  .sort((a,b)=>query.sort==='NAME'?a.title.localeCompare(b.title):query.sort==='TYPE'?a.projectType.localeCompare(b.projectType)||a.title.localeCompare(b.title):new Date(b.updatedAt).getTime()-new Date(a.updatedAt).getTime());
}
