import {describe,it,expect,vi} from 'vitest';
import '@angular/compiler';
import {RewardWheelComponent} from './reward-wheel.component';
import {WHEEL_PRIZES} from './daily-wheel';
import {WHEEL_SECTORS,wheelLandingRotation} from './reward-wheel.presentation';
describe('server-authoritative wheel presentation',()=>{
 it('draws every existing prize with its actual probability',()=>{
  expect(WHEEL_SECTORS).toHaveLength(7);
  WHEEL_SECTORS.forEach((s,i)=>expect(s.end-s.start).toBeCloseTo(WHEEL_PRIZES[i]!.chance*360,8));
  expect(WHEEL_SECTORS.at(-1)!.end).toBeCloseTo(360,8);
 });
 it.each(WHEEL_SECTORS)('lands the fixed pointer inside $key after repeated spins',sector=>{
  for(const previous of [0,1872,4210.5,12000]){
   const target=wheelLandingRotation(previous,sector.key)!;
   expect(target).toBeGreaterThanOrEqual(previous+1800);
   expect(((target+sector.center)%360+360)%360).toBeCloseTo(0,6);
  }
 });
 it('never selects a substitute for an unknown server prize',()=>{
  expect(wheelLandingRotation(0,'not-a-prize')).toBeNull();
  expect(wheelLandingRotation(NaN,'XP_50')).toBeNull();
 });
 it('reveals the supplied result directly without animation when no visual element is mounted',async()=>{
  const wheel=new RewardWheelComponent();await wheel.reveal('PREMIUM_12H');
  expect(wheel.selectedKey()).toBe('PREMIUM_12H');
 });
 it('honors reduced motion without withholding a verified result',async()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  try{const animate=vi.fn(),wheel=new RewardWheelComponent();wheel.disc={nativeElement:{animate,style:{}}} as never;await wheel.reveal('FRAME_PERMANENT');expect(animate).not.toHaveBeenCalled();expect(wheel.selectedKey()).toBe('FRAME_PERMANENT');}
  finally{vi.unstubAllGlobals();}
 });
 it('waits for the animation and cancels it when leaving the page',async()=>{
  let reject!:(reason:unknown)=>void;const cancel=vi.fn(()=>reject(Error('cancelled')));
  const animation={finished:new Promise((_resolve,r)=>{reject=r;}),cancel};
  const wheel=new RewardWheelComponent();wheel.disc={nativeElement:{animate:vi.fn(()=>animation),style:{}}} as never;
  const pending=wheel.reveal('XP_120');expect(wheel.selectedKey()).toBeNull();wheel.ngOnDestroy();await pending;
  expect(cancel).toHaveBeenCalledOnce();expect(wheel.selectedKey()).toBeNull();
 });
});
