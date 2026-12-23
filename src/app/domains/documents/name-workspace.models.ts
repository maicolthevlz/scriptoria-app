import {creativeNames,type CreativeNameOptions} from './progression-tools.models';
import {foldForSearch,type ReferenceCandidate,type ReferenceKind} from '../writing-surface/writing-surface.models';

export const NAME_KINDS=[['CHARACTER','Persona'],['PLACE','Lugar'],['CITY','Ciudad'],['KINGDOM','Reino'],['ORGANIZATION','Facción'],['OBJECT','Objeto'],['CREATURE','Criatura'],['FAMILY','Familia']] as const;
export const NAME_MODES=[['REALISTIC','Realista'],['FANTASY','Fantástico'],['HISTORICAL','Histórico'],['FUTURISTIC','Futurista'],['DARK','Oscuro'],['ELEGANT','Elegante'],['STRANGE','Extraño'],['MINIMAL','Minimalista']] as const;
export const NAME_INSPIRATIONS=[['FANTASY','Fantástica'],['REALISTIC','Contemporánea'],['LATIN','Latina · ficticia'],['JAPANESE','Japonesa · ficticia'],['NORDIC','Nórdica · ficticia'],['CYBERPUNK','Ciberpunk'],['DARK','Oscura']] as const;
export type NameKind=typeof NAME_KINDS[number][0];
export interface NameProposal {id:string;name:string;kind:NameKind;seed:number;createdAt:number;favorite:boolean;entityId?:string;}
export const NAME_HISTORY_LIMIT=12,NAME_FAVORITE_LIMIT=6;
const nameKey=(text:string)=>foldForSearch(text.normalize('NFC')).replace(/[^\p{L}\p{N}]/gu,'');
export function similarProjectNames(name:string,catalogue:readonly ReferenceCandidate[]):ReferenceCandidate[]{
 const needle=nameKey(name);if(needle.length<2)return [];
 const near=(form:string)=>{const other=nameKey(form);if(other===needle)return true;
  if(Math.abs(other.length-needle.length)>1||Math.min(needle.length,other.length)<4)return false;
  let i=0,j=0,differences=0;while(i<needle.length&&j<other.length){if(needle[i]===other[j]){i++;j++;continue;}
   if(++differences>1)return false;if(needle.length>=other.length)i++;if(other.length>=needle.length)j++;
  }return differences+(needle.length-i)+(other.length-j)<=1;
 };
 return catalogue.slice(0,1200).filter(c=>[c.name,...(c.aliases??[]).slice(0,20)].some(near)).slice(0,5);
}
/** Syllabic invention only. Cultural labels are never an etymology database. */
export function generateNameProposals(fields:Record<string,string>,seed:number,now=Date.now()):NameProposal[]{
 const kind=NAME_KINDS.some(k=>k[0]===fields['kind'])?fields['kind'] as NameKind:'CHARACTER';
 const styles:Record<string,CreativeNameOptions['style']>={HISTORICAL:'LATIN',FUTURISTIC:'CYBERPUNK',ELEGANT:'FANTASY',STRANGE:'NORDIC',MINIMAL:'REALISTIC'};
 const mode=NAME_MODES.some(m=>m[0]===fields['mode'])?fields['mode']:'FANTASY',custom=fields['syllables']?.trim();
 const initial=(fields['initial']??'').normalize('NFC').replace(/[^\p{L}\p{M}]/gu,'').slice(0,8);
 const ending=(fields['ending']??'').normalize('NFC').replace(/[^\p{L}\p{M}]/gu,'').slice(0,12);
 const prefix=(fields['prefix']??'').normalize('NFC').replace(/[^\p{L}\p{M} '-]/gu,'').slice(0,20);
 const inspiration=NAME_INSPIRATIONS.some(style=>style[0]===fields['style'])?fields['style'] as CreativeNameOptions['style']:styles[mode]??mode as CreativeNameOptions['style'];
 const raw=creativeNames(seed,{kind:'CHARACTER',style:custom?'CUSTOM':inspiration,syllables:custom,
  length:mode==='MINIMAL'?'SHORT':fields['length']==='LONG'?'LONG':'SHORT',sound:mode==='DARK'?'STRONG':fields['sound']==='STRONG'?'STRONG':'SOFT'});
 const seen=new Set<string>();
 return raw.flatMap((value,index)=>{
  let word=initial?initial+value.slice(1):value;if(ending)word=word.slice(0,Math.max(1,word.length-ending.length))+ending;
  word=word.charAt(0).toLocaleUpperCase()+word.slice(1);
  const wrapper=kind==='CITY'?'Ciudad de ':kind==='KINGDOM'?'Reino de ':kind==='FAMILY'?'Casa ':kind==='ORGANIZATION'?'Orden de ':kind==='PLACE'?'Valle de ':'';
  const name=(prefix+wrapper+word).trim().slice(0,64),key=nameKey(name);if(seen.has(key))return [];seen.add(key);
  return [{id:`${Math.trunc(now).toString(36)}-${Math.abs(Math.trunc(seed)).toString(36)}-${index}`,name,kind,seed,createdAt:now,favorite:false}];
 }).slice(0,6);
}
export function nameDestination(kind:NameKind):ReferenceKind{return kind==='CITY'||kind==='KINGDOM'||kind==='PLACE'?'LOCATION':kind==='FAMILY'||kind==='ORGANIZATION'?'FACTION':kind;}
export function readNameHistory(raw:string|undefined):{items:NameProposal[];valid:boolean}{
 if(!raw)return {items:[],valid:true};
 try{const values:unknown=JSON.parse(raw);if(!Array.isArray(values)||values.length>NAME_HISTORY_LIMIT)return {items:[],valid:false};
  const items:NameProposal[]=[];const ids=new Set<string>();
  for(const item of values){if(!item||typeof item!=='object')return {items:[],valid:false};const r=item as Record<string,unknown>;
   if(typeof r['i']!=='string'||r['i'].length>40||ids.has(r['i'])||typeof r['n']!=='string'||!r['n'].trim()||r['n'].length>64||!NAME_KINDS.some(k=>k[0]===r['k'])||!Number.isSafeInteger(r['t'])||!Number.isSafeInteger(r['s']))return {items:[],valid:false};
   if(r['e']!==undefined&&(typeof r['e']!=='string'||!/^[a-f0-9-]{36}$/iu.test(r['e'])))return {items:[],valid:false};
   ids.add(r['i']);items.push({id:r['i'],name:r['n'],kind:r['k'] as NameKind,seed:r['s'] as number,createdAt:r['t'] as number,favorite:r['f']===true,...(r['e']?{entityId:r['e'] as string}:{})});
  }return {items,valid:true};
 }catch{return {items:[],valid:false};}
}
export function encodeNameHistory(items:readonly NameProposal[]):string|null{
 const json=JSON.stringify(items.map(p=>({i:p.id,n:p.name,k:p.kind,s:p.seed,t:p.createdAt,...(p.favorite?{f:true}:{}),...(p.entityId?{e:p.entityId}:{})})));
 return items.length<=NAME_HISTORY_LIMIT&&json.length<=1900?json:null;
}
/** Retain pinned author choices; only old unpinned generation history expires. */
export function appendNameHistory(previous:readonly NameProposal[],added:readonly NameProposal[]):NameProposal[]|null{
 const pins=previous.filter(p=>p.favorite),recent=[...added,...previous.filter(p=>!p.favorite)].filter((p,i,all)=>all.findIndex(x=>x.id===p.id)===i&&!pins.some(pin=>pin.id===p.id));
 let items=[...pins,...recent].slice(0,NAME_HISTORY_LIMIT);
 while(!encodeNameHistory(items)&&items.some(p=>!p.favorite)){let last=items.length-1;while(items[last]?.favorite)last--;items=items.filter((_,i)=>i!==last);}
 return encodeNameHistory(items)?items:null;
}
/** A lost ACK/reload retries the SAME entity identity, not a duplicate insert. */
export async function nameEntityId(projectId:string,proposalId:string):Promise<string>{
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`scriptoria:name:v1:${projectId}:${proposalId}`))).slice(0,16);
 hash[6]=(hash[6]&15)|80;hash[8]=(hash[8]&63)|128;const s=[...hash].map(x=>x.toString(16).padStart(2,'0')).join('');
 return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`;
}
