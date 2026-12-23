import type{StoryNarrativeSourcesPayload}from '../../domains/story-compiler/story-narrative-units';
type Reply={data:unknown;error:{code?:string}|null};
/** Page transport is bounded; corpus coverage is not a fixed first-N window. */
export async function readAllOmnisSourcePages(projectId:string,rpc:(args:Record<string,unknown>)=>PromiseLike<Reply>):Promise<StoryNarrativeSourcesPayload|null>{
 const documents:Record<string,unknown>[]=[],seen=new Set<string>(),cursors=new Set<string>();
 let cursor:string|null=null,revision:string|null=null,total:number|null=null;
 do{
  const reply=await rpc({target_project_id:projectId,after_document_id:cursor,page_size:100});
  if(reply.error){if(!cursor&&(reply.error.code==='PGRST202'||reply.error.code==='42883'))return null;throw Error('OMNIS_SOURCE_UNAVAILABLE');}
  const page=reply.data as Record<string,unknown>;
  if(!page||page['projectId']!==projectId||!Array.isArray(page['documents'])||typeof page['revision']!=='string'
   ||!Number.isSafeInteger(page['totalDocuments'])||Number(page['totalDocuments'])<0)throw Error('OMNIS_INVALID_SOURCE_PAGE');
  if(revision!==null&&(revision!==page['revision']||total!==page['totalDocuments']))throw Error('OMNIS_SOURCE_CHANGED');
  revision=page['revision'];total=Number(page['totalDocuments']);
  for(const raw of page['documents']){const doc=raw as Record<string,unknown>;
   if(doc['projectId']!==projectId||typeof doc['id']!=='string'||seen.has(doc['id']))throw Error('OMNIS_INVALID_SOURCE_PAGE');
   seen.add(doc['id']);documents.push(doc);
  }
  const next=page['nextCursor'];if(next!==null&&(typeof next!=='string'||!page['documents'].length||cursors.has(next)))throw Error('OMNIS_INVALID_SOURCE_CURSOR');
  cursor=next as string|null;if(cursor)cursors.add(cursor);
 }while(cursor);
 if(documents.length!==total)throw Error('OMNIS_SOURCE_INCOMPLETE');
 return{projectId,documents,totalDocuments:total,truncated:false};
}
