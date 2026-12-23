import '@angular/compiler';
import {describe,it,expect} from 'vitest';
import {contrastRatio,readableColor,stabilizeSurfaces,type Rgb} from './contrast';
import {keyboardInset} from '../layout/keyboard-inset.service';
import {ThemeAccessibilityService} from './theme-accessibility.service';

describe('WCAG color calculations',()=>{
  it('uses relative sRGB luminance, including the gamma threshold',()=>{
    expect(contrastRatio([0,0,0],[255,255,255])).toBe(21);
    expect(contrastRatio([255,255,255],[255,255,255])).toBe(1);
    expect(contrastRatio([119,119,119],[255,255,255])).toBeCloseTo(4.478,2);
  });
  it.each([[24,20,29],[246,240,220],[3,18,28],[90,80,70]] as Rgb[])('corrects text for an actual surface %s',(...background)=>{
    const bg=background as unknown as Rgb;
    const ink=readableColor(bg,[bg],4.6);
    expect(contrastRatio(ink,bg)).toBeGreaterThanOrEqual(4.6);
  });
  it('preserves ink that already meets AA across multiple panels',()=>{
    const source:Rgb=[200,200,200];
    expect(readableColor(source,[[10,10,10],[32,32,32]])).toBe(source);
  });
  it('keeps a coherent authored palette intact',()=>{
    const surfaces:Rgb[]=[[10,10,10],[30,30,30]],ink:Rgb=[240,230,220];
    expect(stabilizeSurfaces(ink,surfaces).surfaces).toBe(surfaces);
  });
  it('repairs incompatible custom surfaces without changing the original canvas',()=>{
    const surfaces:Rgb[]=[[0,0,0],[255,255,255],[120,120,120]];
    const safe=stabilizeSurfaces([240,230,220],surfaces);
    expect(safe.surfaces[0]).toEqual(surfaces[0]);
    expect(safe.surfaces.every(bg=>contrastRatio(safe.ink,bg)>=4.5)).toBe(true);
    expect(surfaces[1]).toEqual([255,255,255]);
  });
  it('does not claim a single ink can pass against opposite image extremes',()=>{
    const ink=readableColor([100,100,100],[[0,0,0],[255,255,255]],7);
    expect(Math.min(contrastRatio(ink,[0,0,0]),contrastRatio(ink,[255,255,255]))).toBeLessThan(7);
  });
});
describe('Android keyboard versus magnification',()=>{
  it('keeps the writing area above a keyboard without treating pinch zoom as a keyboard',()=>{
    expect(keyboardInset(914,578,0,1)).toBe(336);
    expect(keyboardInset(914,457,0,2)).toBe(0);
    expect(keyboardInset(914,900,0,1)).toBe(0);
    expect(keyboardInset(914,850,64,1)).toBe(0);
  });
});
describe('theme audit stays outside keyboard frames',()=>{
  function signatureFixture(){
    const attributes=new Map([['data-theme','dark']]),properties=new Map<string,string>();
    const service=Object.assign(Object.create(ThemeAccessibilityService.prototype),{document:{documentElement:{getAttribute:(name:string)=>attributes.get(name)??null,style:{getPropertyValue:(name:string)=>properties.get(name)??''}}}}) as {fingerprint():string};
    return {attributes,properties,service};
  }
  it('does not invalidate colors when the keyboard inset or font size changes',()=>{
    const {properties,service}=signatureFixture(),before=service.fingerprint();
    properties.set('--scr-keyboard-inset','336px');properties.set('font-size','200%');
    expect(service.fingerprint()).toBe(before);
  });
  it('does invalidate after a new theme or an external accent',()=>{
    const {attributes,properties,service}=signatureFixture(),before=service.fingerprint();
    attributes.set('data-theme','light');expect(service.fingerprint()).not.toBe(before);
    const afterTheme=service.fingerprint();properties.set('--scr-accent','#f00000');expect(service.fingerprint()).not.toBe(afterTheme);
  });
});
