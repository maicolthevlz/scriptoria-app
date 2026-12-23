import {foldName} from './entity-mentions';
import type {ReferenceCandidate} from './writing-surface.models';
export interface ReferenceNameReview {entityId:string;literal:string;current:string|null;count:number;status:'REVIEW_NAME'|'SOURCE_UNAVAILABLE';}
/** Review only confirmed references. There is no inferred rename history or
 * automatic replacement of unlinked prose. A fragmented mark is a suggestion. */
export function referenceNameReview(content:Record<string,unknown>,catalogue:readonly ReferenceCandidate[]):{items:ReferenceNameReview[];partial:boolean}{
 const sources=new Map(catalogue.map(c=>[c.entityId,c])),items=new Map<string,ReferenceNameReview>();let budget=20_000,partial=false;
 function check(entityId:string,literal:string){const source=sources.get(entityId);if(!literal.trim()||source&&[source.name,...(source.aliases??[])].some(name=>foldName(name)===foldName(literal)))return;const key=entityId+':'+literal,previous=items.get(key);if(previous){previous.count++;return;}if(items.size>=100){partial=true;return;}items.set(key,{entityId,literal,current:source?.name??null,count:1,status:source?'REVIEW_NAME':'SOURCE_UNAVAILABLE'});}
 function visit(raw:unknown):void{if(!raw||typeof raw!=='object')return;if(--budget<0){partial=true;return;}const node=raw as Record<string,unknown>,attrs=node['attrs'] as Record<string,unknown>|undefined;if(node['type']==='entityReference'&&typeof attrs?.['entityId']==='string')check(attrs['entityId'],String(attrs['label']??''));if(typeof node['text']==='string'&&Array.isArray(node['marks']))for(const mark of node['marks'])if(mark?.type==='narrativeReference'&&typeof mark.attrs?.entityId==='string')check(mark.attrs.entityId,node['text']);if(Array.isArray(node['content']))node['content'].forEach(visit);}
 visit(content);return {items:[...items.values()],partial};
}
