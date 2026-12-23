import {uiText} from '../../shared/i18n/ui-locale';
import { DestroyRef, Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { SessionService } from '../../core/services';
import { GamificationRepository } from '../../data/repositories/gamification.repository';
import { LocalEcosystemTestService } from '../../core/local-ecosystem-test.service';
import type { ProgressionFeature } from './progression-catalog';
import {isProgressionFeature} from './progression-feature-keys';
import { AMBIENCE_KEYS } from '../../shared/sound/ambience';
import { isBaseWritingFeature } from './writing-reward-features';

export interface ProgressionTitle {id:string;name:string;level:number;unlocked:boolean;}
export interface ProgressionAccess {userId:string;level:number;features:ProgressionFeature[];sounds:string[];titles:ProgressionTitle[];verifiedAt:string;requirements?:Readonly<Record<string,string>>;}
/** A bounded, account-bound server snapshot. Never a balance or grant authority. */
@Injectable({providedIn:'root'})
export class ProgressionAccessService implements OnDestroy {
  private readonly session=inject(SessionService);
  private readonly repository=inject(GamificationRepository);
  private readonly localTest=inject(LocalEcosystemTestService);
  private revision=0;
  private account:string|null=null;
  private readonly definitions=signal<(typeof import('./progression-catalog'))['PROGRESSION_FEATURES']|null>(null);
  private definitionsRequest?:Promise<void>;
  private loadDefinitions():Promise<void>{
    if(this.definitions())return Promise.resolve();
    return this.definitionsRequest??=import('./progression-catalog').then(module=>{this.definitions.set(module.PROGRESSION_FEATURES);}).finally(()=>{this.definitionsRequest=undefined;});
  }
  readonly snapshot=signal<ProgressionAccess|null>(null);
  readonly loading=signal(false);
  readonly error=signal('');
  readonly level=computed(()=>this.snapshot()?.level??1);
  private readonly reconnect=()=>{if(this.snapshot() || this.error())void this.refresh();};
  constructor(){
    if(typeof window!=='undefined')window.addEventListener('online',this.reconnect);
    inject(DestroyRef).onDestroy(this.session.onUserChange(user=>{
      const userId=user?.id??null;
      if(userId!==this.account){this.account=userId;this.revision++;this.loading.set(false);this.snapshot.set(null);this.error.set('');}
    }));
  }
  ngOnDestroy():void{if(typeof window!=='undefined')window.removeEventListener('online',this.reconnect);this.revision++;}
  has(feature:ProgressionFeature):boolean {
    if (isBaseWritingFeature(feature)) return !!this.session.user()?.id;
    if(this.localTest.active()) return true;
    const userId=this.session.user()?.id;
    return !!userId && this.snapshot()?.userId===userId && (!!this.snapshot()?.features.includes(feature)
      || (feature==='AMBIENCE' && !!this.snapshot()?.sounds.length));
  }
  hasSound(key:string):boolean {
    return key==='none' || this.localTest.active() || (this.snapshot()?.userId===this.session.user()?.id && !!this.snapshot()?.sounds.includes(key));
  }
  requirement(feature:ProgressionFeature):string {
    if (isBaseWritingFeature(feature)) return 'Disponible desde el inicio';
    const verified=this.snapshot()?.requirements?.[feature];
    if(verified)return verified;
    const item=this.definitions()?.[feature];
    if(!item){void this.loadDefinitions().catch(()=>{});return 'Consultar requisito en Recompensas';}
    return `Nivel ${item.level}${item.price ? ` o ${item.price} Tinta`:''}`;
  }
  async refresh(force=false):Promise<void>{
    const userId=this.session.user()?.id??null;
    if(userId!==this.account){this.account=userId;this.revision++;this.loading.set(false);this.snapshot.set(null);}
    if(!userId||(this.loading() && !force)) return;
    // Same-session snapshot is usable offline; cold reads use repository's bounded cache.
    const offline=typeof navigator!=='undefined' && !navigator.onLine;
    if(offline && this.snapshot()){this.error.set(uiText("Acceso parcial sin conexión; no se pueden comprar desbloqueos."));return;}
    const generation=++this.revision;
    this.loading.set(true);this.error.set('');
    try{
      const [data]=await Promise.all([this.repository.getProgressionAccess(),this.loadDefinitions()]);
      if(generation!==this.revision||this.session.user()?.id!==userId) return;
      if(!data||data['userId']!==userId||!Array.isArray(data['features'])) throw new Error('invalid_progression');
      const titles=Array.isArray(data['titles']) ? data['titles'].filter((value):value is ProgressionTitle=>!!value && typeof value.id==='string' && typeof value.name==='string' && Number.isInteger(value.level) && value.level>=1 && value.level<=50 && typeof value.unlocked==='boolean').slice(0,50) : [];
      const sounds=Array.isArray(data['sounds']) ? data['sounds'].filter((value):value is string=>typeof value==='string' && value!=='none' && (AMBIENCE_KEYS as readonly string[]).includes(value)) : [];
      const requirements:Record<string,string>={};
      if(data['requirements']&&typeof data['requirements']==='object')for(const [key,value] of Object.entries(data['requirements']))if(isProgressionFeature(key)&&typeof value==='string'&&value.length<=500)requirements[key]=value;
      this.snapshot.set({userId,level:Math.min(50,Math.max(1,Number(data['level'])||1)),features:data['features'].filter(isProgressionFeature),sounds,titles,verifiedAt:String(data['verifiedAt']),requirements});
      if(offline)this.error.set(uiText("Acceso parcial: copia verificada previamente, sin compras ni autorización IA offline."));
    }catch{if(generation===this.revision)this.error.set(uiText("No fue posible verificar los desbloqueos. Escribir y guardar siguen disponibles."));}
    finally{if(generation===this.revision)this.loading.set(false);}
  }
}
