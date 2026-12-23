import { describe, expect, it } from 'vitest';
import { EMPTY_DRAFT, FORMAT_DEFINITIONS, ProjectDraft, ProjectModule } from '../../shared/models';
import { selectedWorkspaceSeeds, templateForFormatKey } from './project-template.catalog';
import { resolveEditorExperience } from '../writing-engine/editor-experience.models';
import { workspaceModuleDestination, workspaceNavigation } from '../../shared/shell/shell-navigation';

const draft = (formatKey: ProjectDraft['formatKey'], patch: Partial<ProjectDraft> = {}): ProjectDraft => ({...EMPTY_DRAFT,formatKey,projectType:'CUSTOM',templateMode:'RECOMMENDED_TEMPLATE',...patch});
const module = (key: string, patch: Partial<ProjectModule> = {}): ProjectModule => ({id:key,projectId:'p',key,name:key,icon:'BookText',position:0,description:null,color:'#526CA8',viewMode:'LIST',cardSize:'SMALL',isHidden:false,isFavorite:false,isCustom:false,templateKey:key,entityTypeId:null,isEnabled:true,config:{},createdAt:new Date(),updatedAt:new Date(),...patch});

describe('modular workspace contract', () => {
  it('keeps a song lightweight and preserves its musical fields', () => {
    const keys = selectedWorkspaceSeeds(draft('SONG_LYRICS')).map(seed => seed.module_key);
    expect(keys).toEqual(['SONGS','NOTES','IDEAS','REFERENCES']);
    expect(keys).not.toContain('WORLDBUILDING');
    expect(keys).not.toContain('GALLERY');
  });
  it('recommends a complete novel without forcing its recommendations', () => {
    expect(selectedWorkspaceSeeds(draft('NOVEL')).map(seed=>seed.module_key)).toEqual(expect.arrayContaining(['CHAPTERS','SCENES','CHARACTERS','TIMELINE','RELATIONSHIPS','CONTINUITY','WORLDBUILDING']));
    expect(selectedWorkspaceSeeds(draft('NOVEL',{selectedOptionalModules:['NOTES'],moduleSelectionCustomized:true})).map(seed=>seed.module_key)).toEqual(['NOTES']);
  });
  it('includes sequential art and media for manga', () => {
    expect(selectedWorkspaceSeeds(draft('MANGA')).map(seed=>seed.module_key)).toEqual(expect.arrayContaining(['MANGA','GALLERY','CHARACTERS','TIMELINE']));
  });
  it('gives a podcast audio/production without worldbuilding or image gallery', () => {
    const keys = selectedWorkspaceSeeds(draft('PODCAST')).map(seed=>seed.module_key);
    expect(keys).toEqual(expect.arrayContaining(['EPISODES','SEGMENTS','AUDIO','PRODUCTION']));
    expect(keys).not.toContain('WORLDBUILDING');
    expect(keys).not.toContain('GALLERY');
  });
  it('distinguishes an intentionally empty selection from an old draft', () => {
    expect(selectedWorkspaceSeeds(draft('NOVEL',{moduleSelectionCustomized:true}))).toEqual([]);
    expect(selectedWorkspaceSeeds(draft('NOVEL'))).toHaveLength(templateForFormatKey('NOVEL').modules.length);
    expect(selectedWorkspaceSeeds(draft('NOVEL',{templateMode:'EMPTY_PROJECT'}))).toEqual([]);
  });
  it('honors explicitly chosen modules in an otherwise empty project', () => {
    expect(selectedWorkspaceSeeds(draft('NOVEL',{templateMode:'EMPTY_PROJECT',moduleSelectionCustomized:true,selectedOptionalModules:['NOTES','AUDIO','NOTES']})).map(seed=>seed.module_key)).toEqual(['NOTES','AUDIO']);
  });
  it('rejects unavailable/prototype keys before the RPC', () => {
    for (const key of ['constructor','__proto__','GHOST_MODULE','CUSTOM_EMPTY']) expect(()=>selectedWorkspaceSeeds(draft('NOVEL',{selectedOptionalModules:[key]}))).toThrow('Sección no disponible');
  });
  it('lets every format use an explicit editor with its legacy default intact', () => {
    for (const format of FORMAT_DEFINITIONS) {
      expect(resolveEditorExperience({formatKey:format.key,editorExperience:'ESSAY'}).key).toBe('ESSAY');
      expect(resolveEditorExperience({formatKey:format.key,editorExperience:'constructor'}).key).not.toBe('constructor');
    }
  });
  it('hides navigation, not stored modules or their content', () => {
    const modules = [module('GALLERY'),module('CONTINUITY',{isHidden:true})];
    const before = structuredClone(modules);
    expect(workspaceNavigation(modules).some(item=>item.key==='media')).toBe(true);
    expect(workspaceNavigation(modules).some(item=>item.key==='continuidad')).toBe(false);
    expect(modules).toEqual(before);
    expect(workspaceNavigation([]).some(item=>item.key==='documents')).toBe(true);
  });
  it('keeps custom references in their dynamic module, not the image gallery', () => {
    expect(workspaceModuleDestination(module('my-refs',{templateKey:'REFERENCES',isCustom:true,entityTypeId:'t'})).route).toEqual(['modules','my-refs','entities']);
  });
  it('preserves order and custom identity across serialized reopening', () => {
    const modules = [module('CUSTOM_A',{isCustom:true,entityTypeId:'t',name:'Mi taller',position:2,config:{category:'Producción',narrativeIntegration:'UNINTEGRATED'}}),module('AUDIO',{position:1})];
    const reopened = JSON.parse(JSON.stringify(modules)) as ProjectModule[];
    expect(workspaceNavigation(reopened).slice(2,4).map(item=>item.label)).toEqual(['AUDIO','Mi taller']);
    expect(reopened[0].config['narrativeIntegration']).toBe('UNINTEGRATED');
  });
  it('routes native document modules with the persisted document type', () => {
    expect(workspaceModuleDestination(module('ACTS')).queryParams).toEqual({view:'ACT'});
    expect(workspaceModuleDestination(module('POEMS')).queryParams).toEqual({view:'NOTE'});
    expect(workspaceModuleDestination(module('EPISODES')).queryParams).toEqual({view:'CHAPTER'});
  });
});
