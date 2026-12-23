import {Injectable,inject} from '@angular/core';
import {ContextualRewardsRepository} from '../../data/supabase/contextual-rewards.repository';
import {SessionService} from '../../core/services';
import {AdPolicyService} from './ad-policy.service';
import {AdSessionManager} from './ad-session-manager.service';
import {EntitlementsService} from './entitlements.service';
import type {UploadMediaInput} from '../media/media.models';
type ImageTarget=Pick<UploadMediaInput,'projectId'|'entityId'|'documentId'|'category'|'profileAvatar'>&{mediaId:string};
@Injectable({providedIn:'root'})
export class ImageUploadGateService {
 private readonly repository=inject(ContextualRewardsRepository);private readonly ads=inject(AdPolicyService);
 private readonly session=inject(SessionService);private readonly fullscreen=inject(AdSessionManager);
 private readonly entitlements=inject(EntitlementsService);
 async unlock(input:ImageTarget):Promise<boolean>{
  const actor=this.session.user()?.id;if(!actor)return false;
  const leave=this.fullscreen.enterCritical();
  try{
   const read=()=>input.profileAvatar?this.repository.profileImage(input.mediaId):this.repository.image(input.projectId,input.mediaId,input.entityId??null,input.documentId??null,input.category??'OTHER');
   const permit=await read();if(permit.state!=='PENDING_UNLOCK')return actor===this.session.user()?.id;
   const [{alertController},{defineCustomElement}]=await Promise.all([import('@ionic/core'),import('@ionic/core/components/ion-alert.js')]);defineCustomElement();
   const alert=await alertController.create({header:'Carga adicional opcional',message:'Esta carga supera la capacidad gratuita incluida. Tu imagen permanece en este dispositivo y puedes seguir escribiendo, recuperar y exportar tus datos. Si quieres subirla, puedes usar una recompensa voluntaria.',buttons:[{text:'Mantener en este dispositivo',role:'cancel'},...(!this.entitlements.adsFree()?[{text:'Ver anuncio y subir',role:'confirm'}]:[])]});
   await alert.present();const answer=await alert.onDidDismiss();if(answer.role!=='confirm'||actor!==this.session.user()?.id)return false;
   void this.repository.event('image_upload_ad_requested','IMAGE_UPLOAD');
   const result=await this.ads.showRewarded('IMAGE_UPLOAD',{mediaId:input.mediaId});if(!result.earned)return false;
   for(let i=0;i<8;i++){
    if(actor!==this.session.user()?.id)return false;
    if((await read()).state!=='PENDING_UNLOCK')return true;
    if(i<7)await new Promise(resolve=>setTimeout(resolve,1500));
   }return false;
  }finally{leave();}
 }
}
