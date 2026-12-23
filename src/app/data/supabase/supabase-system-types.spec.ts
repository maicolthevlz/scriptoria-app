import {describe,it,expect,vi,afterEach} from 'vitest';
import {SupabaseEntityRepository} from './supabase-entity.repository';
import {supabase} from '../../core/services';
import {MODULE_TEMPLATES} from '../../domains/projects/module-template.catalog';
import type {ProjectReadInvalidationService} from '../project-read-invalidation.service';
afterEach(()=>vi.restoreAllMocks());
describe('all real ENTITY module types can open their project',()=>{
 it.each(MODULE_TEMPLATES.filter(t=>t.engine==='ENTITY'&&t.entityTypeKey))('$key does not fail with Unsupported system type',async template=>{
  const upsert=vi.fn((row:Record<string,unknown>)=>({select:()=>({single:async()=>({data:{id:'fixture',is_enabled:true,position:0,config:{},schema_version:1,...row},error:null})})}));
  vi.spyOn(supabase,'from').mockReturnValue({upsert} as never);
  const repository=new SupabaseEntityRepository({projectChanged:vi.fn()} as unknown as ProjectReadInvalidationService);
  await expect(repository.ensureSystemType('fixture-project',template.entityTypeKey!)).resolves.toMatchObject({typeKey:template.entityTypeKey});
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({type_key:template.entityTypeKey}),{onConflict:'project_id,type_key'});
 });
});
