import {uiText} from '../../shared/i18n/ui-locale';
import {Component,ChangeDetectionStrategy,computed,inject,input,OnInit} from '@angular/core';
import {RouterLink} from '@angular/router';
import {AdRewardService} from './ad-reward.service';
import {RewardPersonalizationService} from '../gamification/reward-personalization.service';
import {nearbyAdRewards} from '../gamification/reward-discovery';
import {EntitlementsService} from './entitlements.service';
@Component({selector:'app-contextual-rewards',standalone:true,imports:[RouterLink],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`@if(recommendations().length){<section class="contextual-rewards" [attr.aria-label]="tr('Recompensas descubiertas')"><header><strong>{{ tr('Casi tuyo') }}</strong><a routerLink="/gamification/rewards">{{ tr('Tu colección') }}</a></header>
 @for(reward of recommendations();track reward.id){<article><div><strong>{{reward.name}}</strong><small>{{ tr('Descubierto · {p0}/2 anuncios · Permanente', {p0: (ads.completed(reward.id))}) }}</small><span aria-hidden="true">{{ads.completed(reward.id)>0?'●':'○'}} {{ads.completed(reward.id)>1?'●':'○'}}</span></div>
 <button type="button" [disabled]="ads.busy()" (click)="unlock(reward.id)">{{entitlements.adsFree()?tr('Obtener con Supporter'):tr('Ver anuncio')}}</button></article>}
 @if(ads.message()){<p role="status">{{ads.message()}}</p>}</section>}`,
 styles:[`:host{display:block}.contextual-rewards{margin-block:20px;padding-block:16px;border-block:1px solid var(--scr-border);font-size:var(--scr-type-small)}header,article{display:flex;justify-content:space-between;align-items:center;gap:12px}article{padding-block:10px}article div{display:grid;gap:4px}small{color:var(--scr-text-secondary)}button{min-height:40px;padding:8px 12px;border:1px solid var(--scr-border);border-radius:8px;background:var(--scr-surface);color:inherit}a{color:var(--scr-primary)}`]})
export class ContextualRewardsComponent implements OnInit {
  readonly tr = uiText;

 readonly categories=input<readonly string[]>([]);readonly ads=inject(AdRewardService);readonly library=inject(RewardPersonalizationService);readonly entitlements=inject(EntitlementsService);
 readonly recommendations=computed(()=>nearbyAdRewards(this.library.library()?.definitions??[],this.library.unlockedIds(),this.categories(),id=>this.ads.completed(id)));
 async ngOnInit():Promise<void>{await this.library.initialize();await this.ads.refresh().catch(()=>{});this.library.contextualAdProgress.set(new Map(this.ads.progress().map(p=>[p.rewardId,p.adsCompleted])));for(const reward of this.recommendations())this.ads.discoveredReward(reward.id);}
 async unlock(id:string):Promise<void>{const unlocked=await this.ads.requestReward(id);this.library.contextualAdProgress.set(new Map(this.ads.progress().map(p=>[p.rewardId,p.adsCompleted])));if(unlocked)await this.library.reload({syncStats:false});}
}
