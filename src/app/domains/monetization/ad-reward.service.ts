import {uiText} from '../../shared/i18n/ui-locale';
import {Injectable,effect,inject,signal} from '@angular/core';
import {SessionService} from '../../core/services';
import {ContextualRewardsRepository,type RewardProgress} from '../../data/supabase/contextual-rewards.repository';
import {AdPolicyService} from './ad-policy.service';
import {EntitlementsService} from './entitlements.service';

/** The SSV ledger is the authority. Local progress is display-only. */
@Injectable({providedIn:'root'})
export class AdRewardService {
 private readonly entitlements=inject(EntitlementsService);
 private readonly repository=inject(ContextualRewardsRepository);
 private readonly session=inject(SessionService);
 private readonly ads=inject(AdPolicyService);
 readonly progress=signal<readonly RewardProgress[]>([]);
 readonly busy=signal(false);
 readonly message=signal('');
 private actor:string|null=null;
 private readonly discovered=new Set<string>();
 discoveredReward(id:string):void{const key=`${this.session.user()?.id}:${id}`;if(this.discovered.has(key))return;this.discovered.add(key);void this.repository.event('reward_discovered','REWARD_UNLOCK',id).catch(()=>{});}
 constructor(){effect(()=>{const actor=this.session.user()?.id??null;if(actor!==this.actor){this.actor=actor;this.progress.set([]);if(actor)void this.refresh().catch(()=>{});}});}
 completed(id:string):number{return this.progress().find(p=>p.rewardId===id)?.adsCompleted??0;}
 async refresh():Promise<void>{const actor=this.session.user()?.id;if(!actor)return;const progress=await this.repository.progress();if(actor===this.session.user()?.id)this.progress.set(progress);}
 async requestReward(rewardId:string):Promise<boolean>{
  if(this.busy())return false;const actor=this.session.user()?.id;if(!actor)return false;
  this.busy.set(true);this.message.set('');
  try{
   if(this.entitlements.adsFree()){
    await this.repository.supporterReward(rewardId);await this.refresh();
    void this.repository.event('premium_ad_bypass','REWARD_UNLOCK',rewardId);this.message.set(uiText("Desbloqueado con Supporter, sin anuncios."));return true;
   }
   await this.refresh();const before=this.completed(rewardId);
   if(this.progress().find(p=>p.rewardId===rewardId)?.unlocked)return true;
   void this.repository.event('reward_ad_started','REWARD_UNLOCK',rewardId);
   const outcome=await this.ads.showRewarded('REWARD_UNLOCK',{rewardId});
   if(!outcome.earned){void this.repository.event('reward_ad_failed','REWARD_UNLOCK',rewardId);this.message.set((this.ads.rewardedError?.() || 'No se completó el anuncio o no hay uno disponible.')+' Tu progreso se conserva.');return false;}
   for(let i=0;i<8;i++){
    if(actor!==this.session.user()?.id)return false;
    await this.refresh();const row=this.progress().find(p=>p.rewardId===rewardId);
    if(row?.unlocked){this.message.set(uiText("Desbloqueado permanentemente. Ya puedes aplicarlo."));return true;}
    if((row?.adsCompleted??0)>before){this.message.set(uiText("{p0}/2 anuncios completados. Tu progreso está guardado.", {p0: (row!.adsCompleted)}));return false;}
    if(i<7)await new Promise(resolve=>setTimeout(resolve,1500));
   }
   this.message.set(uiText("Anuncio completado. El servidor sigue validándolo; no necesitas repetirlo para acelerar la validación."));return false;
  }catch{this.message.set(uiText("No pudimos verificar la recompensa. Tu progreso anterior se conserva."));return false;}
  finally{this.busy.set(false);}
 }
}
