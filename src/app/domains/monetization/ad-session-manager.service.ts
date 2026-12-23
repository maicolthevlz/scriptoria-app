import {Injectable,inject} from '@angular/core';
import {SessionService} from '../../core/services';
import {criticalAdFlowActive,enterAdCriticalFlow} from './ad-critical-flow';
export const GENERAL_AD_COOLDOWN=24*60*60*1000;
export const FULLSCREEN_COOLDOWN=5*60*1000;
export function naturalAdTransition(url:string):boolean{
 const path=url.split(/[?#]/u)[0];return ['/home','/projects','/statistics','/gamification','/profile'].includes(path);
}
/** Single fullscreen lease. App Open is unsupported/unconfigured and remains off. */
@Injectable({providedIn:'root'})
export class AdSessionManager {
 private readonly session=inject(SessionService);
 private active=false;private lastFullscreenAdAt=0;private lastRewardedAdAt=0;private adsShownThisSession=0;
 private generalCooldown=GENERAL_AD_COOLDOWN;private fullscreenCooldown=FULLSCREEN_COOLDOWN;
 configure(data:Record<string,unknown>):void{
  const rules=data['reward_rules'] as Record<string,unknown>|undefined;
  const hours=rules?.['generalAdCooldownHours'],minutes=rules?.['fullscreenCooldownMinutes'];
  if(typeof hours==='number'&&Number.isFinite(hours))this.generalCooldown=Math.max(24,Math.min(720,hours))*3600000;
  if(typeof minutes==='number'&&Number.isFinite(minutes))this.fullscreenCooldown=Math.max(1,Math.min(1440,minutes))*60000;
 }
 enterCritical():()=>void{return enterAdCriticalFlow();}
 private key():string|null{const actor=this.session.user()?.id;return actor?`scriptoria.ads.general.v2.${actor}`:null;}
 private previousGeneral():number{try{return Number(localStorage.getItem(this.key()??'')??0)||0;}catch{return 0;}}
 canShowFullscreenAd(now=Date.now()):boolean{
  return !!this.key()&&!this.active&&!criticalAdFlowActive()&&naturalAdTransition(typeof location==='undefined'?'':location.pathname)
   &&now-this.previousGeneral()>=this.generalCooldown&&now-Math.max(this.lastFullscreenAdAt,this.lastRewardedAdAt)>=this.fullscreenCooldown
   &&!(typeof document!=='undefined'&&(document.visibilityState==='hidden'||document.querySelector('ion-modal[is-open="true"],ion-alert,input:focus,textarea:focus,[data-critical-flow="true"]')));
 }
 async rewarded<T>(task:()=>Promise<T>,unavailable:T):Promise<T>{
  if(this.active)return unavailable;this.active=true;
  try{return await task();}finally{this.lastRewardedAdAt=Date.now();this.lastFullscreenAdAt=Date.now();this.active=false;}
 }
 async automatic(task:()=>Promise<boolean>):Promise<boolean>{
  if(!this.canShowFullscreenAd())return false;this.active=true;const key=this.key();
  try{const shown=await task();if(shown){this.adsShownThisSession++;this.lastFullscreenAdAt=Date.now();try{if(key)localStorage.setItem(key,String(this.lastFullscreenAdAt));}catch{}}return shown;}
  finally{this.active=false;}
 }
}
