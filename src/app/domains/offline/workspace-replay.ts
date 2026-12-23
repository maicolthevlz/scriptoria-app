import type { SupabaseClient } from '@supabase/supabase-js';
import type { Project, ProjectModule } from '../../shared/models';
import type { OfflineRecord } from './offline.models';
import { MODULE_COLUMNS, PROJECT_COLUMNS, object, sameJson, workspaceConflict } from './workspace-mutation';

export interface WorkspaceRemoteVersion {raw:Record<string,unknown>;snapshot:Project|ProjectModule;revision:string;}
interface ReplayPorts {
 client:SupabaseClient;
 userId:()=>string|undefined;
 read:()=>Promise<WorkspaceRemoteVersion>;
 map:(raw:Record<string,unknown>)=>Project|ProjectModule;
}
/** Loaded when replay is needed; the startup bundle need not include it. */
export async function replayWorkspace(record:OfflineRecord,force:boolean,ports:ReplayPorts):Promise<WorkspaceRemoteVersion>{
 const remote=await ports.read(),target=record.payload['target'];
 const assertOwner=()=>{if(ports.userId()!==record.userId)throw Object.assign(new Error('La cuenta cambió durante el envío.'),{code:'42501'});};
 assertOwner();
 const allowed=new Set(Object.values(target==='PROJECT'?PROJECT_COLUMNS:MODULE_COLUMNS));
 const stored=object(record.payload['mutation']);
 const mutation=Object.fromEntries(Object.entries(stored).filter(([key])=>allowed.has(key)));
 if(Object.keys(mutation).length!==Object.keys(stored).length)throw workspaceConflict('La copia contiene ajustes de otra versión. Exporta y revisa antes de sincronizar.');
 const configPatch=object(record.payload['configPatch']);
 if(target==='PROJECT'&&Object.keys(configPatch).length)mutation['config']={...object(remote.raw['config']),...configPatch};
 const matches=Object.entries(mutation).every(([key,value])=>sameJson(remote.raw[key],value));
 const expected=force||record.payload['resolutionBase']!==undefined?record.payload['resolutionBase']:record.serverUpdatedAt;
 if(!matches&&(typeof expected!=='string'||remote.revision!==expected))throw workspaceConflict();
 if(matches)return remote;
 const table=target==='PROJECT'?'projects':'project_modules';
 let query=ports.client.from(table).update(mutation).eq('id',record.remoteId!).eq('updated_at',expected as string);
 query=target==='PROJECT'?query.eq('id',record.projectId):query.eq('project_id',record.projectId);
 const result=await query.select('*').maybeSingle();
 if(result.error)throw result.error;
 if(!result.data)throw workspaceConflict();
 assertOwner();
 const raw=result.data as Record<string,unknown>;
 if(typeof raw['updated_at']!=='string')throw new Error('No se pudo confirmar la revisión de configuración.');
 return {raw,revision:raw['updated_at'],snapshot:ports.map(raw)};
}
