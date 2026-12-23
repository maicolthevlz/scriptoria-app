import{describe,it,expect}from'vitest';
import{searchOmnisLocal}from'./omnis-local';
import type{OfflineRecord}from'../../offline/offline.models';
const record=(patch:Partial<OfflineRecord>={}):OfflineRecord=>({localId:'local-1',projectId:'book',userId:'A',remoteId:'doc-1',kind:'CHAPTER',title:'Fiction',payload:{content:'La clave CELESTE está en la torre.'},baseVersion:1,serverUpdatedAt:null,syncState:'LOCAL',lastError:null,updatedAt:'2026-10-31T00:00:00Z',...patch});
describe('Omnis local evidence without network or persistence mutations',()=>{
 it('searches unsynchronized drafts and labels remote coverage unknown',async()=>{
  const original=record(),before=JSON.stringify(original),result=await searchOmnisLocal([original],'A','book','CELESTE');
  expect(result.sources[0]?.text).toContain('CELESTE');expect(result.coverage.complete).toBe(false);expect(result.limitations).toContain('REMOTE_COVERAGE_UNKNOWN');expect(JSON.stringify(original)).toBe(before);
 });
 it('excludes other accounts, projects and deleted records',async()=>{
  const result=await searchOmnisLocal([record({userId:'B'}),record({projectId:'foreign'}),record({payload:{content:'CELESTE',deleted:true}})],'A','book','CELESTE');expect(result.sources).toHaveLength(0);
 });
 it('uses the newest local revision and preserves the literal Unicode excerpt',async()=>{
  const latest=record({localId:'local-2',payload:{content:'🌙 RETCON nuevo'},updatedAt:'2026-10-31T01:00:00Z'});
  const result=await searchOmnisLocal([record(),latest],'A','book','RETCON');expect(result.sources).toHaveLength(1);expect(result.sources[0].to).toBe(Array.from('🌙 RETCON nuevo').length);
 });
 it('cancels if the account or route changes during a read',async()=>await expect(searchOmnisLocal([record()],'A','book','CELESTE',()=>false)).rejects.toThrow('CANCELLED'));
});
