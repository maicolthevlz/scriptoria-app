import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectRepository, ProjectRow, SessionService, mapProject, supabase } from './services';
import { ClientReadCacheService } from './client-read-cache.service';
import { ProjectReadInvalidationService } from '../data/project-read-invalidation.service';
import { OfflineLibraryStore } from '../domains/offline/offline-library.store';
import { MediaStoragePort } from '../domains/media/media-storage.port';
import { EMPTY_DRAFT, FORMAT_DEFINITIONS, ProjectModule } from '../shared/models';
import { FORMAT_EDITOR_EXPERIENCES } from '../domains/writing-engine/editor-experience.models';

vi.mock('../../environments/environment', () => ({environment:{production:false,supabaseUrl:'https://fixture.supabase.co',supabaseAnonKey:'test-public-key'}}));

const row = (config: Record<string,unknown> = {}, revision = 'r1'): ProjectRow => ({
  id:'project',user_id:'author',title:'Obra',description:null,project_type:'BOOK',primary_genre:null,secondary_genres:[],custom_genre:null,
  template_mode:'RECOMMENDED_TEMPLATE',template_id:'NOVEL',cover_config:null,cover_media_id:null,representative_media_id:null,
  primary_color:'#123456',icon:'BookText',tagline:null,status:'ACTIVE',progress:0,is_favorite:false,last_opened_at:null,writing_locale:'es-CO',
  config,created_at:'2026-10-11T00:00:00Z',updated_at:revision,
});

function setup() {
  let owner = 'author';
  const workspace = {project:mapProject(row({formatKey:'NOVEL',editorExperience:'NOVEL',scope:'INDIVIDUAL'})),modules:[] as ProjectModule[]};
  const disk = {get:vi.fn(async (userId:string)=>userId==='author'?{payload:workspace}:null),put:vi.fn(async (entries:{payload:typeof workspace}[])=>{Object.assign(workspace,entries[0].payload);})};
  const session = {user:()=>({id:owner})};
  const invalidation = {projectLibraryChanged:vi.fn(),projectChanged:vi.fn()};
  const cache = {getOrLoad:vi.fn()};
  const repo = new ProjectRepository(cache as unknown as ClientReadCacheService,invalidation as unknown as ProjectReadInvalidationService,{} as MediaStoragePort,disk as unknown as OfflineLibraryStore,session as unknown as SessionService);
  return {repo,disk,workspace,invalidation,cache,setOwner:(value:string)=>{owner=value;}};
}

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('real workspace repository paths (mocked transport, no remote writes)',()=>{
  it.each(FORMAT_DEFINITIONS)('persists the recommended editor for $key and restores it from the real DTO',async format=>{
    const {repo}=setup();const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:'project',error:null} as never);
    await repo.create('author',{...EMPTY_DRAFT,title:'Obra',creationKey:crypto.randomUUID(),projectType:format.projectType,formatKey:format.key,templateMode:'RECOMMENDED_TEMPLATE'});
    const data=(rpc.mock.calls[0][1] as {project_data:{config:Record<string,unknown>}}).project_data;
    const expected=FORMAT_EDITOR_EXPERIENCES[format.key].defaultEditorExperience;
    expect(data.config['editorExperience']).toBe(expected);
    expect(mapProject({...row(data.config),project_type:format.projectType,template_id:format.key}).editorExperience).toBe(expected);
  });
  it('creates selected modules and the independent editor in the existing atomic RPC',async()=>{
    const {repo}=setup();
    const rpc=vi.spyOn(supabase,'rpc').mockResolvedValue({data:'project',error:null} as never);
    await repo.create('author',{...EMPTY_DRAFT,title:'Canción',creationKey:crypto.randomUUID(),projectType:'CUSTOM',formatKey:'SONG_LYRICS',editorExperience:'POETRY',templateMode:'RECOMMENDED_TEMPLATE',scope:'COLLECTION',moduleSelectionCustomized:true,selectedOptionalModules:['SONGS','REFERENCES']});
    expect(rpc).toHaveBeenCalledWith('create_project_with_modules',expect.objectContaining({project_data:expect.objectContaining({config:expect.objectContaining({formatKey:'SONG_LYRICS',editorExperience:'POETRY',scope:'COLLECTION'})}),modules_data:expect.arrayContaining([expect.objectContaining({module_key:'SONGS'}),expect.objectContaining({module_key:'REFERENCES'})])}));
    expect((rpc.mock.calls[0][1] as {modules_data:unknown[]}).modules_data).toHaveLength(2);
  });
  it('saves editor/format/scope without writing documents, history, integrations or sibling config',async()=>{
    const {repo,workspace}=setup();
    let config:Record<string,unknown>={formatKey:'NOVEL',editorExperience:'NOVEL',DNA:{keep:true},provider:'keep'};
    const updates:Record<string,unknown>[]=[];
    const from=vi.spyOn(supabase,'from').mockImplementation((table:string)=>{
      expect(table).toBe('projects');
      let mutation:Record<string,unknown>|null=null;
      const chain={select:vi.fn(()=>chain),eq:vi.fn(()=>chain),update:vi.fn((payload:Record<string,unknown>)=>{mutation=payload;updates.push(payload);return chain;}),single:vi.fn(async()=>({data:{config,updated_at:'r1'},error:null})),maybeSingle:vi.fn(async()=>{config=mutation?.['config'] as Record<string,unknown>;return {data:row(config),error:null};})};
      return chain as never;
    });
    const saved=await repo.update('project',{formatKey:'POEM',editorExperience:'LYRICS',scope:'COLLECTION'});
    expect(saved.editorExperience).toBe('LYRICS');
    expect(saved.scope).toBe('COLLECTION');
    expect(updates[0]['config']).toEqual(expect.objectContaining({DNA:{keep:true},provider:'keep',formatKey:'POEM',editorExperience:'LYRICS',writingProfile:'LYRICS',scope:'COLLECTION'}));
    expect(workspace.project.editorExperience).toBe('LYRICS');
    expect(from.mock.calls.every(call=>call[0]==='projects')).toBe(true);
  });
  it('retries a concurrent config write against the newer revision instead of overwriting it',async()=>{
    const {repo}=setup();
    let attempts=0;
    const mutations:Record<string,unknown>[]=[];
    const revisions:string[]=[];
    vi.spyOn(supabase,'from').mockImplementation(()=>{
      let mutation:Record<string,unknown>={};
      const chain={select:()=>chain,eq:(key:string,value:string)=>{if(key==='updated_at')revisions.push(value);return chain;},update:(value:Record<string,unknown>)=>{mutation=value;mutations.push(value);return chain;},single:async()=>({data:{config:attempts?{DNA:'newer'}:{DNA:'old'},updated_at:attempts?'r2':'r1'},error:null}),maybeSingle:async()=>({data:++attempts===1?null:row(mutation['config'] as Record<string,unknown>),error:null})};
      return chain as never;
    });
    await repo.update('project',{editorExperience:'ESSAY'});
    expect(revisions).toEqual(['r1','r2']);
    expect(mutations[1]['config']).toEqual(expect.objectContaining({DNA:'newer',editorExperience:'ESSAY'}));
  });
  it('does not report success or update the local copy when persistence fails',async()=>{
    const {repo,disk,invalidation}=setup();
    vi.spyOn(supabase,'from').mockImplementation(()=>{const chain={select:()=>chain,eq:()=>chain,single:async()=>({data:null,error:new Error('offline')})};return chain as never;});
    await expect(repo.update('project',{editorExperience:'ESSAY'})).rejects.toThrow('offline');
    expect(disk.put).not.toHaveBeenCalled();
    expect(invalidation.projectLibraryChanged).not.toHaveBeenCalled();
  });
  it('reopens account-scoped preferences offline without network or source mutations',async()=>{
    const {repo,workspace,cache}=setup();
    vi.stubGlobal('navigator',{onLine:false});
    workspace.project.editorExperience='POETRY';
    const remote=vi.spyOn(supabase,'from');
    expect((await repo.get('project')).project.editorExperience).toBe('POETRY');
    expect(remote).not.toHaveBeenCalled();expect(cache.getOrLoad).not.toHaveBeenCalled();
  });
  it('does not reuse another account’s offline workspace',async()=>{
    const {repo,setOwner,disk,cache}=setup();
    setOwner('another');vi.stubGlobal('navigator',{onLine:false});
    cache.getOrLoad.mockRejectedValue(new Error('unavailable'));
    await expect(repo.get('project')).rejects.toThrow('no está disponible sin conexión');
    expect(cache.getOrLoad).not.toHaveBeenCalled();
    expect(disk.get).toHaveBeenCalledWith('another','PROJECT','project');
  });
  it('refreshes the existing offline copy when reconnecting',async()=>{
    const {repo,cache,disk,workspace}=setup();
    vi.stubGlobal('navigator',{onLine:true});
    const fresh={project:mapProject(row({formatKey:'SONG_LYRICS',editorExperience:'LYRICS',scope:'SERIES'})),modules:[]};
    cache.getOrLoad.mockResolvedValue(fresh);
    expect((await repo.get('project')).project.editorExperience).toBe('LYRICS');
    await Promise.resolve();
    expect(disk.put).toHaveBeenCalled();expect(workspace.project.scope).toBe('SERIES');
  });
});
