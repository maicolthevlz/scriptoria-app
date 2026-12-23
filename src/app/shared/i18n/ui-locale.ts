import {signal} from '@angular/core';
import {canonicalSystemCopy} from './legacy-copy';

export type UiParameters=Readonly<Record<string,unknown>>;
export type UiCatalog=Readonly<Record<string,string>>;
export const uiLocale=signal('es-CO');
export const uiRegion=signal('es-CO');
export const uiTimeZone=signal('America/Bogota');
const revision=signal(0);
let english:UiCatalog={};
let reverse:Readonly<Record<string,string>>={};
let sourcePatterns:readonly {pattern:RegExp;target:string;names:readonly string[]}[]=[];
let reversePatterns:typeof sourcePatterns=[];
let loading:Promise<void>|undefined;
const normalize=(value:string)=>value.replace(/\s+/gu,' ').trim();

/** Only app-owned copy is passed here. Never apply this to manuscript/name fields. */
export function uiText(source:string|null|undefined,parameters:UiParameters={}):string {
  if(source==null)return '';
  source=canonicalSystemCopy(source);
  revision();
  const locale=uiLocale(),key=normalize(source);
  const isEnglish=locale.startsWith('en');
  let value=isEnglish?(english[key]??source):(Object.hasOwn(english,key)?source:(reverse[key]??source));
  if(value===source&&!Object.keys(parameters).length&&(isEnglish||!Object.hasOwn(english,key))){for(const item of isEnglish?sourcePatterns:reversePatterns){const match=item.pattern.exec(key);if(match){const values=Object.fromEntries(item.names.map((name,index)=>[name,match[index+1]]));value=item.target.replace(/\{(p\d+)\}/gu,(token,name:string)=>values[name]??token);break;}}}
  return value.replace(/\{(p\d+|[a-zA-Z]\w*)\}/gu,(token,name:string)=>Object.hasOwn(parameters,name)?String(parameters[name]??''):token);
}

/** Bundled, offline-capable language pack; no translation or manuscript network service. */
export function loadUiCatalog():Promise<void>{
  return loading??=import('./catalog.en').then(pack=>{
    english=pack.ENGLISH;reverse=Object.fromEntries(Object.entries(english).map(([source,target])=>[target,source]));
    const patterns=(entries:readonly (readonly [string,string])[])=>entries.filter(([source])=>/\{p\d+\}/u.test(source)&&/[\p{L}]{3}/u.test(source.replace(/\{p\d+\}/gu,''))).sort(([a],[b])=>b.replace(/\{p\d+\}/gu,'').length-a.replace(/\{p\d+\}/gu,'').length).map(([source,target])=>{
      const names=[...source.matchAll(/\{(p\d+)\}/gu)].map(m=>m[1]);
      const fragments=source.split(/\{p\d+\}/gu).map(s=>s.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&'));
      return {pattern:new RegExp('^'+fragments.join('(.+?)')+'$','u'),target,names};
    });
    sourcePatterns=patterns(Object.entries(english));reversePatterns=patterns(Object.entries(reverse));
    revision.update(n=>n+1);
  }).catch(()=>{loading=undefined;});
}
export function configureUiLocale(locale:string,region:string,timezone:string):void {
  uiLocale.set(locale);uiRegion.set(region);uiTimeZone.set(timezone);
  if(locale.startsWith('en'))void loadUiCatalog();
}
export function formatUiNumber(value:number,options:Intl.NumberFormatOptions={}):string{
  return new Intl.NumberFormat(uiRegion(),options).format(value);
}
export function formatUiDate(value:Date|string|number,options:Intl.DateTimeFormatOptions={}):string{
  const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
  return new Intl.DateTimeFormat(uiRegion(),{timeZone:uiTimeZone(),...options}).format(date);
}
export function formatUiCurrency(value:number,currency:string):string{
  return formatUiNumber(value,{style:'currency',currency});
}
function liveFormatter<T extends object>(factory:()=>T):T{
  let signature='',current:T;
  return new Proxy({} as T,{get(_target,property){const next=uiRegion()+'|'+uiTimeZone();if(next!==signature){current=factory();signature=next;}const value=Reflect.get(current,property,current);return typeof value==='function'?value.bind(current):value;}});
}
export function localizedNumberFormat(options:Intl.NumberFormatOptions={}):Intl.NumberFormat{return liveFormatter(()=>new Intl.NumberFormat(uiRegion(),options));}
export function localizedDateFormat(options:Intl.DateTimeFormatOptions={}):Intl.DateTimeFormat{return liveFormatter(()=>new Intl.DateTimeFormat(uiRegion(),{timeZone:uiTimeZone(),...options}));}

/** Kept separate from project writingLocale and from author-created content. */
export function deviceDisplayPreferences(languages:readonly string[]=typeof navigator==='undefined'?[]:navigator.languages):{interfaceLocale:'es-CO'|'en-US';regionLocale:string;timezone:string}{
  let selected:string|undefined;
  for(const value of languages){try{const canonical=Intl.getCanonicalLocales(value)[0];if(canonical&&/^(es|en)(-|$)/u.test(canonical)){selected=canonical;break;}}catch{/* Ignore invalid OS tags. */}}
  const interfaceLocale=selected?.startsWith('en')?'en-US':'es-CO';
  let timezone='America/Bogota';try{timezone=Intl.DateTimeFormat().resolvedOptions().timeZone||timezone;}catch{/* Safe local fallback. */}
  return {interfaceLocale,regionLocale:selected??interfaceLocale,timezone};
}
