import type{OfflineRecord}from '../../offline/offline.models';
import {omnisChunkRanges,omnisTerms,retrieveOmnisContext}from './omnis-retrieval';
import type{OmnisSource}from './omnis.models';
/** Local evidence is never a remote authorization or an AI response. No writes. */
export async function searchOmnisLocal(records:readonly OfflineRecord[],owner:string,projectId:string,query:string,
 current:()=>boolean=()=>true){
 const latest=new Map<string,OfflineRecord>();
 for(const r of records){if(r.userId!==owner||r.projectId!==projectId||!['CHAPTER','SCENE','IDEA','ENTITY_SHEET'].includes(r.kind))continue;
  const key=r.remoteId??r.localId,old=latest.get(key);if(!old||r.updatedAt>old.updatedAt)latest.set(key,r);}
 const docs=[...latest.values()].filter(r=>r.payload['deleted']!==true),sources:OmnisSource[]=[],terms=omnisTerms(query);let scanned=0;
 const digest=async(text:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
 for(const r of docs){
  if(!current())throw Error('OMNIS_CANCELLED');
  const text=typeof r.payload['content']==='string'?r.payload['content']:JSON.stringify(r.payload['snapshot']??r.payload['patch']??{});
  for(const chunk of omnisChunkRanges(text,1600,160)){
   if(++scanned%16===0){await new Promise<void>(resolve=>setTimeout(resolve,0));if(!current())throw Error('OMNIS_CANCELLED');}
   const score=terms.reduce((n,t)=>n+(chunk.text.toLocaleLowerCase('es').includes(t)?1:0),0);if(terms.length&&!score)continue;
   const sha256=await digest(chunk.text);
   sources.push({id:`local:${r.localId}:${chunk.from}:${sha256.slice(0,16)}`,projectId,documentId:r.remoteId,bookId:projectId,parentId:null,
    title:r.title,kind:['ENTITY_SHEET','IDEA'].includes(r.kind)?'NOTE':'MANUSCRIPT',version:r.baseVersion??0,updatedAt:r.updatedAt,
    from:chunk.from,to:chunk.to,text:chunk.text,sha256,order:Number(r.payload['position']??0),score,entityIds:[],provenance:'WRITER_DECLARED',narrativeMode:'UNVERIFIED_LOCAL'});
  }
 }
 const result=retrieveOmnisContext({scope:'WORK',projectIds:[projectId],query,candidates:sources,tokenBudget:16000,maxSources:12,
  coverage:{total:docs.length,indexed:docs.length,pending:0,processing:0,failed:0,stale:0,chunks:scanned,complete:false,percent:0,revision:'LOCAL_ONLY',updatedAt:null}});
 return{...result,localDocuments:docs.length,limitations:[...result.limitations,'DOWNLOADED_RECORDS_ONLY','NO_AI_GENERATION','REMOTE_COVERAGE_UNKNOWN']};
}
