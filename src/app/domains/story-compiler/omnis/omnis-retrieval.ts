import type {OmnisCoverage,OmnisQueryPlan,OmnisRetrieval,OmnisScope,OmnisSource} from './omnis.models';

const STOP=new Set('a al algo antes ante aquí asi así aun aunque bajo con como cómo cuando cuándo cual cuál de del desde donde dónde el ella ellas ellos en entre era es esa ese eso esta está este esto fue ha hacia hasta hay la las le les lo los más me mi muy no nos o otra otro para pero por porque porqué que qué quien quién se ser si sin sobre su sus te ti toda todo tras tu un una unas unos y ya the a an and are as at be been but by did do does for from has have how i if in into is it its me my of on or our she so some than that their them then there these they this to us was were what when where which who why will with you your'.split(' '));
export function omnisTerms(query:string):string[]{
 const terms=(query.normalize('NFKC').toLocaleLowerCase('es').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]{1,63}/gu)??[])
  .filter(t=>!STOP.has(t));
 return [...new Set(terms)].slice(0,24);
}
export function planOmnisQuery(query:string):OmnisQueryPlan{
 const q=query.normalize('NFD').replace(/\p{Mn}/gu,'').toLowerCase(),terms=omnisTerms(query);
 const intent=/relacion|relationship|opinion|pensar|think|cambio|change|evolu/iu.test(q)?'RELATIONSHIP_CHANGE'
  :/por que|porque|why|caus|consequen|consecu/iu.test(q)?'CAUSAL'
  :/cuando|when|cronolog|timeline|antes|despues|before|after/iu.test(q)?'TIMELINE'
  :/sabe|sabia|conoce|secreto|secret|know|revela|reveal/iu.test(q)?'KNOWLEDGE'
  :/resumen|summary|universo|universe|obra completa|whole|overview/iu.test(q)?'OVERVIEW':'LOOKUP';
 return {intent,terms,needsMultipleSources:intent!=='LOOKUP',
  stages:['LEXICAL_ALL_DOCUMENTS','ENTITY_ALIASES','RELATION_NEIGHBORS',...(intent==='LOOKUP'?[]:['TEMPORAL_DIVERSITY']),'EVIDENCE_RERANK']};
}
/** Provider-neutral estimate, not a mathematical tokenizer bound. Actual usage is separate. */
export function omnisTokenBound(text:string):number{return Math.ceil(new TextEncoder().encode(text).byteLength/3);}

/** Diversify BEFORE budget selection; no recency or first-chapter preference. */
export function retrieveOmnisContext(input:{scope:OmnisScope;projectIds:readonly string[];coverage:OmnisCoverage;
 query:string;candidates:readonly OmnisSource[];tokenBudget:number;maxSources?:number}):OmnisRetrieval{
 const plan=planOmnisQuery(input.query),allowed=new Set(input.projectIds),seen=new Set<string>();
 const candidates=input.candidates.filter(s=>{
  if(!allowed.has(s.projectId)||seen.has(s.id)||!s.text||Array.from(s.text).length!==s.to-s.from)return false;
  seen.add(s.id);return true;
 }).map(s=>({source:s,rank:s.score+plan.terms.reduce((n,t)=>n+(s.text.toLocaleLowerCase('es').includes(t)?1:0),0)}))
  .sort((a,b)=>b.rank-a.rank||a.source.order-b.source.order||a.source.id.localeCompare(b.source.id));
 const unique:typeof candidates=[],extra:typeof candidates=[],documents=new Set<string>();
 for(const c of candidates){const key=c.source.projectId+':'+(c.source.documentId??c.source.id);if(documents.has(key))extra.push(c);else{documents.add(key);unique.push(c);}}
 // Equal-score evidence from a large timeline is spread across its full range.
 if(plan.needsMultipleSources&&unique.length>2){
  const top=unique[0].rank,topGroup=unique.filter(c=>c.rank>=top*.85),rest=unique.filter(c=>c.rank<top*.85);
  topGroup.sort((a,b)=>a.source.order-b.source.order||a.source.id.localeCompare(b.source.id));
  const spread:typeof topGroup=[];
  const ranges:[[number,number]]|[number,number][]=[[0,topGroup.length-1]];
  while(ranges.length){const [lo,hi]=ranges.shift()!;if(lo>hi)continue;
   if(lo===0&&hi===topGroup.length-1){spread.push(topGroup[lo]);if(hi>lo)spread.push(topGroup[hi]);if(hi>lo+1)ranges.push([lo+1,hi-1]);continue;}
   const mid=Math.floor((lo+hi)/2);spread.push(topGroup[mid]);if(lo<mid)ranges.push([lo,mid-1]);if(mid<hi)ranges.push([mid+1,hi]);
  }
  unique.splice(0,unique.length,...spread,...rest);
 }
 const sources:OmnisSource[]=[];let used=0,omittedForBudget=0;
 const max=Math.min(64,Math.max(1,Math.floor(input.maxSources??32))),budget=Math.max(0,Math.floor(input.tokenBudget));
 for(const {source} of [...unique,...extra]){
  const cost=omnisTokenBound(JSON.stringify(source));
  if(sources.length>=max||used+cost>budget){omittedForBudget++;continue;}
  used+=cost;sources.push(source);
 }
 const distinct=new Set(sources.filter(s=>s.documentId).map(s=>s.projectId+':'+s.documentId)).size;
 const sufficient=sources.length>0&&(!plan.needsMultipleSources||distinct>=2);
 const limitations:string[]=[];
 if(!input.coverage.complete)limitations.push('INDEX_INCOMPLETE');
 if(omittedForBudget)limitations.push('CONTEXT_BUDGET_OMISSIONS');
 if(!sufficient)limitations.push('INSUFFICIENT_EVIDENCE');
 if(input.scope==='SCENE')limitations.push('POV_AND_NARRATIVE_TIME_REQUIRED');
 return {scope:input.scope,projectIds:input.projectIds,coverage:input.coverage,plan,sources,
  omittedSources:candidates.length-sources.length,omittedForBudget,estimatedTokens:used,sufficient,limitations};
}

/** Chunk offsets are Unicode code points, identical to PostgreSQL substring. */
export function omnisChunkRanges(text:string,chunkSize=3000,overlap=160):readonly {from:number;to:number;text:string}[]{
 if(chunkSize<256||overlap<0||overlap>=chunkSize)throw Error('OMNIS_INVALID_CHUNK_POLICY');
 const points=Array.from(text),out:{from:number;to:number;text:string}[]=[];
 for(let from=0;from<points.length;from+=chunkSize-overlap){const to=Math.min(points.length,from+chunkSize);out.push({from,to,text:points.slice(from,to).join('')});if(to===points.length)break;}
 return out;
}
