import {describe,it,expect,vi,beforeEach} from 'vitest';
const mocks=vi.hoisted(()=>({from:vi.fn()}));
vi.mock('../../core/services',()=>({supabase:{from:mocks.from},SessionService:class{}}));
import {SupabaseTimelineRepository} from './supabase-timeline.repository';

describe('P0.4 real timeline document-link adapter',()=>{
 beforeEach(()=>vi.clearAllMocks());
 function fixture(){
  const builder={insert:vi.fn().mockReturnThis(),update:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),select:vi.fn().mockReturnThis(),single:vi.fn().mockResolvedValue({data:{id:'event',project_id:'p',title:'Event',document_id:'restored-doc',metadata:{},created_at:'2026-10-15',updated_at:'2026-10-15'},error:null})};
  mocks.from.mockReturnValue(builder);
  return{builder,repo:new SupabaseTimelineRepository({projectChanged:vi.fn()} as never)};
 }
 it('actually sends the restored document association to PostgREST',async()=>{
  const {repo,builder}=fixture();await repo.updateEvent('p','event',{documentId:'restored-doc'});
  expect(builder.update).toHaveBeenCalledWith({document_id:'restored-doc'});
  expect(builder.eq).toHaveBeenCalledWith('project_id','p');
 });
 it('allows explicit unlinking without resetting fields omitted by the caller',async()=>{
  const {repo,builder}=fixture();await repo.updateEvent('p','event',{documentId:null});
  expect(builder.update).toHaveBeenCalledWith({document_id:null});
 });
 it('does not silently clear a document link during a title-only update',async()=>{
  const {repo,builder}=fixture();await repo.updateEvent('p','event',{title:'Renamed'});
  expect(builder.update).toHaveBeenCalledWith({title:'Renamed'});
 });
 it('preserves restored flashback metadata instead of overriding it with CANONICAL',async()=>{
  const {repo,builder}=fixture(),metadata={sceneType:'FLASHBACK',nested:{keep:'終'}};
  await repo.createEvent('p',{title:'Flashback',description:'',displayDate:'',sortValue:null,durationValue:null,durationUnit:'',importance:'NORMAL',locationEntityId:null,metadata});
  expect(builder.insert).toHaveBeenCalledWith(expect.objectContaining({metadata,sort_value:null}));
 });
 it('keeps the existing canonical default for new events without annotations',async()=>{
  const {repo,builder}=fixture();
  await repo.createEvent('p',{title:'New',description:'',displayDate:'',sortValue:null,durationValue:null,durationUnit:'',importance:'NORMAL',locationEntityId:null});
  expect(builder.insert).toHaveBeenCalledWith(expect.objectContaining({metadata:{narrativeMode:'CANONICAL'}}));
 });
});
