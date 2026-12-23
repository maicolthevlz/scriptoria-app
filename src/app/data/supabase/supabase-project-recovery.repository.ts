import {Injectable} from '@angular/core';
import {supabase} from '../../core/services';
import type {RecoveryRemote} from '../../domains/archive/project-recovery-restore';
/** Recovery uses the existing private Storage protocol, independently of ads. */
@Injectable({providedIn:'root'})
export class SupabaseProjectRecoveryRepository implements RecoveryRemote {
 async rpc(name:string,args:Record<string,unknown>):Promise<unknown>{const result=await supabase.rpc(name,args);if(result.error)throw Error('No se pudo completar '+name+': '+result.error.code);return result.data;}
 async readImage(path:string):Promise<Uint8Array|null>{
  const r=await supabase.storage.from('project-media').createSignedUrl(path,60);if(r.error){if(['404','400'].includes(String(r.error.statusCode)))return null;throw Error('No se pudo comprobar la imagen existente.');}
  const response=await fetch(r.data.signedUrl+'&recovery='+crypto.randomUUID(),{cache:'no-store',signal:AbortSignal.timeout(30000)});if(response.status===404)return null;if(!response.ok)throw Error('No se pudo leer la imagen para verificarla.');return new Uint8Array(await response.arrayBuffer());
 }
 async writeImage(path:string,bytes:Uint8Array,mime:string):Promise<void>{const r=await supabase.storage.from('project-media').upload(path,new Blob([new Uint8Array(bytes).buffer],{type:mime}),{contentType:mime,upsert:false});if(r.error)throw Error('La subida se interrumpió. Reintenta para comprobar y continuar sin duplicar.');}
}
