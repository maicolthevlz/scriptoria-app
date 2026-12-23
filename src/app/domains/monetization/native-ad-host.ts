import type {NativeAdFrame} from './ads.port';

export function nativeAdFrame(rect:Pick<DOMRect,'left'|'top'|'width'|'height'>,width:number,height:number,safe:boolean):NativeAdFrame {
  return {x:rect.left,y:rect.top,width:rect.width,height:rect.height,viewportWidth:width,viewportHeight:height,
    visible:safe&&[rect.left,rect.top,rect.width,rect.height,width,height].every(Number.isFinite)
      &&rect.width>=200&&rect.height>=120&&rect.left>=0&&rect.top>=80&&rect.left+rect.width<=width&&rect.top+rect.height<=height-88};
}

/** Geometry only. Ads still go exclusively through the existing policy/port.
 * Native is hidden during scrolling/touch, modal use, keyboard, pinch zoom,
 * cached Ionic pages and backgrounding. A native watchdog expires old frames.
 */
export class NativeAdHost {
  private stopped=false;
  private movingUntil=0;
  private frame=0;
  private last='';
  private sentAt=0;
  private readonly moving=()=>{this.movingUntil=performance.now()+160;this.last='';this.sendHidden();};
  private readonly visibility=()=>{if(document.visibilityState==='hidden')this.sendHidden();};
  constructor(private readonly element:HTMLElement,private readonly position:(frame:NativeAdFrame)=>Promise<void>){
    document.addEventListener('scroll',this.moving,true);
    document.addEventListener('touchstart',this.moving,{passive:true,capture:true});
    document.addEventListener('visibilitychange',this.visibility);
    this.tick();
  }
  private sendHidden():void{void this.position(nativeAdFrame(this.element.getBoundingClientRect(),innerWidth,innerHeight,false)).catch(()=>{});}
  private tick=()=>{
    if(this.stopped)return;
    const now=performance.now(),viewport=window.visualViewport;
    const clear=!this.element.closest('.ion-page-hidden')&&document.visibilityState!=='hidden'&&now>=this.movingUntil
      &&!document.querySelector('[aria-modal="true"],dialog[open],ion-alert,input:focus,textarea:focus,[contenteditable="true"]:focus')
      &&(!viewport||Math.abs(viewport.scale-1)<0.02);
    const next=nativeAdFrame(this.element.getBoundingClientRect(),innerWidth,viewport?.height??innerHeight,clear);
    const serialized=JSON.stringify(next);
    if(serialized!==this.last||now-this.sentAt>=180){
      this.last=serialized;this.sentAt=now;void this.position(next).catch(()=>{});
    }
    this.frame=requestAnimationFrame(this.tick);
  };
  dispose():void{
    this.stopped=true;cancelAnimationFrame(this.frame);this.sendHidden();
    document.removeEventListener('scroll',this.moving,true);
    document.removeEventListener('touchstart',this.moving,true);
    document.removeEventListener('visibilitychange',this.visibility);
  }
}
