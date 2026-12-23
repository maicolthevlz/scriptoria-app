import {describe,it,expect}from 'vitest';
import {createHash}from 'node:crypto';
import {readOmnisCoverage,type OmnisSource}from './omnis.models';
import {omnisChunkRanges,planOmnisQuery,retrieveOmnisContext}from './omnis-retrieval';
import {buildOmnisMemory}from './omnis-memory';
import {readAllOmnisSourcePages}from '../../../data/supabase/omnis-source-pagination';
import {adaptStoryNarrativeSources}from '../story-narrative-units';

const coverage=(n:number,indexed=n)=>readOmnisCoverage({total:n,indexed,pending:n-indexed,processing:0,failed:0,stale:0,chunks:indexed,revision:'synthetic-revision'});
const source=(n:number,text:string,projectId='book-a'):OmnisSource=>({id:`source-${projectId}-${n}`,projectId,documentId:`chapter-${n}`,bookId:projectId,parentId:null,
 title:`Chapter ${n}`,kind:'MANUSCRIPT',version:1,updatedAt:'2026-10-31T00:00:00Z',from:0,to:Array.from(text).length,text,
 sha256:createHash('sha256').update(text).digest('hex'),order:n,score:1,entityIds:['Kiba','Rito'],provenance:'ORIGINAL_TEXT',narrativeMode:'CANONICAL'});
describe('Omnis full corpus retrieval and honest limits',()=>{
 it.each([5,30,100,300,450])('retrieves distant relationship evidence in %i chapters, without recency filtering',n=>{
  const middle=Math.ceil(n/2),candidates=Array.from({length:n},(_,i)=>source(i+1,i===0?'Kiba entregó la brújula a Rito.':i+1===middle?'Kiba creyó que Rito era un traidor.':i+1===n?'Kiba descubrió que Rito lo había salvado.':'La lluvia caía sobre el valle.'));
  const result=retrieveOmnisContext({scope:'WORK',projectIds:['book-a'],coverage:coverage(n),query:'¿Cómo cambió la relación entre Kiba y Rito?',candidates,tokenBudget:3000,maxSources:4});
  expect([1,middle,n].every(i=>result.sources.some(s=>s.order===i))).toBe(true);
  expect(result.omittedSources).toBe(n-result.sources.length);expect(result.coverage.indexed).toBe(n);expect(result.limitations).toContain('CONTEXT_BUDGET_OMISSIONS');
 });
 it('can collect a causal chain spanning ten different chapters',()=>{
  const candidates=Array.from({length:10},(_,i)=>source(i+1,`La pista HELIX del capítulo ${i+1} explica la decisión ${i+2}.`));
  const result=retrieveOmnisContext({scope:'WORK',projectIds:['book-a'],coverage:coverage(10),query:'Por qué cambió HELIX',candidates,tokenBudget:20000,maxSources:16});
  expect(new Set(result.sources.map(s=>s.documentId)).size).toBe(10);expect(result.omittedSources).toBe(0);
 });
 it('indexes the complete long Unicode text and literal offsets beyond the old prefix',()=>{
  const text='🌙 Sendero. '.repeat(5000)+'El secreto está al final.';
  const chunks=omnisChunkRanges(text),points=Array.from(text),covered=new Set<number>();
  for(const c of chunks){expect(points.slice(c.from,c.to).join('')).toBe(c.text);for(let i=c.from;i<c.to;i++)covered.add(i);}
  expect(covered.size).toBe(points.length);expect(chunks.at(-1)?.text).toContain('secreto');
 });
 it('keeps book identities separate and refuses foreign project candidates',()=>{
  const result=retrieveOmnisContext({scope:'UNIVERSE',projectIds:['book-a','book-b'],coverage:coverage(2),query:'Kiba',candidates:[source(1,'Kiba','book-a'),source(1,'Kiba','book-b'),source(1,'PRIVATE','stranger')],tokenBudget:10000});
  expect(result.sources).toHaveLength(2);const memory=buildOmnisMemory(result.sources,'universe');
  expect(memory.filter(m=>m.level==='CHAPTER')).toHaveLength(2);expect(JSON.stringify(memory)).not.toContain('stranger');
 });
 it('does not certify empty or partial indexing as complete',()=>{
  expect(coverage(0).complete).toBe(false);expect(coverage(300,299).percent).toBeLessThan(100);
  expect(()=>readOmnisCoverage({...coverage(5),pending:5})).toThrow();
  const result=retrieveOmnisContext({scope:'WORK',projectIds:['book-a'],coverage:coverage(300,299),query:'Unknown',candidates:[],tokenBudget:100});
  expect(result.sufficient).toBe(false);expect(result.limitations).toContain('INDEX_INCOMPLETE');
 });
 it.each([['¿Por qué murió?','CAUSAL'],['Cuándo aparece','TIMELINE'],['Quién conoce el secreto','KNOWLEDGE'],['Resumen de la obra completa','OVERVIEW']])('plans %s as %s',(q,intent)=>expect(planOmnisQuery(q).intent).toBe(intent));
 it('uses full source manifests beyond 250 documents while preserving legacy bounds',()=>{
  const documents=Array.from({length:450},(_,i)=>({id:`doc-${i}`,projectId:'book-a',documentType:'CHAPTER',status:'DRAFT',position:i,title:'Synthetic',metadata:{}}));
  const payload={projectId:'book-a',documents,totalDocuments:450};
  expect(adaptStoryNarrativeSources(payload,'book-a',[],new Set(),true).coverage.projectedDocuments).toBe(450);
  expect(adaptStoryNarrativeSources(payload,'book-a',[]).coverage.projectedDocuments).toBe(250);
 });
});
describe('resumable source page transport',()=>{
 const doc=(id:string)=>({id,projectId:'book-a'});
 const page=(documents:unknown[],nextCursor:string|null,revision='r',totalDocuments=300)=>({data:{projectId:'book-a',documents,nextCursor,revision,totalDocuments},error:null});
 it('reads all three pages, rather than the first 100 rows',async()=>{
  let i=0;const result=await readAllOmnisSourcePages('book-a',async()=>page(Array.from({length:100},(_,j)=>doc(String(i*100+j))),++i<3?String(i):null));
  expect(result?.totalDocuments).toBe(300);expect((result?.documents as unknown[]).length).toBe(300);
 });
 it.each(['PGRST202','42883'])('only uses rollout fallback for a missing RPC %s',async code=>expect(await readAllOmnisSourcePages('book-a',async()=>({data:null,error:{code}}))).toBeNull());
 it('fails closed when a source changes between pages',async()=>{
  let i=0;await expect(readAllOmnisSourcePages('book-a',async()=>++i===1?page([doc('1')],'1'):page([doc('2')],null,'changed'))).rejects.toThrow('CHANGED');
 });
 it.each(['duplicate','cycle','missing','foreign','network'])('rejects %s pages',async kind=>{
  let i=0;await expect(readAllOmnisSourcePages('book-a',async()=>{i++;if(kind==='network')return{data:null,error:{code:'NETWORK'}};
   if(kind==='missing')return page([],null);if(kind==='foreign')return page([{id:'1',projectId:'foreign'}],null);
   return page([doc(kind==='duplicate'?'same':String(i))],'loop');})).rejects.toThrow();
 });
});
