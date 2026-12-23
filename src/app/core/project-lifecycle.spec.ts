import {afterEach,describe,expect,it,vi} from 'vitest';
import {ProjectRepository,mapProject,supabase,ProjectRow} from './services';
vi.mock('../../environments/environment',()=>({environment:{production:false,supabaseUrl:'https://fixture.supabase.co',supabaseAnonKey:'public-fixture'}}));
afterEach(()=>vi.restoreAllMocks());
function setup(){
 const invalidation={projectLibraryChanged:vi.fn()},library={markProjectDeleted:vi.fn().mockResolvedValue(undefined),get:vi.fn().mockResolvedValue(null),put:vi.fn().mockResolvedValue(undefined)};
 const storage={removeMany:vi.fn().mockResolvedValue([])},session={user:()=>({id:'owner'})};
 const repo=new ProjectRepository({} as never,invalidation as never,storage as never,library as never,session as never);
 vi.spyOn(supabase,'from').mockReturnValue({select:()=>({eq:async()=>({data:[],error:null})})} as never);
 const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:null,error:null} as never);
 return {repo,invalidation,library,storage,rpc};
}
describe('project lifecycle durability',()=>{
 it('invalidates and fences locally after server ACK even when media cleanup throws',async()=>{
  const {repo,invalidation,library,storage}=setup();storage.removeMany.mockRejectedValue(Error('R2 unavailable'));
  await expect(repo.deleteForever('project')).resolves.toBeUndefined();
  expect(invalidation.projectLibraryChanged).toHaveBeenCalledWith('project');
  expect(library.markProjectDeleted).toHaveBeenCalledWith('owner','project');
 });
 it('does not remove local copies or change the view before a server ACK',async()=>{
  const {repo,invalidation,library,storage,rpc}=setup();rpc.mockResolvedValue({data:null,error:{code:'PT409'}} as never);
  await expect(repo.deleteForever('project')).rejects.toMatchObject({code:'PT409'});
  expect(invalidation.projectLibraryChanged).not.toHaveBeenCalled();expect(library.markProjectDeleted).not.toHaveBeenCalled();expect(storage.removeMany).not.toHaveBeenCalled();
 });
 it('keeps a confirmed deletion successful and fenced when the disposable cache fails',async()=>{
  const {repo,library,invalidation}=setup();library.markProjectDeleted.mockRejectedValue(Error('IndexedDB unavailable'));
  await expect(repo.deleteForever('project','2026-10-16T15:00:00.123456+00:00')).resolves.toBeUndefined();
  expect(invalidation.projectLibraryChanged).toHaveBeenCalledWith('project');
  await expect(repo.get('project')).rejects.toMatchObject({code:'PT404'});
 });
 it('does not accept a lifecycle response after an account switch',async()=>{
  const {repo,rpc,library}=setup();let user='owner';
  (repo as unknown as {session:unknown}).session={user:()=>({id:user})};
  rpc.mockImplementation(async()=>{user='another';return {data:{state:'DELETED'},error:null} as never;});
  await expect(repo.lifecycle('project')).rejects.toThrow('La cuenta cambió');
  expect(library.markProjectDeleted).not.toHaveBeenCalled();
 });
 it('keeps existing-project sync compatible before the additive RPC is deployed',async()=>{
  const {repo,rpc,library}=setup();const revision='2026-10-16T15:00:00.123456+00:00';
  rpc.mockResolvedValue({data:null,error:{code:'PGRST202'}} as never);
  vi.mocked(supabase.from).mockReturnValue({select:()=>({eq:()=>({maybeSingle:async()=>({data:{status:'ACTIVE',updated_at:revision},error:null})})})} as never);
  await expect(repo.lifecycle('project')).resolves.toEqual({state:'ACTIVE',revision});
  expect(library.markProjectDeleted).not.toHaveBeenCalled();
 });
 it('does not downgrade a real Auth error to a legacy query',async()=>{
  const {repo,rpc}=setup();rpc.mockResolvedValue({data:null,error:{code:'PT401'}} as never);
  await expect(repo.lifecycle('project')).rejects.toMatchObject({code:'PT401'});
  expect(supabase.from).not.toHaveBeenCalled();
 });
 it('never retries a checked deletion with the unsafe legacy signature',async()=>{
  const {repo,rpc,library}=setup();const revision='2026-10-16T15:00:00.123456+00:00';
  rpc.mockResolvedValue({data:null,error:{code:'PGRST202'}} as never);
  await expect(repo.deleteForever('project',revision)).rejects.toMatchObject({code:'PGRST202'});
  expect(rpc).toHaveBeenCalledExactlyOnceWith('delete_project_forever',{target_project_id:'project',confirmation:'ELIMINAR PROYECTO',expected_updated_at:revision});
  expect(library.markProjectDeleted).not.toHaveBeenCalled();
 });
 it('preserves exact server timestamp precision for checked mutations',()=>{
  const revision='2026-10-16T15:00:00.123456+00:00';
  expect(mapProject({created_at:revision,updated_at:revision,project_type:'BOOK',config:{},secondary_genres:[]} as unknown as ProjectRow)).toHaveProperty('revisionToken',revision);
 });
});
