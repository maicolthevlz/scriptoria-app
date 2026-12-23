import {Injectable,inject} from '@angular/core';
import {OfflineLibraryStore} from '../offline/offline-library.store';
import {libraryKey} from '../offline/offline-library';
import type {GamificationDashboard,GamificationProfileIdentity,RewardLibrary,TitleDefinition,UserTitle} from './gamification.models';

interface ProfileValues {
 dashboard:GamificationDashboard;
 identity:GamificationProfileIdentity;
 titles:{definitions:TitleDefinition[];owned:UserTitle[]};
 /**
  * El catálogo de recompensas desbloqueadas.
  *
  * Existe por el Bug-2: sin conexión no cargaban los temas ni los cosméticos.
  * La causa no era de temas sino de aquí —`RewardPersonalizationService` leía
  * del servidor y no guardaba nada—, así que sin red no había de dónde leer,
  * mientras el panel y la identidad sí funcionaban offline por usar esta misma
  * caché. Era el vecino de enfrente.
  *
  * Igual que el resto de secciones: **pista de presentación**. Sirve para
  * pintar los temas que el escritor ya tenía; nunca para conceder propiedad de
  * un cosmético. Un tema visible sin conexión no es un tema regalado, y por eso
  * `valid` exige que cada fila desbloqueada sea de su dueño.
  */
 library:RewardLibrary;
}
/** Reuses the existing SQLite/IndexedDB store. Display hints only: never read
 * this cache for permissions, entitlements, rewards claims or server writes. */
@Injectable({providedIn:'root'})
export class OfflineProfileCache {
 private readonly store=inject(OfflineLibraryStore);
 async read<K extends keyof ProfileValues>(owner:string,section:K):Promise<{value:ProfileValues[K];savedAt:string}|null>{
  try{
   const id=section,entry=await profileReadWithin(this.store.get(owner,'ACCOUNT_PROFILE',id),2000);
   if(!entry||entry.userId!==owner||entry.projectId!==`account:${owner}`||entry.key!==libraryKey(owner,'ACCOUNT_PROFILE',id))return null;
   const payload=entry.payload as {version?:unknown;value?:unknown};
   if(payload?.version!==1||!valid(section,payload.value,owner))return null;
   return {value:payload.value as ProfileValues[K],savedAt:entry.cachedAt};
  }catch{return null;} // Retain an unreadable original; profile is not a write boundary.
 }
 async write<K extends keyof ProfileValues>(owner:string,section:K,value:ProfileValues[K]):Promise<void>{
  if(!valid(section,value,owner))return;
  try{await profileReadWithin(this.store.put([{key:libraryKey(owner,'ACCOUNT_PROFILE',section),userId:owner,projectId:`account:${owner}`,kind:'ACCOUNT_PROFILE',id:section,payload:{version:1,value},cachedAt:new Date().toISOString()}]),2000);}
  catch{/* A disposable profile hint must not fail an otherwise successful read. */}
 }
}
function valid(section:keyof ProfileValues,value:unknown,owner:string):boolean{
 if(!value||typeof value!=='object')return false;
 if(section==='identity')return typeof (value as GamificationProfileIdentity).displayName==='string';
 if(section==='titles'){
  const titles=value as ProfileValues['titles'];return Array.isArray(titles.definitions)&&Array.isArray(titles.owned)&&titles.owned.every(row=>row.userId===owner);
 }
 if(section==='library'){
  // Misma barrera que `titles`: una fila desbloqueada sin dueño, o de otra
  // cuenta, invalida la sección entera. Un disco compartido no puede convertir
  // el catálogo de alguien en el de quien inicie sesión después.
  const library=value as RewardLibrary;
  return Array.isArray(library.definitions)&&Array.isArray(library.unlocked)
   &&library.unlocked.every(row=>row?.userId===owner)&&!!library.equipped&&typeof library.equipped==='object';
 }
 const dash=value as GamificationDashboard;
 return dash.userGamification?.userId===owner&&dash.userStats?.userId===owner&&Number.isFinite(dash.userGamification.totalXp)
  &&typeof dash.rank?.name==='string'&&!!dash.levelInfo&&!!dash.streakInfo&&!!dash.legendaryProgress&&Array.isArray(dash.nextGoals)&&Array.isArray(dash.recentAchievements)
  &&Array.isArray(dash.progression?.activityDays)&&!!dash.progression.goals&&!!dash.progression.weekly&&!!dash.progression.records&&Array.isArray(dash.progression.xpHistory)
  &&Array.isArray(dash.progression.rewards?.definitions)&&Array.isArray(dash.progression.rewards?.unlocked)&&dash.progression.rewards.equipped?.userId===owner;
}

/** Bound waits for network reads; late results never mutate a timed-out view. */
export async function profileReadWithin<T>(task:Promise<T>,milliseconds=8000):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([task,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Profile read timed out')),milliseconds);})]);}
 finally{clearTimeout(timer);}
}
