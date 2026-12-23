import {Injectable} from '@angular/core';
import {supabase} from '../../core/services';
export interface RewardProgress {rewardId:string;adsRequired:number;adsCompleted:number;unlocked:boolean;unlockedAt:string|null;}
export interface ImagePermission {state:'PENDING_UNLOCK'|'UNLOCKED'|'CONSUMED';method:string;}
export async function recordMonetizationEvent(event:string,placement:string|null=null,rewardId:string|null=null):Promise<void>{try{await supabase.rpc('record_monetization_event',{target_event:event,target_placement:placement,target_reward_id:rewardId});}catch{/* Analytics must never block the writer. */}}
@Injectable({providedIn:'root'})
export class ContextualRewardsRepository {
 async profileImage(mediaId:string):Promise<ImagePermission>{const {data,error}=await supabase.rpc('authorize_profile_image_upload',{target_media_id:mediaId});if(error)throw error;if(!data||!['PENDING_UNLOCK','UNLOCKED','CONSUMED'].includes(data.state))throw Error('No se pudo verificar la carga de perfil.');return data;}
 async supporterReward(rewardId:string):Promise<void>{const {error}=await supabase.rpc('claim_my_supporter_ad_reward',{target_reward_id:rewardId});if(error)throw error;}
 event(event:string,placement:string|null=null,rewardId:string|null=null):Promise<void>{return recordMonetizationEvent(event,placement,rewardId);}
 async card(key?:string|null):Promise<string|null>{const {data,error}=key===undefined?await supabase.rpc('get_my_card_background'):await supabase.rpc('set_my_card_background',{target_key:key});if(error)throw error;return typeof data==='string'?data:null;}
 async progress():Promise<RewardProgress[]>{const {data,error}=await supabase.rpc('get_my_contextual_reward_progress');if(error)throw error;return Array.isArray(data)?data:[];}
 async image(projectId:string,mediaId:string,entityId:string|null,documentId:string|null,category:string):Promise<ImagePermission>{
  const {data,error}=await supabase.rpc('authorize_image_upload',{target_project_id:projectId,target_media_id:mediaId,target_entity_id:entityId,target_document_id:documentId,target_category:category});
  if(error)throw error;if(!data||!['PENDING_UNLOCK','UNLOCKED','CONSUMED'].includes(data.state))throw Error('No se pudo verificar esta carga.');return data;
 }
}
