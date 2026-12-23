export interface AnchoredWriterNote {id:string;quote:string;note:string;from:number;to:number;createdAt:string;detached?:boolean;}
import {readStudioDrafts,type StudioDrafts} from './smart-studio.models';
export interface SmartWriterState {ignoredMentions:string[];notes:AnchoredWriterNote[];studio:StudioDrafts;}
export function readSmartWriterState(value:unknown):SmartWriterState {
 const raw=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
 const ignoredMentions=Array.isArray(raw['ignoredMentions'])?[...new Set(raw['ignoredMentions'].filter((v):v is string=>typeof v==='string'&&v.trim().length>=2).map(v=>v.trim().slice(0,100)))].slice(0,200):[];
 const notes:AnchoredWriterNote[]=[];
 if(Array.isArray(raw['notes']))for(const note of raw['notes'].slice(0,100)){
   if(!note||typeof note!=='object')continue;const n=note as Record<string,unknown>;
   if(typeof n['id']!=='string'||typeof n['quote']!=='string'||typeof n['note']!=='string'||!Number.isSafeInteger(n['from'])||!Number.isSafeInteger(n['to'])||Number(n['from'])<0||Number(n['to'])<Number(n['from'])||(Number(n['to'])===Number(n['from'])&&n['detached']!==true))continue;
   notes.push({id:n['id'].slice(0,80),quote:n['quote'].slice(0,1000),note:n['note'].slice(0,2000),from:Number(n['from']),to:Number(n['to']),createdAt:typeof n['createdAt']==='string'?n['createdAt'].slice(0,40):'',...(n['detached']===true?{detached:true}:{})});
 }
 return {ignoredMentions,notes,studio:readStudioDrafts(raw['studio'])};
}
export function mergeSmartWriterState(metadata:Record<string,unknown>,state:SmartWriterState):Record<string,unknown>{
 const previous=metadata['smartWriter'];
 const previousObject=previous&&typeof previous==='object'&&!Array.isArray(previous)?previous as Record<string,unknown>:{};
 const previousStudio=previousObject['studio'];
 const studio=previousStudio&&typeof previousStudio==='object'&&!Array.isArray(previousStudio)?previousStudio as Record<string,unknown>:{};
 const normalized=readSmartWriterState(state);
 return {...metadata,smartWriter:{...previousObject,...normalized,studio:{...studio,...Object.fromEntries(Object.entries(normalized.studio).map(([key,fields])=>[key,{...(studio[key]&&typeof studio[key]==='object'&&!Array.isArray(studio[key])?studio[key] as Record<string,unknown>:{}),...fields}]))}}};
}
