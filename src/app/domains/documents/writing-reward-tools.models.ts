import {uiText} from '../../shared/i18n/ui-locale';
import { documentMetrics } from './document.models';
import {normalizeWorkshopDrafts, type WorkshopDrafts} from './creative-workshop-state';

export interface WriterToolState { wordGoal:number|null; readingWpm:number; weeklyWords:number; writingDays:number; deadline:string; checklist:{label:string;done:boolean}[]; workshops:WorkshopDrafts; }
function validDate(value:string):boolean {
  if(!/^\d{4}-\d{2}-\d{2}$/u.test(value))return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}
export function writerToolState(value:unknown):WriterToolState {
  const raw=value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : {};
  const bounded=(value:unknown,fallback:number,min:number,max:number)=>typeof value==='number' && Number.isFinite(value) ? Math.min(max,Math.max(min,Math.trunc(value))) : fallback;
  return {wordGoal:typeof raw['wordGoal']==='number' && Number.isFinite(raw['wordGoal']) && raw['wordGoal']>0 ? bounded(raw['wordGoal'],500,50,1_000_000):null,
    readingWpm:bounded(raw['readingWpm'],220,80,600),weeklyWords:bounded(raw['weeklyWords'],3000,100,1_000_000),writingDays:bounded(raw['writingDays'],5,1,7),
    deadline:typeof raw['deadline']==='string' && validDate(raw['deadline']) ? raw['deadline']:'',
    checklist:Array.isArray(raw['checklist']) ? raw['checklist'].filter(item=>item && typeof item.label==='string').slice(0,12).map(item=>({label:item.label.slice(0,160),done:item.done===true})):[],workshops:normalizeWorkshopDrafts(raw['workshops'])};
}
export function goalProgress(words:number,target:number|null){const count=Number.isFinite(words)?Math.max(0,words):0;return target && Number.isFinite(target) && target>0 ? {percent:Math.min(100,Math.floor(count*100/target)),remaining:Math.max(0,target-count)}:null;}
export function readingEstimate(words:number,wpm:number){return Math.ceil((Number.isFinite(words)?Math.max(0,words):0)*60/Math.min(600,Math.max(80,Number.isFinite(wpm)&&wpm>0?wpm:220)));}
export function wordAllocation(total:number,parts:number):number[]{
  if(!Number.isFinite(total)||!Number.isFinite(parts))return [];
  const amount=Math.max(0,Math.min(1_000_000,Math.trunc(total))),count=Math.max(1,Math.min(30,Math.trunc(parts)));
  return Array.from({length:count},(_,i)=>Math.floor(amount/count)+(i<amount%count?1:0));
}
export function deadlinePlan(remaining:number,date:string,now=new Date()){
  const until=Date.parse(date+'T00:00:00Z'),start=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  if(!validDate(date)||!Number.isFinite(start)||!Number.isFinite(remaining)||until<start)return null;
  const days=Math.floor((until-start)/86_400_000)+1;
  return {days,wordsPerDay:Math.ceil(Math.max(0,remaining)/days)};
}
/** Same word counting as the editor. Explicit bounded snapshot, not an analysis on every keystroke. */
export function textStatistics(text:string){
  const sample=text.slice(0,200_000),metrics=documentMetrics(sample,'es-CO');
  const paragraphs=sample.split(/\n\s*\n/u).filter(part=>part.trim()).length;
  return {words:metrics.wordCount,characters:[...sample].length,paragraphs,averageParagraph:paragraphs?Math.round(metrics.wordCount/paragraphs):0,partial:text.length>sample.length};
}
const starts=['Bruma','Alba','Eco','Luna','Tinta','Niebla','Ceniza','Luz'];
const places=['del Río Dormido','de los Siete Puentes','del Cedro Azul','del Faro Perdido','de la Memoria','del Viento Norte','de la Última Campana','de las Mareas'];
const obstacles=['una promesa incompatible','una lealtad dividida','un límite de tiempo','una verdad incompleta','una deuda pendiente','una puerta prohibida','un recuerdo dudoso','una elección irreversible'];
const scenePatterns=[
  'Objetivo: conseguir una respuesta. Conflicto: alguien exige un precio. Cambio: la respuesta abre otra pregunta.',
  'Objetivo: esconder algo. Conflicto: llega una visita inesperada. Cambio: el secreto altera una relación.',
  'Objetivo: llegar a un lugar. Conflicto: el camino conocido deja de servir. Cambio: el viaje obliga a elegir.',
  'Objetivo: reparar una pérdida. Conflicto: dos personajes quieren reparaciones distintas. Cambio: pactan una consecuencia.',
];
const prompts=[
  'Alguien recibe una carta escrita con su letra, pero no recuerda haberla enviado.',
  'Describe una habitación únicamente a través de lo que falta.',
  'Dos personajes esperan lo mismo, pero ninguno se atreve a nombrarlo.',
  'Una costumbre cotidiana cambia justo antes de una decisión importante.',
  'Una persona reconoce un lugar por un sonido, aunque todo lo demás ha cambiado.',
  'El objeto más humilde de una escena obliga a revelar una prioridad.',
  'Una victoria pequeña tiene un coste que nadie esperaba.',
  'Un personaje intenta pedir perdón sin usar la palabra perdón.',
];
const senses=['Vista: un contraste de luz que cambie la atención.','Oído: un ruido lejano que contradiga el silencio.','Tacto: una textura asociada a un recuerdo.','Olfato: un olor cotidiano en un sitio inesperado.','Gusto: un sabor que revele la emoción sin nombrarla.'];
const checklist=['¿Cada participante quiere algo concreto?','¿El conflicto cambia durante la escena?','¿La última línea deja una consecuencia?','¿Las referencias y el tiempo están declarados cuando importa?','¿Qué información sigue siendo incierta?','¿Hay una acción visible que sostenga la emoción?'];
export function creativeBundle(feature:string,seed:number,topic='',target='obra'):string[] {
  const n=Number.isFinite(seed)?Math.abs(Math.trunc(seed))%64:0;
  const pick=(items:readonly string[],offset=0)=>items[(n+offset)%items.length];
  const subject=topic.trim().slice(0,80)||'el eco';
  switch(feature){
    case 'PLACE_NAMES':return Array.from({length:6},(_,i)=>`${pick(['Puerto','Valle','Ciudad','Santuario','Bosque','Isla'],i)} ${pick(places,i*3)}`);
    case 'NICKNAMES':return Array.from({length:6},(_,i)=>`${pick(['La Brújula','El Vigía','La Voz','El Guardián','La Sombra','El Tejedor'],i)} ${pick(['del Alba','de Cristal','sin Nombre','de Invierno','del Umbral','de Tinta'],i*3)}`);
    case 'ORGANIZATION_NAMES':return Array.from({length:6},(_,i)=>`${pick(['Orden','Gremio','Archivo','Compañía','Hermandad','Liga'],i)} ${pick(places,i*3)}`);
    case 'TITLE_IDEAS':return target==='canción'?[`Volver a ${subject}`,`${subject} sin voz`,`Bailar con ${subject}`,`Tu ${subject}`,`Hasta ${subject}`,`Después del silencio de ${subject}`]:target==='poema'?[`Fragmentos de ${subject}`,`Elegía para ${subject}`,`${subject} en la orilla`,`Breve ${subject}`,`Materia de ${subject}`,`Un nombre para ${subject}`]:target==='episodio'?[`El caso de ${subject}`,`Voces de ${subject}`,`Tras la pista de ${subject}`,`${subject}: otra versión`,`Conversaciones sobre ${subject}`,`Lo que cuenta ${subject}`]:target==='capítulo'?[`La llegada de ${subject}`,`El precio de ${subject}`,`Una puerta a ${subject}`,`La decisión de ${subject}`,`Después de ${subject}`,`Camino a ${subject}`]:[`La memoria de ${subject}`,`${subject}: lo que queda`,`${pick(starts)} y ${subject}`,`Antes de ${subject}`,`El último mapa de ${subject}`,`Donde nace ${subject}`];
    case 'OFFLINE_PROMPTS':return [pick(prompts),pick(prompts,2),pick(prompts,5)];
    case 'SCENE_TEMPLATES':return [pick(scenePatterns),'POV: ______  Lugar: ______  Tiempo: desconocido / declarado','Apertura → presión → decisión → consecuencia'];
    case 'DIALOGUE_SPARKS':return [`Una conversación sobre algo sencillo esconde ${pick(obstacles)}.`,`Uno pide ayuda; el otro cree estar recibiendo una amenaza.`,`Reescribe el intercambio sin explicar ninguna emoción en voz del narrador.`];
    case 'SENSORY_PROMPTS':return [...senses];
    case 'REVISION_CHECKLISTS':return [...checklist];
    case 'CHARACTER_SPARKS':return [`Deseo: recuperar ${pick(['una oportunidad','una relación','un nombre','un hogar'])}.`,`Temor: enfrentarse a ${pick(obstacles)}.`,`Contradicción: busca orden, pero guarda un objeto imprevisible.`,`Gesto: antes de responder, repite una acción pequeña que elige el escritor.`];
    case 'CONFLICT_SPARKS':return [`Objetivo: ${pick(['proteger a alguien','hallar una respuesta','cumplir un pacto','regresar'])}.`,`Obstáculo: ${pick(obstacles)}.`,`Coste: elegir obliga a renunciar a ${pick(['certeza','prestigio','tiempo','comodidad'],1)}.`,`Dilema: ambas salidas preservan algo importante y pierden otra cosa.`];
    case 'TRANSITION_SPARKS':return ['Temporal: retoma una consecuencia en lugar de explicar toda la espera.','Sensorial: el último sonido de una escena abre la siguiente.','Emocional: cambia el lugar, conserva una pregunta.','Contraste: enlaza una decisión con su efecto inesperado.'];
    case 'COMEBACK_PLAN':return ['2 minutos: relee únicamente el último párrafo.','5 minutos: escribe una acción pequeña, sin corregirla todavía.','2 minutos: anota qué quieres intentar después.','Puedes parar aquí; volver no requiere compensar días anteriores.'];
    case 'CREATIVE_CHALLENGES':return ['Escribe 100 palabras sin nombrar la emoción principal.','Cuenta un cambio de poder en seis líneas de diálogo.','Describe el mismo objeto desde dos objetivos opuestos.','Termina una escena con una acción, no una explicación.'];
    case 'SYNOPSIS_TEMPLATE':return ['Protagonista y situación inicial: ______','Objetivo que pone la historia en marcha: ______','Obstáculo y oposición: ______','Qué se pierde si fracasa: ______','Decisión y transformación final: ______'];
    default:return [];
  }
}
export type DeskPreset='DRAFT'|'DEEP'|'REVIEW'|'PLAN';
export const DESK_PRESETS={DRAFT:{get label(){return uiText("Primer borrador");},focus:false,typewriter:true,mode:'FIRST_DRAFT'},DEEP:{get label(){return uiText("Enfoque profundo");},focus:true,typewriter:true,mode:'FIRST_DRAFT'},REVIEW:{get label(){return uiText("Mesa de revisión");},focus:false,typewriter:false,mode:'REVISION'},PLAN:{get label(){return uiText("Planificación tranquila");},focus:false,typewriter:false,mode:'FIRST_DRAFT'}} as const;
