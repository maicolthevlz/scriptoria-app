import {uiText} from '../../shared/i18n/ui-locale';
import {creativeBundle} from './writing-reward-tools.models';
import {foldName} from '../writing-surface/entity-mentions';
import type {ReferenceCandidate} from '../writing-surface/writing-surface.models';
import type {ProgressionFeature} from '../gamification/progression-catalog';

export const SMART_STUDIO_TOOLS=[
 {key:'NAMES',get label(){return uiText("Bóveda de nombres");},feature:'NAMES'},
 {key:'TITLES',get label(){return uiText("Títulos");},feature:'TITLE_IDEAS'},
 {key:'VAULT',get label(){return uiText("Bóveda de inspiración");},feature:null},
 {key:'NEW_NAMES',get label(){return uiText("Nombres por registrar");},feature:'SMART_LINKS'},
 {key:'INTERROGATION',get label(){return uiText("Interrogatorio");},feature:'CHARACTER_SPARKS'},
 {key:'BLACKBOX',get label(){return uiText("Caja Negra");},feature:'REVEAL_WORKSHOP'},
 {key:'MYSTERIES',get label(){return uiText("Tablero de misterios");},feature:'SCENE_CARDS'},
 {key:'COMPARE',get label(){return uiText("Comparar fichas");},feature:'QUICK_ENTITY_PREVIEW'},
 {key:'REFERENCE_REVIEW',get label(){return uiText("Revisar nombres vinculados");},feature:'QUICK_ENTITY_PREVIEW'},
 {key:'EMOTIONS',get label(){return uiText("Intención emocional");},feature:'SCENE_TEMPLATES'},
 {key:'TENSION',get label(){return uiText("Curva de tensión");},feature:'SCENE_TEMPLATES'},
 {key:'ARC',get label(){return uiText("Antes · ahora · después");},feature:'CHARACTER_SPARKS'},
 {key:'DIRECTOR',get label(){return uiText("Montaje de bloques");},feature:'SCENE_TEMPLATES'},
 {key:'NEXT',get label(){return uiText("¿Qué pasa después?");},feature:'CONFLICT_SPARKS'},
 {key:'CHAOS',get label(){return uiText("Modo caos");},feature:'CONFLICT_SPARKS'},
 {key:'DECK',get label(){return uiText("Baraja de ideas");},feature:'OFFLINE_PROMPTS'},
 {key:'WHATIF',get label(){return uiText("¿Qué pasaría si…?");},feature:'CONFLICT_SPARKS'},
 {key:'DICE',get label(){return uiText("Dados del escritor");},feature:'OFFLINE_PROMPTS'},
 {key:'SENTENCES',get label(){return uiText("Primeras / últimas frases");},feature:'OFFLINE_PROMPTS'},
 {key:'CHALLENGE',get label(){return uiText("Desafíos");},feature:'CREATIVE_CHALLENGES'},
] as const satisfies readonly {key:string;label:string;feature:ProgressionFeature|null}[];
export type SmartStudioTool=typeof SMART_STUDIO_TOOLS[number]['key'];
export type StudioDrafts=Partial<Record<SmartStudioTool,Record<string,string>>>;
export const EMOTIONAL_INTENT=['tensión','tristeza','miedo','romance','alivio','euforia'] as const;
export const DIRECTOR_ROLES=['Entrada','Acción','Diálogo','Pausa','Revelación','Giro','Salida'] as const;
/** Manual intensities only; no automatic assessment of the manuscript. */
export function tensionCurve(points:readonly {value:number}[]):string {
 const bounded=points.slice(0,40);if(bounded.length<2)return '';
 return bounded.map((point,index)=>`${10+index*280/(bounded.length-1)},${90-Math.max(0,Math.min(10,Number.isFinite(point.value)?point.value:0))*8}`).join(' ');
}
export function readStudioDrafts(value:unknown):StudioDrafts{
 const raw=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};const result:StudioDrafts={};
 for(const {key} of SMART_STUDIO_TOOLS){const fields=raw[key];if(!fields||typeof fields!=='object'||Array.isArray(fields))continue;const entries=Object.entries(fields).filter(([k,v])=>/^[\p{L}\p{M}_0-9]{1,30}$/u.test(k)&&!['__proto__','constructor','prototype'].includes(k)&&typeof v==='string').slice(0,16).map(([k,v])=>[k,(v as string).slice(0,2000)]);result[key]=Object.fromEntries(entries);}
 return result;
}
export function studioFeature(key:SmartStudioTool):ProgressionFeature|null{return SMART_STUDIO_TOOLS.find(item=>item.key===key)?.feature??null;}
/** Conservative suggestions, not an NLP engine. Explicit button; bounded sample. */
export function repeatedUnknownNames(text:string,entities:readonly ReferenceCandidate[],ignored:readonly string[]){
 const sample=text.slice(0,50_000),known=new Set([...entities.flatMap(e=>[e.name,...(e.aliases??[])].flatMap(name=>[name,...name.split(/[^\p{L}\p{M}]+/u)])),...ignored].map(foldName)),counts=new Map<string,{name:string;count:number}>();
 const common=new Set(['El','La','Los','Las','Un','Una','No','Pero','Entonces','Cuando','Después','Antes','Mientras','También','Yo','Ella','Él','Nosotros','Sí']);
 for(const match of sample.matchAll(/(?<![\p{L}\p{M}])[\p{Lu}][\p{L}\p{M}]{2,35}(?![\p{L}\p{M}])/gu)){const name=match[0],key=foldName(name);if(common.has(name)||known.has(key))continue;const current=counts.get(key)??{name,count:0};current.count++;counts.set(key,current);}
 return {items:[...counts.values()].filter(x=>x.count>=3).sort((a,b)=>b.count-a.count).slice(0,20),partial:text.length>sample.length};
}
export function studioInspiration(tool:SmartStudioTool,seed:number,fields:Record<string,string>,format:string):string[]{
 const n=Number.isFinite(seed)?Math.abs(Math.trunc(seed)):0;const pick=(values:readonly string[])=>values[n%values.length];const situation=(fields['situation']??'').trim().slice(0,400),character=(fields['character']??'alguien').trim().slice(0,100),problem=(fields['problem']??'un obstáculo').trim().slice(0,200);
 switch(tool){
  case 'NEXT':return [`${character}: confrontar ${problem}. Coste y resultado los decides tú.`,`${character}: posponer la decisión y buscar información. ¿Qué se pierde?`,`${character}: pedir ayuda, con una condición que tú defines.`,...((fields['options']??'').split('\n').filter(x=>x.trim()).slice(0,8)),...(situation?[`Situación declarada: ${situation}`]:[])];
  case 'CHAOS':return [/(SONG|LYRICS|POETRY)/u.test(format)?pick(['Cambia quién habla en el coro, conservando el tema.','Invierte el sentido de la última estrofa.','Retira una palabra que se repetía y deja un silencio.']):/(PODCAST|AUDIO_FICTION)/u.test(format)?pick(['Un testimonio contradice la introducción.','Reorganiza la entrada de una voz invitada.','Un sonido cambia la interpretación de un recuerdo.']):pick(['Un aliado cambia de objetivo.','Desaparece un recurso necesario.','Llega alguien que no esperaba nadie.','Dos fuentes se contradicen.'])];
  case 'WHATIF':return [pick(['¿Y si el aliado miente?','¿Y si el objetivo cambia?','¿Y si el antagonista ayuda?','¿Y si aparece una deuda?','¿Y si una verdad era falsa?','¿Y si consigue lo que quiere demasiado pronto?'])];
  case 'DECK':{const cards:Record<string,readonly string[]>={personaje:['Un personaje oculta una deuda.','Alguien actúa contra su propio objetivo.'],conflicto:['Una promesa exige un precio.','Dos prioridades ya no pueden coexistir.'],lugar:['Un lugar pierde su nombre.','Un espacio conocido deja de ser seguro.'],emoción:['Una emoción contradice una acción.','El alivio llega antes de saber su precio.'],secreto:['Una pista cambia de manos.','Dos personas recuerdan versiones distintas.'],objeto:['Un objeto conserva una pista.','Un regalo impone una condición.'],giro:['Una revelación cambia el objetivo.','El obstáculo era una ayuda mal interpretada.'],restricción:['Una restricción obliga a elegir.','Resuelve el conflicto sin cambiar de lugar.']};const category=fields['category']||'conflicto';return [`${category} · ${pick(cards[category]??cards['conflicto'])}`];}
  case 'DICE':{const slots=['personaje','acción','emoción','lugar','objeto','consecuencia'];return slots.map((slot,i)=>{const options=(fields[slot]??'').split(',').map(x=>x.trim()).filter(Boolean).slice(0,30);return `${slot}: ${options.length?options[(n+i*7)%options.length]:'sin opciones declaradas'}`;});}
  case 'SENTENCES':{const structures:Record<string,readonly string[]>={inquietante:['[Detalle cotidiano] → [anomalía que nadie explica].','[Silencio conocido] → [sonido que no debería existir].'],romántica:['[Gesto pequeño] → [deseo todavía no dicho].','[Recuerdo compartido] → [distancia presente].'],melancólica:['[Objeto que permanece] → [persona que falta].','[Costumbre antigua] → [cambio irreversible].'],directa:['[Acción inmediata] → [consecuencia concreta].','[Decisión explícita] → [precio visible].'],misteriosa:['[Pista concreta] → [pregunta abierta].','[Dato incompleto] → [interpretaciones posibles].'],abierta:['[Decisión iniciada] → [resultado fuera de campo].','[Pregunta transformada] → [nuevo camino].'],circular:['[Imagen de la apertura] → [misma imagen con otro sentido].','[Frase inicial recordada] → [respuesta que cambia su significado].']};const tone=fields['tone']||'misteriosa';return [`${fields['edge']==='LAST'?'Cierre':'Apertura'} · ${tone}: ${pick(structures[tone]??structures['misteriosa'])}`];}
  case 'CHALLENGE':return creativeBundle('CREATIVE_CHALLENGES',n);
  case 'TITLES':return creativeBundle('TITLE_IDEAS',n,fields['topic'],fields['target']).map(title=>`${fields['prefix']??''}${title}${fields['suffix']??''}`.slice(0,160));
  default:return [];
 }
}
export function validBlockOrder(order:readonly number[],count:number):boolean{return count>=2&&count<=60&&order.length===count&&new Set(order).size===count&&order.every(i=>Number.isInteger(i)&&i>=0&&i<count);}
