import {ChangeDetectionStrategy,Component,ElementRef,OnDestroy,ViewChild,signal,computed} from '@angular/core';
import {uiText} from '../../shared/i18n/ui-locale';
import {OfficialItemAssetComponent} from '../../shared/components/official-item-asset.component';
import {WHEEL_PRIZES,chanceLabel} from './daily-wheel';
import {WHEEL_GRADIENT,wheelLandingRotation} from './reward-wheel.presentation';

/** Presentation of a server result, never a local draw or a reward authority. */
@Component({selector:'app-reward-wheel',standalone:true,imports:[OfficialItemAssetComponent],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`
 <div class="wheel-scene" [attr.aria-label]="tr('Ruleta verificable')" role="img">
  <span class="pointer" aria-hidden="true"></span>
  <div class="rim" aria-hidden="true"><div #disc class="disc" [style.background]="gradient" [style.transform]="'rotate('+rotation()+'deg)'"></div>
   <div class="hub"><app-official-item-asset asset="roulette-token" [size]="48" /></div>
  </div>
 </div>
 @if(selectedPrize();as prize){<p class="winner-caption" role="status"><span aria-hidden="true">✦</span> {{prize.label}}</p>}
 <ul class="prize-list" [attr.aria-label]="tr('Ver probabilidades')">
  @for(prize of prizes;track prize.key;let i=$index){
   <li [class.winner]="selectedKey()===prize.key" [attr.data-prize]="prize.key">
    <span class="swatch" [style.background]="'var(--wheel-'+i+')'" aria-hidden="true"></span>
    <span>{{prize.label}}</span><strong>{{chance(prize)}}</strong>
   </li>
  }
 </ul>`,
 styles:[`
 :host{--wheel-0:#ac713e;--wheel-1:#6350a1;--wheel-2:#287f78;--wheel-3:#416a9e;--wheel-4:#9a496c;--wheel-5:#c2a357;--wheel-6:#e2c998;display:grid;gap:18px;min-width:0;width:100%;max-width:380px;margin-inline:auto}
 .wheel-scene{position:relative;max-width:284px;width:100%;margin:8px auto 0;aspect-ratio:1}
 .rim{position:absolute;inset:6px;border-radius:50%;border:6px solid color-mix(in srgb,var(--scr-gold) 66%,#3b2b20);background:#181816;box-shadow:0 0 0 2px color-mix(in srgb,var(--scr-gold) 30%,transparent),0 14px 32px #0004;overflow:hidden}
 .disc{position:absolute;inset:5px;border-radius:50%;will-change:auto;box-shadow:inset 0 0 30px #0004}
 .disc::after{content:'';position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,transparent 48%,#0003 100%);border:1px solid #fff3}
 .pointer{position:absolute;z-index:3;top:0;left:50%;transform:translateX(-50%);width:0;height:0;border-left:12px solid transparent;border-right:12px solid transparent;border-top:25px solid var(--scr-gold);filter:drop-shadow(0 3px 2px #0008)}
 .hub{position:absolute;inset:34%;display:grid;place-items:center;border-radius:50%;border:3px solid var(--scr-gold);background:var(--scr-surface,#202322);box-shadow:0 3px 12px #0007}
 .prize-list{display:grid;gap:6px;padding:0;margin:0;list-style:none}
 .winner-caption{margin:0;text-align:center;font-size:1rem;line-height:1.5;color:var(--scr-gold);font-weight:700}
 li{display:grid;grid-template-columns:12px minmax(0,1fr) auto;gap:9px;align-items:center;padding:7px 9px;border:1px solid transparent;border-radius:8px;color:var(--scr-text-primary);font-size:.8rem;line-height:1.4;overflow-wrap:anywhere}
 .swatch{width:10px;height:10px;border-radius:50%;border:1px solid #fff5}
 li strong{font-size:.74rem;font-variant-numeric:tabular-nums;color:var(--scr-text-secondary)}
 li.winner{border-color:var(--scr-gold);background:color-mix(in srgb,var(--scr-gold) 12%,transparent)}
 @media(min-width:700px){.prize-list{grid-template-columns:minmax(0,1fr)} }
 @media(prefers-reduced-motion:reduce){.disc{will-change:auto}}
 `]})
export class RewardWheelComponent implements OnDestroy{
 @ViewChild('disc') disc?:ElementRef<HTMLElement>;
 readonly tr=uiText;readonly prizes=WHEEL_PRIZES;readonly chance=chanceLabel;readonly gradient=WHEEL_GRADIENT;
 readonly rotation=signal(0);readonly selectedKey=signal<string|null>(null);
 readonly selectedPrize=computed(()=>WHEEL_PRIZES.find(prize=>prize.key===this.selectedKey())??null);
 private animation:Animation|null=null;private destroyed=false;
 async reveal(key:string):Promise<void>{
  const target=wheelLandingRotation(this.rotation(),key);if(target===null||this.destroyed)return;
  this.selectedKey.set(null);
  const element=this.disc?.nativeElement;
  const reduced=typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  element?.closest?.('.wheel-scene')?.scrollIntoView({block:'center',behavior:reduced?'auto':'smooth'});
  if(element?.animate&&!reduced){
   const animation=element.animate([{transform:`rotate(${this.rotation()}deg)`},{transform:`rotate(${target}deg)`}],{duration:4200,easing:'cubic-bezier(.12,.72,.1,1)',fill:'forwards'});
   this.animation=animation;
   try{await animation.finished;}catch{/* Navigation cancels visual work, never the server transaction. */}
   if(this.destroyed)return;
   element.style.transform=`rotate(${target}deg)`;animation.cancel();this.animation=null;
  }
  if(!this.destroyed){this.rotation.set(target);this.selectedKey.set(key);}
 }
 ngOnDestroy():void{this.destroyed=true;this.animation?.cancel();this.animation=null;}
}
