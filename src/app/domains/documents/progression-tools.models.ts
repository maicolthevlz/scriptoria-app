import {phoneticNames} from './phonetic-names';
/** Literal matching only: no regex evaluation or HTML interpretation. */
export function literalMatches(text:string, query:string, sensitive=false, limit=1000):number[]|null {
  if (!query || query.length>500) return [];
  // Lowercasing Unicode can expand code points; preserve editor offsets.
  const haystack=sensitive ? text : text.replace(/[A-ZÁÉÍÓÚÜÑ]/g,c=>c.toLowerCase());
  const needle=sensitive ? query : query.replace(/[A-ZÁÉÍÓÚÜÑ]/g,c=>c.toLowerCase());
  const found:number[]=[];
  for(let offset=0;;){
    const index=haystack.indexOf(needle,offset);
    if(index<0) return found;
    if(found.length>=limit) return null;
    found.push(index);offset=index+needle.length;
  }
}
export function paragraphRhythm(text:string) {
  return text.split(/\n\s*\n/).filter(p=>p.trim()).map((p,index)=>({index:index+1,words:p.trim().split(/\s+/u).length}));
}
export interface CreativeNameOptions {kind?:'CHARACTER'|'PLACE'|'ORGANIZATION'|'CREATURE'|'ALIAS';style?:'FANTASY'|'REALISTIC'|'LATIN'|'JAPANESE'|'NORDIC'|'CYBERPUNK'|'DARK'|'CUSTOM';length?:'SHORT'|'LONG';sound?:'SOFT'|'STRONG';syllables?:string;prefix?:string;}
/** The existing generator, with optional author-controlled combinations.
 * Cultural labels are sound-inspired fictional names, not a cultural database. */
export function creativeNames(seed:number,options?:CreativeNameOptions):string[] {
  if(options){
    const banks:Record<NonNullable<CreativeNameOptions['style']>,readonly string[]>={
      FANTASY:['al','eli','ma','na','ori','sa','te','va','riel','dor'],REALISTIC:['ana','el','mar','ina','leo','ra','dan','la'],LATIN:['lu','cia','mar','ta','el','ena','ro','sa'],JAPANESE:['ki','na','ru','yo','mi','ka','shi','to'],NORDIC:['ar','vid','sig','run','tor','sten','liv','en'],CYBERPUNK:['neo','vex','nova','flux','syn','tek','zero','byte'],DARK:['mor','noct','ves','umb','ra','ten','eb','ris'],CUSTOM:[]};
    const custom=(options.syllables??'').normalize('NFC').split(/[\s,;]+/u).filter(x=>/^[\p{L}\p{M}-]{1,20}$/u.test(x)).slice(0,24);
    const bank=options.style==='CUSTOM'?custom:banks[options.style??'FANTASY'];if(bank.length<2)return [];
    const n=Number.isFinite(seed)?Math.abs(Math.trunc(seed))%4096:0;
    const syllableCount=options.length==='LONG'?3:2;
    const prefix=(options.prefix??'').normalize('NFC').replace(/[^\p{L}\p{M} '-]/gu,'').slice(0,30);
    const syllables=bank.map(part=>options.sound==='STRONG'?part.replace(/^[aeiou]/u,'kr'):options.sound==='SOFT'?part.replace(/^kr/u,'li'):part).join(',');
    return phoneticNames({starts:syllables,middles:syllableCount===3?syllables:'',ends:syllables},n).slice(0,8).map((name,index)=>{
      const wrapper=options.kind==='PLACE'?['Valle de ','Puerto ','Isla de '][index%3]:options.kind==='ORGANIZATION'?['Orden de ','Liga de ','Archivo de '][index%3]:options.kind==='ALIAS'?['Voz de ','Vigía de ','Sombra de '][index%3]:'';
      return `${prefix}${wrapper}${name}`.trim();
    });
  }
  const first=['Al','Eli','Ma','Na','Ori','Sa','Te','Va'];
  const second=['ria','ren','lian','na','riel','dor','ira','ven'];
  const start=((Math.trunc(seed)%64)+64)%64;
  return Array.from({length:8},(_,i)=>first[(start+i)%8]+second[(Math.floor(start/8)+i*3)%8]);
}
