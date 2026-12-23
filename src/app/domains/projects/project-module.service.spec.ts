import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectRepository } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { FieldDefinitionRepository } from '../../data/repositories/field-definition.repository';
import { ProjectModuleDataRepository } from '../../data/repositories/project-module-data.repository';
import { ProjectWorkspaceStateService } from '../../shared/layout/project-workspace-state.service';
import { Project, ProjectModule } from '../../shared/models';
import { ProjectModuleService } from './project-module.service';

const project = {
  id: 'project-id',
  title: 'Proyecto',
} as Project;

const moduleRecord = (changes: Partial<ProjectModule> = {}): ProjectModule => ({
  id: 'module-id',
  projectId: project.id,
  key: 'NOTES',
  name: 'Notas',
  icon: 'NotebookPen',
  position: 0,
  description: 'Notas del proyecto',
  color: '#68758A',
  viewMode: 'LIST',
  cardSize: 'SMALL',
  isHidden: false,
  isFavorite: false,
  isCustom: false,
  templateKey: 'NOTES',
  entityTypeId: 'entity-type-id',
  isEnabled: true,
  config: {},
  createdAt: new Date('2026-07-25T00:00:00Z'),
  updatedAt: new Date('2026-07-25T00:00:00Z'),
  ...changes,
});

function setup(modules: ProjectModule[] = []) {
  const projects = {
    get: vi.fn().mockResolvedValue({ project, modules }),
  } as unknown as ProjectRepository;
  const entities = {
    listTypes: vi.fn(),
  } as unknown as EntityRepository;
  const fields = {} as FieldDefinitionRepository;
  const moduleData = {createCustomModule:vi.fn()} as unknown as ProjectModuleDataRepository;
  const workspaceState = {
    notifyModulesChanged: vi.fn(),
  } as unknown as ProjectWorkspaceStateService;
  const service = new ProjectModuleService(projects, entities, fields, moduleData, workspaceState);
  return { service, projects, entities, workspaceState, moduleData };
}

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('ProjectModuleService library flow', () => {
  it('creates Notes through the editable entity template path', async () => {
    const { service } = setup();
    const created = moduleRecord({ isCustom: true });
    const create = vi.spyOn(service, 'createFromEditableTemplate').mockResolvedValue(created);

    await expect(service.addFromLibrary(project.id, 'NOTES')).resolves.toBe(created);
    expect(create).toHaveBeenCalledWith(project.id, 'NOTES');
  });

  it('does not install a second copy of an existing template', async () => {
    const existing = moduleRecord({ key: 'MY_NOTES', templateKey: 'NOTES' });
    const { service } = setup([existing]);
    const create = vi.spyOn(service, 'createFromEditableTemplate');

    await expect(service.addFromLibrary(project.id, 'NOTES')).rejects.toThrow(
      'ya forma parte del proyecto',
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('leaves already-bound dynamic modules untouched', async () => {
    const existing = moduleRecord();
    const { service, entities, workspaceState } = setup([existing]);

    const result = await service.ensureRuntimeModules(project.id, [existing]);

    expect(result).toEqual([existing]);
    expect(entities.listTypes).not.toHaveBeenCalled();
    expect(workspaceState.notifyModulesChanged).not.toHaveBeenCalled();
  });

  it('persists custom name/icon/category through the existing atomic module RPC',async()=>{
    const created=moduleRecord({isCustom:true,config:{category:'Producción',narrativeIntegration:'UNINTEGRATED'}});
    const {service,moduleData}=setup([created]);
    vi.mocked(moduleData.createCustomModule).mockResolvedValue(created.id);
    await service.createCustom(project.id,{name:'Mi estudio',singularName:'Apunte',description:'Decisiones de producción',icon:'Mic',color:'#123456',category:'Producción',viewMode:'LIST',cardSize:'SMALL',fields:[]});
    expect(moduleData.createCustomModule).toHaveBeenCalledWith(project.id,expect.objectContaining({display_name:'Mi estudio',icon:'Mic',config:expect.objectContaining({category:'Producción',narrativeIntegration:'UNINTEGRATED'})}),[]);
  });

  it('opens cached legacy modules offline without repairing or loading entity types',async()=>{
    vi.stubGlobal('navigator',{onLine:false});
    const pending=moduleRecord({entityTypeId:null});
    const {service,entities,workspaceState}=setup([pending]);
    expect(await service.ensureRuntimeModules(project.id,[pending])).toEqual([pending]);
    expect(entities.listTypes).not.toHaveBeenCalled();expect(workspaceState.notifyModulesChanged).not.toHaveBeenCalled();
  });

  it('restores recommendations from the real format, including lyric formats',async()=>{
    const songs=moduleRecord({key:'SONGS',templateKey:'SONGS'});
    const {service,projects}=setup([songs]);
    const current={...project,formatKey:'SONG_LYRICS' as const,templateId:'CUSTOM_EMPTY',projectType:'CUSTOM' as const,editorExperience:'ESSAY' as const};
    const apply=vi.spyOn(service,'applyTemplate').mockResolvedValue([songs]);
    Object.assign(projects,{updateModule:vi.fn(async (_p,_id,patch)=>({...songs,...patch})),reorderModules:vi.fn().mockResolvedValue([songs])});
    await service.restoreDefault(current,[songs]);
    expect(apply).toHaveBeenCalledWith(current,[songs],'SONG_LYRICS');
    expect(current.editorExperience).toBe('ESSAY');
  });
});
