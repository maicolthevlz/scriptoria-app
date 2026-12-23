import {uiText} from '../../shared/i18n/ui-locale';
import {knownOffline} from '../../data/supabase/offline-save-policy';
import {OfflineProfileCache,profileReadWithin} from './offline-profile-cache';
import type {GamificationService} from './gamification.service';
import type {GamificationRepository} from '../../data/repositories/gamification.repository';
import type {SessionService} from '../../core/services';
import type {ClientReadCacheService} from '../../core/client-read-cache.service';
export {OfflineProfileCache};
type Section='dashboard'|'titles'|'identity';
interface Context {
 view:Pick<GamificationService,'loading'|'error'|'dashboard'|'userGamification'|'userStats'|'profileIdentity'|'profileSavedAt'|'profileStale'|'titles'|'userTitles'>;
 session:Pick<SessionService,'user'>;repository:GamificationRepository;cache:ClientReadCacheService;snapshots:OfflineProfileCache;
}
/** Deferred read coordinator: local display first, bounded remote updates,
 * independent account guards. Never handles authorization or mutations. */
export async function readProfile(section:Section,c:Context,options:{readonly force?:boolean}={}):Promise<void>{
 const owner=c.session.user()?.id;if(!owner)return;
 const current=()=>c.session.user()?.id===owner,v=c.view;
 if(section==='dashboard'){
  const saved=await c.snapshots.read(owner,'dashboard');if(!current())return;
  if(saved&&!v.dashboard()){
   v.dashboard.set(saved.value);v.userGamification.set(saved.value.userGamification);v.userStats.set(saved.value.userStats);v.profileSavedAt.set(saved.savedAt);v.profileStale.set(true);
  }
  if(knownOffline()){v.profileStale.set(true);v.loading.set(false);v.error.set(null);return;}
  const update=async()=>{
   v.loading.set(true);v.error.set(null);
   try{
    const dash=await profileReadWithin(c.cache.getOrLoad(`gamification:${owner}:dashboard`,()=>c.repository.getDashboard(owner),{scope:'gamification',ttlMs:20000,force:options.force}));
    if(!current())return;
    v.dashboard.set(dash);v.userGamification.set(dash.userGamification);v.userStats.set(dash.userStats);v.profileStale.set(false);v.profileSavedAt.set(new Date().toISOString());await c.snapshots.write(owner,'dashboard',dash);
   }catch{if(current()){v.profileStale.set(true);if(!v.dashboard())v.error.set(uiText("No pudimos actualizar el progreso. Puedes consultar tu identidad y tus proyectos locales."));}}
   finally{if(current())v.loading.set(false);}
  };
  if(v.dashboard()&&!options.force){void update();return;}await update();return;
 }
 if(section==='identity'){
  const saved=await c.snapshots.read(owner,'identity');if(!current())return;if(saved)v.profileIdentity.set(saved.value);if(knownOffline())return;
  try{
   const identity=await profileReadWithin(c.cache.getOrLoad(`gamification:${owner}:profile`,()=>c.repository.getProfileIdentity(owner),{scope:'gamification',ttlMs:120000,force:options.force}));
   if(current()){v.profileIdentity.set(identity);if(identity)await c.snapshots.write(owner,'identity',identity);}
  }catch{/* Preserve this account's last visible identity. */}return;
 }
 const saved=await c.snapshots.read(owner,'titles');if(!current())return;if(saved){v.titles.set(saved.value.definitions);v.userTitles.set(saved.value.owned);}if(knownOffline())return;
 try{
  const [definitions,owned]=await profileReadWithin(Promise.all([
   c.cache.getOrLoad('gamification:title-definitions',()=>c.repository.getTitleDefinitions(),{scope:'gamification',ttlMs:600000,force:options.force}),
   c.cache.getOrLoad(`gamification:${owner}:titles`,()=>c.repository.getUserTitles(owner),{scope:'gamification',ttlMs:30000,force:options.force}),
  ]));
  if(current()){v.titles.set(definitions);v.userTitles.set(owned);await c.snapshots.write(owner,'titles',{definitions,owned});}
 }catch{/* Title failure cannot block the identity or discard cached titles. */}
}
