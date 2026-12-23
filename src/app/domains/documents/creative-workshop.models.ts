import {localizedNumberFormat} from '../../shared/i18n/ui-locale';
import type {CreativeWorkshopFeature} from '../gamification/creative-workshop-features';
import {CREATIVE_WORKSHOP_CATALOG} from './creative-workshop.catalog';
import type {WorkshopDraft} from './creative-workshop-state';
import {countWords} from './document.models';
import {phoneticNames} from './phonetic-names';
export {phoneticNames} from './phonetic-names';
export interface WorkshopResult {lines:string[];partial:boolean;notice:string;}
export function workshopResultText(result:WorkshopResult):string {return (result.partial?'Muestra parcial: límites de texto/análisis alcanzados; no representa todo el documento.\n':'')+result.notice+'\n'+result.lines.join('\n');}
export const WORKSHOP_TEXT_LIMIT=100_000;
export function workshopDefaults(key:CreativeWorkshopFeature):WorkshopDraft {return Object.fromEntries(CREATIVE_WORKSHOP_CATALOG[key].fields.map(field=>[field.key,field.initial]));}
const fmt=(value:number)=>localizedNumberFormat({maximumFractionDigits:2}).format(value);
const list=(value:string)=>[...new Set(value.split(/[,;\n]/u).map(v=>v.trim().slice(0,40)).filter(Boolean))].slice(0,16);
function numeric(draft:WorkshopDraft,key:string,min:number,max:number,integer=false):number {
 const raw=draft[key]?.trim();if(!raw)return NaN;
 const value=Number(raw);return Number.isFinite(value)&&value>=min&&value<=max&&(!integer||Number.isInteger(value))?value:NaN;
}
export function fantasyDate(elapsed:number,months:number,days:number,epoch:number){
 if(![elapsed,months,days,epoch].every(Number.isSafeInteger)||elapsed<0||elapsed>1e9||months<1||months>100||days<1||days>366||epoch<0||epoch>1e6)return null;
 const yearDays=months*days;return {year:epoch+Math.floor(elapsed/yearDays),month:Math.floor(elapsed%yearDays/days)+1,day:elapsed%days+1,yearDays};
}
export function fictionalExchange(amount:number,rate:number){if(!Number.isSafeInteger(amount)||amount<0||amount>1e9||!Number.isSafeInteger(rate)||rate<1||rate>1e6)return null;return {major:Math.floor(amount/rate),minor:amount%rate};}
export function travelEstimate(distance:number,speed:number,hours:number){
 if(![distance,speed,hours].every(Number.isFinite)||distance<0||distance>1e9||speed<=0||speed>1e6||hours<1||hours>24)return null;
 const active=distance/speed,days=Math.ceil(active/hours);return {active,days,elapsed:days>0?(days-1)*24+active-(days-1)*hours:0};
}
export function sessionBudget(words:number,pace:number,block:number,pause:number){
 if(![words,pace,block,pause].every(Number.isFinite)||words<0||words>1e6||pace<=0||pace>1000||block<1||block>180||pause<0||pause>120)return null;
 const active=words/pace,blocks=Math.ceil(active/block);return {active,blocks,breaks:Math.max(0,blocks-1),total:active+Math.max(0,blocks-1)*pause};
}
export function lexicalIndex(text:string,omitted:string,minimum:number){
 const counts=new Map<string,number>(),omit=new Set(omitted.normalize('NFC').toLocaleLowerCase('es').split(/[\s,;]+/u).filter(Boolean).slice(0,64));
 let capped=false;
 for(const match of text.slice(0,WORKSHOP_TEXT_LIMIT).matchAll(/[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu)){
  const word=match[0].normalize('NFC').toLocaleLowerCase('es');if(word.length>80){capped=true;continue;}if([...word].length<minimum||omit.has(word))continue;
  if(!counts.has(word)&&counts.size>=5000){capped=true;continue;}counts.set(word,(counts.get(word)??0)+1);
 }
 return {rows:[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'es')).slice(0,30),unique:counts.size,partial:text.length>WORKSHOP_TEXT_LIMIT||capped};
}
export function sentenceLengths(text:string){
 const sample=text.slice(0,WORKSHOP_TEXT_LIMIT),lengths:number[]=[];
 const Segmenter=(Intl as typeof Intl & {Segmenter?:new (locale:string,options:{granularity:'sentence'})=>{segment:(text:string)=>Iterable<{segment:string}>}}).Segmenter;
 const segments=Segmenter?new Segmenter('es',{granularity:'sentence'}).segment(sample):sample.split(/(?<=[.!?…])\s+|\n/u).map(segment=>({segment}));
 let capped=false;
 for(const {segment} of segments){const words=countWords(segment);if(!words)continue;if(lengths.length===2000){capped=true;break;}lengths.push(words);}
 const total=lengths.reduce((a,b)=>a+b,0);
 return {count:lengths.length,mean:lengths.length?total/lengths.length:0,short:lengths.filter(n=>n<10).length,medium:lengths.filter(n=>n>=10&&n<=25).length,long:lengths.filter(n=>n>25).length,max:Math.max(0,...lengths),partial:text.length>WORKSHOP_TEXT_LIMIT||capped};
}
export function dialogueLayout(text:string){
 const lines=text.slice(0,WORKSHOP_TEXT_LIMIT).split(/\r?\n/u).filter(line=>line.trim()),marked=lines.filter(line=>/^\s*[—–«“"]/u.test(line));
 return {lines:lines.length,marked:marked.length,percent:lines.length?marked.length*100/lines.length:0,partial:text.length>WORKSHOP_TEXT_LIMIT};
}
export function runCreativeWorkshop(key:CreativeWorkshopFeature,input:WorkshopDraft,text='',seed=0,documentWords?:number):WorkshopResult {
 const d={...workshopDefaults(key),...input};
 const result=(lines:string[],partial=false,notice='Borrador local del escritor; no canon confirmado.'):WorkshopResult=>({lines,partial,notice});
 const invalid=()=>result([],false,'Revisa los campos: usa valores finitos dentro de los límites indicados y completa los datos necesarios.');
 const required=CREATIVE_WORKSHOP_CATALOG[key].fields.filter(f=>!['omit','middles','exception'].includes(f.key));
 if(required.some(f=>!d[f.key]?.trim()||d[f.key].length>300))return invalid();
 switch(key){
  case 'PHONETIC_FORGE':return result(phoneticNames(d,seed));
  case 'ACRONYM_FORGE':{
   const words=d['phrase'].normalize('NFC').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)??[],omit=new Set(d['omit'].normalize('NFC').toLocaleLowerCase('es').split(/[\s,;]+/u));
   const initials=(items:string[])=>items.map(word=>[...word][0].toLocaleUpperCase('es')).join('');
   return result([`Todas las palabras: ${initials(words)}`,`Sin conectores elegidos: ${initials(words.filter(word=>!omit.has(word.toLocaleLowerCase('es'))))||'Sin palabras restantes'}`,`Nombre completo: ${d['phrase']}`]);
  }
  case 'FANTASY_CALENDAR':{
   const date=fantasyDate(numeric(d,'elapsed',0,1e9,true),numeric(d,'months',1,100,true),numeric(d,'days',1,366,true),numeric(d,'epoch',0,1e6,true));if(!date)return invalid();
   return result([`Año ${date.year} · mes ${date.month} · día ${date.day}`,`${date.yearDays} días por año. El día inicial es día 1; sin intercalaciones.`],false,'Calendario regular hipotético. No fija tiempo de escena ni convierte fechas del Compiler.');
  }
  case 'FICTIONAL_EXCHANGE':{
   const value=fictionalExchange(numeric(d,'amount',0,1e9,true),numeric(d,'rate',1,1e6,true));if(!value)return invalid();
   return result([`${value.major} ${d['major']} + ${value.minor} ${d['minor']}`,`Tasa inventada: 1 ${d['major']} = ${d['rate']} ${d['minor']}`],false,'Economía ficticia, no tipo de cambio real ni monedero de Tinta.');
  }
  case 'TRAVEL_PLANNER':{
   const value=travelEstimate(numeric(d,'distance',0,1e9),numeric(d,'speed',0.001,1e6),numeric(d,'hours',1,24));if(!value)return invalid();
   return result([`${d['method']}: ${fmt(value.active)} horas en movimiento`,`${value.days} días de marcha (máximo ${d['hours']} h/día)`,`${fmt(value.elapsed)} horas desde salida, con descansos entre jornadas`],false,'Estimación manual bajo estas condiciones; no valida geografía, portales ni canon.');
  }
  case 'SESSION_TIMEBOX':{
   const value=sessionBudget(numeric(d,'words',0,1e6),numeric(d,'pace',0.1,1000),numeric(d,'block',1,180),numeric(d,'break',0,120));if(!value)return invalid();
   return result([`${fmt(value.active)} minutos activos estimados`,`${value.blocks} bloques · ${value.breaks} pausas`,`${fmt(value.total)} minutos incluyendo pausas`],false,'Estimación elegida, no registro de sesión, temporizador ni XP.');
  }
  case 'REVISION_BUDGET':{
   const passes=numeric(d,'passes',1,6,true),minutes=numeric(d,'minutes',1,180);if(!Number.isFinite(passes)||!Number.isFinite(minutes))return invalid();
   const words=documentWords??countWords(text.slice(0,WORKSHOP_TEXT_LIMIT)),perPass=words*minutes/1000;
   if(!Number.isFinite(words)||words<0)return invalid();
   return result(Array.from({length:passes},(_,i)=>`Pasada ${i+1} · ${['Estructura','Continuidad','Estilo','Diálogo','Referencias','Lectura final'][i]}: ${fmt(perPass)} min`).concat(`Total estimado: ${fmt(perPass*passes)} min · ${words} palabras`),documentWords===undefined&&text.length>WORKSHOP_TEXT_LIMIT,'Plan manual; no resuelve findings ni cambia su estado.');
  }
  case 'LEXICAL_INDEX':{
   const min=numeric(d,'minimum',1,20,true);if(!Number.isFinite(min))return invalid();const index=lexicalIndex(text,d['omit'],min);
   return result([`${index.unique} formas distintas en la muestra`,...index.rows.map(([word,count])=>`${word}: ${count}`)],index.partial,'Tokens ortográficos, no lemas ni detector de repeticiones narrativas. Máximo 30 entradas visibles / 5.000 formas; tokens de más de 80 caracteres omitidos.');
  }
  case 'SENTENCE_LENS':{
   const values=sentenceLengths(text);return result([`${values.count} frases · media ${fmt(values.mean)} palabras · máxima ${values.max}`,`Cortas (<10): ${values.short}`,`Medias (10–25): ${values.medium}`,`Largas (>25): ${values.long}`],values.partial,'Segmentación aproximada; cifras descriptivas, no un score de calidad. Máximo 2.000 frases.');
  }
  case 'PUNCTUATION_LENS':{
   const sample=text.slice(0,WORKSHOP_TEXT_LIMIT),marks=[['Puntos','.'],['Comas',','],['Punto y coma',';'],['Dos puntos',':'],['Rayas','—'],['Interrogación','?'],['Exclamación','!'],['Comillas latinas','«»'],['Paréntesis','()']];
   const counts=new Map<string,number>();for(const char of sample)counts.set(char,(counts.get(char)??0)+1);
   return result(marks.map(([name,tokens])=>`${name}: ${[...tokens].reduce((sum,char)=>sum+(counts.get(char)??0),0)}`),text.length>WORKSHOP_TEXT_LIMIT,'Conteo de caracteres; no propone correcciones ni comprueba signos balanceados.');
  }
  case 'DIALOGUE_LAYOUT':{
   const values=dialogueLayout(text);return result([`${values.marked} de ${values.lines} líneas no vacías comienzan con raya/comillas`,`${fmt(values.percent)} % de líneas señaladas`],values.partial,'Aproximación de formato: puede incluir citas, no detecta todas las intervenciones ni asigna hablantes.');
  }
  case 'SENSORY_PALETTE':{
   const banks:Record<string,string[]>={ciudad:['cobre húmedo','pasos bajo un arco','piedra tibia','pan tostado'],bosque:['verde musgo','hojas que crujen','corteza fría','tierra mojada'],mar:['azul pizarra','oleaje bajo','sal en los labios','viento húmedo'],desierto:['ocre pálido','arena contra tela','piedra caliente','aire seco']};
   const terrain=d['terrain'].toLocaleLowerCase('es'),moodKey=d['mood'].toLocaleLowerCase('es');const moods:Record<string,string>={sereno:'luz abierta, pausas y sonidos lejanos',inquietante:'contrastes leves, silencios interrumpidos y texturas inciertas',festivo:'acentos cálidos, voces y movimiento cercano'};if(!Object.hasOwn(banks,terrain)||!Object.hasOwn(moods,moodKey))return invalid();const palette=banks[terrain],mood=moods[moodKey];
   return result([`Color: ${palette[0]}`,`Sonido: ${palette[1]}`,`Sensación: ${palette[2]}`,`Ambiente: ${palette[3]}`,`Ánimo: ${mood}`]);
  }
  case 'MAGIC_WORKSHOP':return result([`Poder: ${d['power']}`,`Se activa cuando: ${d['trigger']}`,`Cada uso cuesta: ${d['cost']}`,`No puede: ${d['limit']}`,`Excepción propuesta: ${d['exception']||'ninguna declarada'}`]);
  case 'ARTIFACT_WORKSHOP':return result([`${d['name']} · ${d['material']}`,`Sirve para: ${d['use']}`,`No es infalible: ${d['flaw']}`,`Procedencia propuesta: ${d['history']}`]);
  case 'FACTION_CHARTER':return result([`Carta de ${d['name']}`,`Defiende: ${d['ideal']}`,`Se ingresa mediante: ${d['entry']}`,`Persigue: ${d['goal']}`,`Su fractura interna: ${d['fracture']}`]);
  case 'RITUAL_WORKSHOP':return result([`Cuando ocurre ${d['occasion']}, participan ${d['participants']}.`,`El gesto compartido es: ${d['gesture']}.`,`Se evita: ${d['taboo']}.`,`Después permanece: ${d['trace']}.`]);
  case 'DILEMMA_MATRIX':return result([`A: ${d['a']}`,`Gana: ${d['gainA']} · paga: ${d['costA']}`,`B: ${d['b']}`,`Gana: ${d['gainB']} · paga: ${d['costB']}`],false,'Opciones declaradas, sin ganador automático ni evaluación moral.');
  case 'CONSEQUENCE_TREE':return result([`Decisión: ${d['action']}`,`↳ Inmediato: ${d['immediate']}`,`↳ Posterior: ${d['later']}`,`↳ Colateral: ${d['side']}`],false,'Hipótesis del escritor, no dependencias causales registradas en el Compiler.');
  case 'REVEAL_WORKSHOP':return result([`Hecho propuesto: ${d['fact']}`,`Lo descubre: ${d['recipient']}`,`Pista visible: ${d['clue']}`,`Mediante: ${d['method']}`,`Consecuencia: ${d['consequence']}`],false,'No atribuye conocimiento real a personajes ni fija un instante narrativo.');
  case 'LOGLINE_WORKSHOP':{
   const premise=`Cuando ${d['incident']}, ${d['hero']} debe ${d['goal']} frente a ${d['obstacle']}; si fracasa, arriesga ${d['stakes']}.`;
   return result([premise,`${countWords(premise)} palabras · puedes ajustar brevedad y precisión`],false,'Premisa propuesta, distinta de una sinopsis completa; no se publica ni renombra el documento.');
  }
 }
}
