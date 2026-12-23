import {DOCUMENT} from '@angular/common';
import {Injectable,OnDestroy,inject} from '@angular/core';
import {Rgb,contrastRatio,readableColor,rgbHex,stabilizeSurfaces} from './contrast';

/** Adjust rendered semantic ink, never the stored theme or paid inventory. */
@Injectable({providedIn:'root'})
export class ThemeAccessibilityService implements OnDestroy {
  private readonly document=inject(DOCUMENT);
  private observer?:MutationObserver;
  private frame?:number;
  private signature='';
  private readonly overrides=new Map<string,{original:string;applied:string}>();
  initialize():void {
    if(this.observer||!this.document.defaultView)return;
    this.observer=new MutationObserver(()=>{
      // Keyboard/scroll services also write root.style on Android. They must
      // not trigger color sampling and layout work on every input frame.
      if(this.fingerprint()===this.signature)return;
      if(this.frame!==undefined)return;
      this.frame=requestAnimationFrame(()=>{this.frame=undefined;this.apply();});
    });
    this.apply();
  }
  ngOnDestroy():void{this.observer?.disconnect();if(this.frame!==undefined)cancelAnimationFrame(this.frame);this.restore();}
  private fingerprint():string {
    const root=this.document.documentElement;
    return ['data-theme','data-reward-theme','data-custom-theme','data-premium-theme'].map(name=>root.getAttribute(name)??'').join('|')+'|'+
      ['--scr-bg','--scr-panel-bg','--scr-panel-inset','--scr-surface-floating','--scr-panel-hover','--scr-sidebar-bg','--scr-topbar-bg','--scr-nav-bg','--scr-surface-soft','--scr-bg-elevated','--scr-surface','--scr-accent','--scr-accent-hover','--scr-text-primary','--scr-text-secondary','--scr-text-muted','--scr-text-on-accent','--scr-danger','--scr-warning','--scr-success','--scr-info'].map(name=>root.style.getPropertyValue(name)).join('|');
  }
  private restore():void{
    const root=this.document.documentElement;
    for(const [name,value]of this.overrides){if(root.style.getPropertyValue(name)!==value.applied)continue;if(value.original)root.style.setProperty(name,value.original);else root.style.removeProperty(name);}
    this.overrides.clear();
  }
  private apply():void {
    const root=this.document.documentElement;
    this.observer?.disconnect();this.restore();
    const probe=this.document.createElement('span');probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none';root.appendChild(probe);
    const ctx=this.document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    if(ctx){
      const read=(name:string):Rgb=>{
        probe.style.color=`var(${name}, #191d1c)`;
        ctx.clearRect(0,0,1,1);ctx.fillStyle=getComputedStyle(probe).color;ctx.fillRect(0,0,1,1);
        const pixel=ctx.getImageData(0,0,1,1).data;
        return [pixel[0],pixel[1],pixel[2]];
      };
      // A Premium background may be a gradient, which is not a text color.
      // Measure its opaque panels; do not accidentally sample inherited ink
      // as a background or claim a ratio for arbitrary image pixels.
      const rootStyle=getComputedStyle(root);
      const surfaceNames=['--scr-bg','--scr-panel-bg','--scr-panel-inset','--scr-surface-floating','--scr-panel-hover','--scr-sidebar-bg','--scr-topbar-bg','--scr-nav-bg','--scr-surface-soft','--scr-bg-elevated']
        .filter(name=>CSS.supports('color',rootStyle.getPropertyValue(name).trim()));
      let backgrounds=surfaceNames.map(read);
      const set=(name:string,value:Rgb):void=>{
        const applied=rgbHex(value),original=root.style.getPropertyValue(name);
        this.overrides.set(name,{original,applied});root.style.setProperty(name,applied);
      };
      const stabilized=stabilizeSurfaces(read('--scr-text-primary'),backgrounds);
      stabilized.surfaces.forEach((color,index)=>{
        if(rgbHex(color)===rgbHex(backgrounds[index]))return;
        set(surfaceNames[index],color);
        if(surfaceNames[index]==='--scr-panel-bg')set('--scr-surface',color);
      });
      backgrounds=[...stabilized.surfaces];
      for(const name of ['--scr-text-primary','--scr-text-secondary','--scr-text-muted','--scr-accent-contrast','--scr-accent-quiet','--scr-danger','--scr-warning','--scr-success','--scr-info']){
        const current=read(name),candidate=readableColor(current,backgrounds,4.6);
        const safe=backgrounds.every(bg=>contrastRatio(candidate,bg)>=4.5)?candidate:stabilized.ink;
        if(rgbHex(safe)!==rgbHex(current))set(name,safe);
      }
      const onAccent=readableColor(read('--scr-text-on-accent'),[read('--scr-accent')],4.5);
      set('--scr-text-on-accent',onAccent);
      // One ink may not pass on both normal and hover fills (Carmine was an
      // actual failing case). Adjust only the rendered hover fill if needed.
      const hover=read('--scr-accent-hover'),safeHover=readableColor(hover,[onAccent],4.6);
      if(rgbHex(hover)!==rgbHex(safeHover))set('--scr-accent-hover',safeHover);
      const ring=readableColor(read('--scr-accent'),backgrounds,3.1);
      set('--scr-focus-ring',backgrounds.every(bg=>contrastRatio(ring,bg)>=3)?ring:stabilized.ink);
      const boundary=readableColor(backgrounds[1]??stabilized.ink,backgrounds,3.1);
      set('--scr-control-border',backgrounds.every(bg=>contrastRatio(boundary,bg)>=3)?boundary:stabilized.ink);
    }
    probe.remove();
    this.signature=this.fingerprint();
    this.observer?.observe(root,{attributes:true,attributeFilter:['data-theme','data-reward-theme','data-custom-theme','data-premium-theme','style']});
  }
}
