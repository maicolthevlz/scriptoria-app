import {AdRewardService} from '../monetization/ad-reward.service';
import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { RewardVaultComponent } from './reward-vault.component';
import { RewardPersonalizationService } from './reward-personalization.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { AdPolicyService } from '../monetization/ad-policy.service';
import { EntitlementsService } from '../monetization/entitlements.service';
import { SoundService } from '../../shared/sound/sound.service';
import { InkService } from '../economy/ink.service';
import { MascotService } from '../mascots/mascot.service';
import { ProgressionAccessService } from './progression-access.service';
import { GlobalSettingsService } from '../settings/global-settings.service';
import { AmbienceService } from '../../shared/sound/ambience.service';
import { RewardDefinition } from './gamification.models';
import { tintaStoreRewards } from './progression-catalog';
import { manageableStoreRewards } from './reward-store-presentation';
import { PremiumThemeService } from '../premium-theme/premium-theme.service';

describe('catalog grants precede fresh vault reads',()=>{
 it('waits for server reconciliation before reading inventory/wallet, without a full stats scan',async()=>{
  const component=Object.create(RewardVaultComponent.prototype) as RewardVaultComponent;
  let finish!:()=>void;const grant=new Promise<void>(done=>finish=done);
  const inventory=vi.fn().mockResolvedValue(undefined),wallet=vi.fn().mockResolvedValue(undefined);
  Object.assign(component,{progressionAccess:{refresh:()=>grant},ink:{initialize:wallet},service:{reload:inventory,library:()=>({definitions:[]}),refreshWheelCredits:vi.fn()},mascots:{initialize:vi.fn()}});
  const task=(component as unknown as {load():Promise<void>}).load();
  expect(inventory).not.toHaveBeenCalled();expect(wallet).not.toHaveBeenCalled();finish();await task;
  expect(inventory).toHaveBeenCalledWith({syncStats:false});expect(wallet).toHaveBeenCalledWith(true);
 });
});

function reward(id:string,patch:Partial<RewardDefinition>={}):RewardDefinition {
  return {id,key:id,name:id,description:'',kind:'PROFILE_FRAME',icon:'star',rarity:'RARE',unlockRule:'LEVEL',unlockValue:8,
    unlockAchievementKey:null,config:{ink_price:180},origin:'LEVEL',requirement:null,isPermanent:true,availableFrom:null,
    availableUntil:null,sortOrder:1,previewAssetKey:null,...patch};
}
function setup() {
  const owned = new Set<string>();
  const definitions=[reward('frame'),reward('avatar',{kind:'ICON'}),reward('preset',{kind:'WRITER_STYLE'}),
    reward('theme',{kind:'THEME'}),reward('bg',{kind:'PROFILE_BACKGROUND',config:{ink_price:180,token:'neon'}}),
    reward('mascot',{kind:'MASCOT_ACCESSORY',unlockRule:'TINTA',origin:'EVENT'}),
    reward('sound',{kind:'FEATURE',config:{ink_price:180,sound:'rain'}}),reward('feature',{kind:'FEATURE'}),
    reward('premium',{kind:'THEME',origin:'PREMIUM'}),reward('achievement',{origin:'ACHIEVEMENT'})];
  const library=signal({definitions,unlocked:[],equipped:{userId:'a'}});
  const service={library,isUnlocked:(id:string)=>owned.has(id),halloweenQaMode:()=>false,isEquipped:()=>false,equippedReward:()=>null,
    reload:vi.fn().mockImplementation(async()=>{owned.add('frame');})};
  const ink={wallet:signal({userId:'a',balance:200}),purchasingRewardId:signal<string|null>(null),loading:signal(false),
    error:signal<string|null>(null),restoring:signal(false),purchaseReward:vi.fn().mockResolvedValue(true)};
  const progression={refresh:vi.fn().mockResolvedValue(undefined),has:vi.fn().mockReturnValue(true),hasSound:vi.fn().mockReturnValue(true)};
  const preferences=signal<{ambienceEnabled:boolean;ambienceSound:string;customTheme:unknown}>({ambienceEnabled:false,ambienceSound:'rain',customTheme:null});
  const settings={settings:preferences,update:vi.fn().mockImplementation(patch=>preferences.update(value=>({...value,...patch}))),flush:vi.fn().mockResolvedValue(undefined)};
  const premiumThemes={clear:vi.fn(()=>preferences.update(value=>({...value,customTheme:null})))};
  const motion={refreshActivePage:vi.fn(),reward:vi.fn()};
  const injector=Injector.create({providers:[
    {provide:RewardPersonalizationService,useValue:service},{provide:ScriptoriaMotionService,useValue:motion},
    {provide:AdRewardService,useValue:{completed:()=>0}}, {provide:AdPolicyService,useValue:{}},{provide:EntitlementsService,useValue:{isSupporter:()=>true}},{provide:SoundService,useValue:{play:vi.fn()}},
    {provide:PremiumThemeService,useValue:premiumThemes},
    {provide:InkService,useValue:ink},{provide:MascotService,useValue:{saving:()=>false}},
    {provide:ProgressionAccessService,useValue:progression},{provide:AmbienceService,useValue:{}},{provide:GlobalSettingsService,useValue:settings},
  ]});
  return {component:runInInjectionContext(injector,()=>new RewardVaultComponent()),service,ink,owned,definitions,progression,settings,premiumThemes};
}
describe('Tinta store integrated with the existing vault',()=>{
  it('paginates every reward without truncating the catalog or changing ownership',()=>{
    const {component,service}=setup();
    const definitions=Array.from({length:1003},(_,i)=>reward(`reward-${String(i).padStart(4,'0')}`));
    service.library.set({...service.library(),definitions});component.selectView('COLLECTION'); component.selectKind('PROFILE_FRAME');
    expect(component.visibleRewards()).toHaveLength(1003);expect(component.rewardPageCount()).toBe(42);
    const ids=new Set<string>();
    for(let page=0;page<42;page++){
      expect(component.renderedRewards().length).toBeLessThanOrEqual(24);
      component.renderedRewards().forEach(r=>ids.add(r.id));component.changeRewardPage(1);
    }
    expect(ids.size).toBe(1003);expect(component.rewardPageIndex()).toBe(41);expect(component.renderedRewards()).toHaveLength(19);
    service.library.set({...service.library(),definitions:[...definitions]});
    expect(component.rewardPageIndex()).toBe(41);
    component.selectStoreKind('PROFILE_FRAME');expect(component.rewardPageIndex()).toBe(0);
    component.changeRewardPage(5);component.selectView('STORE');component.selectView('COLLECTION');expect(component.rewardPageIndex()).toBe(0);
  });
  it('clamps a page after catalog shrink and resets changed collection filters',()=>{
    const {component,service}=setup();service.library.set({...service.library(),definitions:Array.from({length:60},(_,i)=>reward(`r${i}`))});
    component.selectView('COLLECTION');component.selectKind('PROFILE_FRAME');component.changeRewardPage(2);expect(component.rewardPageIndex()).toBe(2);
    service.library.set({...service.library(),definitions:[reward('remaining')]});expect(component.rewardPageIndex()).toBe(0);expect(component.renderedRewards()[0].id).toBe('remaining');
    component.selectView('COLLECTION');component.selectKind('PROFILE_FRAME');component.selectOrigin('LEVEL');expect(component.rewardPageIndex()).toBe(0);
    component.changeRewardPage(-100);expect(component.rewardPageIndex()).toBe(0);
  });
  it('presents all store types and exclusive cosmetics without making exclusives purchasable',()=>{
    const {component}=setup();component.selectView('STORE');
    expect(component.visibleRewards().map(r=>r.id)).toEqual(['theme','bg','frame','avatar','mascot','feature','sound','preset']);
    expect(component.visibleRewards().some(r=>r.id==='premium')).toBe(false);
    expect(component.storeTabs().map(tab=>tab.kind)).toEqual(expect.arrayContaining(['ICON','WRITER_STYLE','THEME','PROFILE_FRAME','PROFILE_BACKGROUND','MASCOT_ACCESSORY','SOUND','FEATURE']));
    expect(component.showPremiumCollection()).toBe(false);
  });
  it('uses actual purchasable avatar cards, not an equip-only PNG gallery',()=>{
    const {component}=setup();component.selectView('STORE');component.selectStoreKind('ICON');expect(component.visibleRewards().map(r=>r.id)).toEqual(['avatar']);
  });
  it('shows a portrait once and uses the verified purchased sibling instead of charging again',()=>{
    const {component,service,owned}=setup();
    const primary=reward('portrait',{kind:'ICON',config:{token:'quill',ink_price:150}});
    const legacy=reward('legacy-portrait',{kind:'ICON',config:{token:'feather',ink_price:150,avatarAliasOf:'portrait'}});
    service.library.set({...service.library(),definitions:[primary,legacy]});
    component.selectView('STORE');component.selectStoreKind('ICON');
    expect(component.visibleRewards().map(row=>row.id)).toEqual(['portrait']);
    owned.add('legacy-portrait');
    service.library.set({...service.library()});
    expect(component.visibleRewards().map(row=>row.id)).toEqual(['legacy-portrait']);
    expect(component.canPurchase(legacy)).toBe(false);
    expect(component.avatarAsset(legacy)?.id).toBe('avatar-01-escritora');
  });
  it('does not mix individual sounds with tools and can return to all categories',()=>{
    const {component}=setup();component.selectView('STORE');component.selectStoreKind('SOUND');expect(component.visibleRewards().map(r=>r.id)).toEqual(['sound']);component.selectStoreKind('FEATURE');expect(component.visibleRewards().map(r=>r.id)).toEqual(['feature']);component.selectStoreKind(null);expect(component.visibleRewards()).toHaveLength(8);
  });
  it('confirms purchase through the existing service then reloads real grants/access',async()=>{
    const {component,definitions,service,ink,progression}=setup();await component.purchaseWithInk(definitions[0],{currentTarget:null} as unknown as Event);
    expect(ink.purchaseReward).toHaveBeenCalledWith('frame',180);expect(service.reload).toHaveBeenCalledOnce();expect(progression.refresh).toHaveBeenCalledWith(true);expect(component.canPurchase(definitions[0])).toBe(false);
  });
  it('blocks insufficient balance, unknown wallet, already-owned and concurrent purchases',async()=>{
    const {component,definitions,ink,owned}=setup();ink.wallet.set({userId:'a',balance:10});await component.purchaseWithInk(definitions[0],{} as Event);expect(ink.purchaseReward).not.toHaveBeenCalled();
    ink.wallet.set({userId:'',balance:200});expect(component.canPurchase(definitions[0])).toBe(false);ink.wallet.set({userId:'a',balance:200});ink.purchasingRewardId.set('other');expect(component.canPurchase(definitions[0])).toBe(false);ink.purchasingRewardId.set(null);owned.add('frame');expect(component.canPurchase(definitions[0])).toBe(false);
  });
  it('does not announce success or reload grants after a failed purchase',async()=>{
    const {component,definitions,service,ink}=setup();ink.purchaseReward.mockResolvedValue(false);await component.purchaseWithInk(definitions[0],{} as Event);expect(service.reload).not.toHaveBeenCalled();expect(component.inkStatus()).toBe('');
  });
  it('does not buy against a wallet whose latest refresh failed',()=>{
    const {component,definitions,ink}=setup();
    ink.error.set('Saldo sin confirmar');
    expect(component.canPurchase(definitions[0])).toBe(false);
    ink.error.set(null);
    expect(component.canPurchase(definitions[0])).toBe(true);
  });
  it('never offers an offline purchase against a previously loaded wallet',()=>{
    const {component,definitions}=setup();vi.stubGlobal('navigator',{onLine:false});
    try{expect(component.canPurchase(definitions[0])).toBe(false);}finally{vi.unstubAllGlobals();}
  });
  it('equips and clears sound through existing preferences, with access required',async()=>{
    const {component,definitions,owned,settings,progression}=setup();const sound=definitions[6];
    await component.equipSound(sound);expect(settings.update).not.toHaveBeenCalled();
    owned.add(sound.id);await component.equipSound(sound);expect(component.isEquipped(sound)).toBe(true);
    expect(settings.flush).toHaveBeenCalledOnce();await component.equipSound(sound);expect(component.isEquipped(sound)).toBe(false);
    progression.has.mockReturnValue(false);await component.equipSound(sound);expect(settings.update).toHaveBeenCalledTimes(2);
  });
  it('does not report a completed purchase to a different account',async()=>{
    const {component,definitions,ink}=setup();ink.purchaseReward.mockImplementation(async()=>{ink.wallet.set({userId:'b',balance:200});return true;});
    await component.purchaseWithInk(definitions[0],{} as Event);expect(component.inkStatus()).toBe('');
  });
  it('includes non-Tinta themes and owned sounds but not unavailable definitions',()=>{
    const rows=[reward('premium',{kind:'THEME',origin:'PREMIUM'}),reward('ad',{kind:'THEME',unlockRule:'REWARDED_ADS'}),reward('sound',{kind:'FEATURE',origin:'ACHIEVEMENT',config:{sound:'rain'}}),reward('future',{kind:'THEME',availableFrom:'2030-01-01'})];
    expect(manageableStoreRewards(rows,new Set(['sound']),Date.parse('2026-10-12')).map(r=>r.id)).toEqual([]);
  });
  it('returns to the already selected theme without toggling it off when a custom palette was covering it',async()=>{
    const {component,service,definitions,settings,premiumThemes,owned}=setup();const theme=definitions[3];owned.add(theme.id);
    service.isEquipped=()=>true;settings.settings.update(value=>({...value,customTheme:{accent:'#abcdef'}}));
    expect(component.isEquipped(theme)).toBe(false);await component.equip(theme,{} as Event);
    expect(premiumThemes.clear).toHaveBeenCalledOnce();expect(settings.flush).toHaveBeenCalledOnce();expect(component.isEquipped(theme)).toBe(true);
  });
});
describe('authoritative catalog store projection',()=>{
  it('filters invalid/future/expired availability instead of presenting it as purchasable',()=>{
    expect(tintaStoreRewards([reward('ok'),reward('future',{availableFrom:'2030-01-01'}),reward('past',{availableUntil:'2020-01-01'}),reward('invalid',{availableFrom:'broken'})],new Set(),Date.parse('2026-10-11')).map(r=>r.id)).toEqual(['ok']);
  });
  it('shows an owned ambient alias once instead of offering the same visual again',()=>{
    const rows=[reward('bg',{kind:'PROFILE_BACKGROUND',config:{ink_price:180,token:'neon'}}),reward('background',{kind:'PROFILE_BACKGROUND',config:{ink_price:180,token:'neon'}})];expect(tintaStoreRewards(rows,new Set(['background'])).map(r=>r.id)).toEqual(['background']);
  });
  it('does not deduplicate distinct rewards merely because their names match',()=>{
    expect(tintaStoreRewards([reward('one',{name:'Luz'}),reward('two',{name:'Luz'})])).toHaveLength(2);
  });
});
