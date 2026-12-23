import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseAccountDataRepository } from './supabase-account-data.repository';

const mock = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../core/services', () => ({ supabase: mock, SessionService: class {} }));

describe('account storage deletion boundary', () => {
  let owner: string;
  let rows: Record<string, Record<string, unknown>[]>;
  const media = { removeMany: vi.fn(async () => [] as string[]) };
  const premium = { remove: vi.fn(async (_id: string) => undefined) };
  const profile = { remove: vi.fn(async () => true) };
  const repository = () => new SupabaseAccountDataRepository(media as never, premium as never,
    profile as never, { user: () => ({ id: owner }) } as never);

  beforeEach(() => {
    vi.clearAllMocks();
    owner = 'a';
    rows = { media_assets: [{ id: 'm', storage_provider: 'R2', object_key: 'a/private' }],
      project_files: [{ id: 'f', status: 'AVAILABLE' }, { id: 'pending', status: 'PENDING' }, { id: 'gone', status: 'DELETED' }],
      profiles: [{ id: 'a', avatar_object_key: 'a/avatar' }] };
    mock.from.mockImplementation((table: string) => {
      const query = {
        select: () => query, eq: () => query, neq: () => query,
        range: async () => ({ data: rows[table], error: null }),
        maybeSingle: async () => ({ data: rows[table]?.[0] ?? null, error: null }),
      };
      return query;
    });
    media.removeMany.mockResolvedValue([]);
    premium.remove.mockResolvedValue(undefined);
    profile.remove.mockResolvedValue(true);
  });

  it('includes media, Premium files and avatar using logical IDs, never R2 keys', async () => {
    const repo = repository();
    const objects = await repo.listOwnedStorageObjects();
    expect(objects.map(o => o.locator)).toEqual(['m', 'f', 'pending', 'a']);
    expect(objects.every(o => o.ownerId === 'a')).toBe(true);
    await repo.removeStoredObjects(objects);
    expect(premium.remove.mock.calls.map(c => c[0])).toEqual(['f', 'pending']);
    expect(profile.remove).toHaveBeenCalledOnce();
    expect(media.removeMany.mock.calls[0]).toEqual([[{ id: 'm', provider: 'R2', storagePath: null, objectKey: null }]]);
  });

  it('fails closed on unknown media locator instead of silently omitting it', async () => {
    rows['media_assets'] = [{ id: 'broken' }];
    await expect(repository().listOwnedStorageObjects()).rejects.toThrow();
  });

  it('propagates failed direct legacy storage cleanup without deleting the account', async () => {
    const repo = repository(), objects = await repo.listOwnedStorageObjects();
    premium.remove.mockRejectedValueOnce(new Error('R2 unavailable'));
    await expect(repo.removeStoredObjects(objects)).rejects.toThrow('R2 unavailable');
    expect(profile.remove).not.toHaveBeenCalled();
    profile.remove.mockResolvedValueOnce(false);
    await expect(repo.removeStoredObjects(objects)).rejects.toThrow('avatar');
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it('does not delete the new account avatar after account switching', async () => {
    const repo = repository(), objects = await repo.listOwnedStorageObjects();
    owner = 'b';
    await expect(repo.removeStoredObjects(objects)).rejects.toThrow('cuenta');
    expect(media.removeMany).not.toHaveBeenCalled();
    expect(profile.remove).not.toHaveBeenCalled();
  });

  it('stops the remaining operations when account switches during removal', async () => {
    const repo = repository(), objects = await repo.listOwnedStorageObjects();
    media.removeMany.mockImplementationOnce(async () => { owner = 'b'; return []; });
    await expect(repo.removeStoredObjects(objects)).rejects.toThrow('cuenta');
    expect(premium.remove).not.toHaveBeenCalled();
  });

  it('paginates past 1,000 records with bounded section fan-out',async()=>{
    let active=0,maximum=0;
    mock.rpc.mockImplementation(async(_name:string,args:{section_key:string;page_offset:number})=>{
      maximum=Math.max(maximum,++active);await Promise.resolve();active--;
      const total=args.section_key==='documents'?1007:0;
      return {data:{section:args.section_key,rows:Array.from({length:Math.min(200,Math.max(0,total-args.page_offset))},(_,i)=>({id:args.page_offset+i})),hasMore:args.page_offset+200<total},error:null};
    });
    const result=await repository().loadExportData('a');
    expect(result.coverage).toBe('DATABASE_CATALOG');expect(result.content['documents']).toHaveLength(1007);
    expect(new Set((result.content['documents'] as {id:number}[]).map(x=>x.id)).size).toBe(1007);
    expect(maximum).toBeLessThanOrEqual(4);expect(mock.from).not.toHaveBeenCalled();
  });
  it('rejects invalid partial pages instead of downloading a false complete export',async()=>{
    mock.rpc.mockResolvedValue({data:{section:'profiles',rows:[],hasMore:true},error:null});
    await expect(repository().loadExportData('a')).rejects.toThrow('página');expect(mock.from).not.toHaveBeenCalled();
  });
  it('does not downgrade auth/network errors to an old export',async()=>{
    mock.rpc.mockResolvedValue({data:null,error:{code:'42501'}});
    await expect(repository().loadExportData('a')).rejects.toEqual({code:'42501'});expect(mock.from).not.toHaveBeenCalled();
  });
  it('rejects an account switch during export',async()=>{
    mock.rpc.mockImplementationOnce(async()=>{owner='b';return {data:{section:'profiles',rows:[],hasMore:false},error:null};});
    await expect(repository().loadExportData('a')).rejects.toThrow('cuenta');
  });
  it('labels only a missing new RPC as legacy partial and excludes foreign projects',async()=>{
    mock.rpc.mockResolvedValue({data:null,error:{code:'PGRST202'}});
    rows['projects']=[{id:'own',user_id:'a'},{id:'foreign',user_id:'b'}];
    rows['documents']=[{id:'d',project_id:'own'},{id:'other',project_id:'foreign'}];
    const result=await repository().loadExportData('a');
    expect(result.coverage).toBe('LEGACY_PARTIAL');expect(result.projects).toHaveLength(1);expect(result.content['documents']).toEqual([{id:'d',project_id:'own'}]);
  });
  it('requires the hardened account RPC without an unsafe legacy retry',async()=>{
    mock.rpc.mockResolvedValue({data:null,error:{code:'PGRST202'}});
    await expect(repository().deleteOwnAccount('ELIMINAR MI CUENTA')).rejects.toThrow('actualizar');
    expect(mock.rpc).toHaveBeenCalledExactlyOnceWith('delete_my_account_v2',{confirmation_text:'ELIMINAR MI CUENTA'});
    expect(media.removeMany).not.toHaveBeenCalled();
  });
});
