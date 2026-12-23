import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,it,expect,vi} from 'vitest';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class{}}));
import {RewardVaultComponent} from './reward-vault.component';
function setup(){
 const component=Object.create(RewardVaultComponent.prototype) as RewardVaultComponent;
 const spin=vi.fn(),reveal=vi.fn().mockResolvedValue(undefined),settle=vi.fn();
 Object.assign(component,{wheelRunning:signal(false),watching:signal(false),wheelStatus:signal(''),service:{wheelBusy:()=>false,wheelCredits:()=>1,wheelError:signal(null),spinRewardedWheel:spin},wheel:{reveal},sound:{beginWheel:()=>({settle})},motion:{refreshActivePage:vi.fn()}});
 return {component,spin,reveal,settle};
}
describe('actual vault spin flow',()=>{
 it('prevents a second spin throughout the server request and the visual animation',async()=>{
  const s=setup();let finish!:(value:unknown)=>void,visual!:()=>void;
  s.spin.mockReturnValue(new Promise(resolve=>{finish=resolve;}));s.reveal.mockReturnValue(new Promise<void>(resolve=>{visual=resolve;}));
  const first=s.component.runRewardedWheel();await s.component.runRewardedWheel();expect(s.spin).toHaveBeenCalledOnce();
  finish({prizeKey:'THEME_12H',label:'Tema por 12 h'});await Promise.resolve();
  expect(s.reveal).toHaveBeenCalledWith('THEME_12H');expect(s.component.wheelBusy()).toBe(true);
  await s.component.runRewardedWheel();expect(s.spin).toHaveBeenCalledOnce();
  visual();await first;expect(s.component.wheelBusy()).toBe(false);expect(s.settle).toHaveBeenCalledExactlyOnceWith(true);
 });
 it('never animates a fabricated winner when the server fails',async()=>{
  const s=setup();s.spin.mockResolvedValue(null);await s.component.runRewardedWheel();
  expect(s.reveal).not.toHaveBeenCalled();expect(s.component.wheelBusy()).toBe(false);expect(s.settle).toHaveBeenCalledWith(false);
 });
});
