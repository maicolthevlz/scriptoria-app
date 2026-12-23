import {beforeEach,describe,expect,it,vi} from 'vitest';
import {buildHealthReport} from './project-health.aggregation';
const fixture=vi.hoisted(()=>({queries:[] as {table:string;filters:unknown[][]}[],failReviews:false}));
vi.mock('../../core/services',()=>({supabase:{from(table:string){
 const entry={table,filters:[] as unknown[][]};fixture.queries.push(entry);
 const query:unknown=new Proxy({}, {get:(_target,key)=>{
  if(key==='throwOnError')return async()=>{
   if(table==='narrative_review_findings'||table==='document_review_findings'&&fixture.failReviews)throw Error('Review query unavailable');
   return {data:[],count:table==='document_review_findings'?3:0};
  };
  return (...args:unknown[])=>{entry.filters.push([String(key),...args]);return query;};
 }});return query;
}}}));
beforeEach(()=>{fixture.queries=[];fixture.failReviews=false;});
describe('project health uses the versioned findings schema',()=>{
 it('uses the real historical/current table without fabricating a parallel family',async()=>{
  const result=await buildHealthReport('project',{});
  expect(fixture.queries.some(q=>q.table==='narrative_review_findings')).toBe(false);
  expect(result.partial).toBe(false);expect(result.signals.find(s=>s.id==='unresolved-findings')?.count).toBe(3);
 });
 it('keeps project isolation and the OPEN/LATER lifecycle filter',async()=>{
  await buildHealthReport('project',{});const q=fixture.queries.find(q=>q.table==='document_review_findings');
  expect(q?.filters).toContainEqual(['eq','project_id','project']);expect(q?.filters).toContainEqual(['in','status',['OPEN','LATER']]);
 });
 it('still reports partial coverage if the genuine table query fails',async()=>{
  fixture.failReviews=true;expect((await buildHealthReport('project',{})).partial).toBe(true);
 });
});
