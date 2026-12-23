import { Injectable } from '@angular/core';
import {environment} from '../../../environments/environment';

import { AdMobPlugin, adMobAvailable, type AdMobConsentInfo } from './admob.plugin';
import {
  CONSENT_UNRESOLVED,
  ConsentPort,
  ConsentState,
  interpretConsent,
} from './consent.port';

/**
 * Consentimiento real vía UMP.
 *
 * El formulario se enseña solo cuando UMP dice que hace falta y que existe.
 * Nunca se insiste ni se vuelve a preguntar por nuestra cuenta: quien ya
 * decidió, decidió, y reabrir es cosa suya desde Ajustes.
 */
@Injectable({ providedIn: 'root' })
export class AdMobConsentAdapter extends ConsentPort {
  private pending:Promise<ConsentState>|null=null;
  private refreshed=false;
  private sdkUpdate:Promise<AdMobConsentInfo>|null=null;
  private requestInfo():Promise<AdMobConsentInfo>{
    if(!this.sdkUpdate){
      const task=AdMobPlugin.requestConsentInfo(this.debugOptions());this.sdkUpdate=task;
      const release=()=>{if(this.sdkUpdate===task)this.sdkUpdate=null;};
      void task.then(release,release);
    }
    // Keep the SDK call itself shared even after a UI deadline expires.
    return consentDeadline(this.sdkUpdate);
  }
  override gather(options:{force?:boolean}={}):Promise<ConsentState>{
    if(this.pending)return this.pending;
    if(this.refreshed&&!options.force)return Promise.resolve(this.state());
    return this.attempt(async()=>{
      const initial=interpretConsent(await this.requestInfo());
      if(initial.status==='REQUIRED'&&initial.formAvailable)return interpretConsent(await AdMobPlugin.showConsentForm());
      return initial;
    });
  }
  private debugOptions():Record<string,unknown>|undefined{
    const debug=environment.adMob?.consentDebug;
    if(environment.production||!debug)return undefined;
    return {debugGeography:debug.geography==='EEA'?1:2,testDeviceIdentifiers:[...debug.testDeviceIds]};
  }
  private attempt(read:()=>Promise<ConsentState>):Promise<ConsentState>{
    if(!adMobAvailable())return Promise.resolve(CONSENT_UNRESOLVED);
    this.busy.set(true);this.error.set(null);
    this.pending=(async()=>{
      try{const state=await read();this.state.set(state);this.refreshed=true;return state;}
      catch(error){
        this.state.set(CONSENT_UNRESOLVED);this.refreshed=false;
        this.error.set((await import('./ad-failure')).adFailureMessage(error,'CONSENT'));
        return CONSENT_UNRESOLVED;
      }finally{this.busy.set(false);this.pending=null;}
    })();
    return this.pending;
  }

  override async showPrivacyOptions(): Promise<void> {
    if(this.pending)throw Error('Ya hay un formulario o una actualización UMP en curso.');
    if(!this.privacyOptionsRequired())throw Error('UMP no requiere opciones de anuncios en este momento.');
    const state=await this.attempt(async()=>{
      if(!AdMobPlugin.showPrivacyOptionsForm)throw Error('La API de privacidad UMP no está disponible.');
      await AdMobPlugin.showPrivacyOptionsForm();
      // Plugin 7.2 returns void here. Read UMP again, never retain permission
      // from before the user changed their privacy choices.
      return interpretConsent(await this.requestInfo());
    });
    if(state===CONSENT_UNRESOLVED)throw Error(this.error()??'No se pudieron actualizar las preferencias de anuncios.');
  }
}
async function consentDeadline<T>(read:Promise<T>):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([read,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Consent network timeout')),10000);})]);}
  finally{clearTimeout(timer);}
}
