import {Injectable} from '@angular/core';
import {supabase} from '../../core/services';
import {OmnisRepository} from '../repositories/omnis.repository';
import {readOmnisCoverage,type OmnisCoverage,type OmnisUniverse} from '../../domains/story-compiler/omnis/omnis.models';

@Injectable({providedIn:'root'})
export class SupabaseOmnisRepository extends OmnisRepository{
 async status(projectId:string,universeId:string|null){
  const {data,error}=await supabase.rpc('get_omnis_index_status',{target_project_id:projectId,target_universe_id:universeId});
  if(error)throw safeError(error);
  if(!Array.isArray(data?.projectIds)||!data.projectIds.includes(projectId))throw Error('OMNIS_INVALID_SCOPE');
  return {projectIds:data.projectIds as string[],coverage:readOmnisCoverage(data.coverage)};
 }
 async process(projectId:string):Promise<OmnisCoverage>{
  const {data,error}=await supabase.rpc('process_omnis_index_batch',{target_project_id:projectId,max_chunks:64});
  if(error)throw safeError(error);return readOmnisCoverage(data?.coverage);
 }
 async retry(projectId:string):Promise<void>{const {error}=await supabase.rpc('retry_omnis_index',{target_project_id:projectId});if(error)throw safeError(error);}
 async universes(projectId:string):Promise<readonly OmnisUniverse[]>{
  const {data,error}=await supabase.from('narrative_universes').select('id,title,narrative_universe_projects(project_id)').is('revoked_at',null);
  if(error)throw safeError(error);
  return(data??[]).map(row=>({id:row.id as string,title:row.title as string,
   projectIds:(row.narrative_universe_projects as {project_id:string}[]).map(p=>p.project_id)})).filter(u=>u.projectIds.includes(projectId));
 }
 async link(title:string,projectIds:readonly string[],authorized:boolean):Promise<string>{
  const {data,error}=await supabase.rpc('create_narrative_universe',{target_title:title,target_project_ids:[...projectIds],authorizes_link:authorized});
  if(error)throw safeError(error);if(typeof data!=='string')throw Error('OMNIS_INVALID_UNIVERSE');return data;
 }
 async revoke(universeId:string):Promise<void>{const {error}=await supabase.rpc('revoke_narrative_universe',{target_universe_id:universeId});if(error)throw safeError(error);}
}
function safeError(error:{code?:string}):Error{
 return Error(error.code==='PGRST202'||error.code==='42883'||error.code==='42P01'?'OMNIS_NOT_INSTALLED'
  :error.code==='42501'?'OMNIS_FORBIDDEN':'OMNIS_UNAVAILABLE');
}
