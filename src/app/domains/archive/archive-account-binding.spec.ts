import {describe,it,expect,vi} from 'vitest';
import {ScriptoriaArchiveService} from './scriptoria-archive.service';
import type {CanonicalProject} from './scriptoria-archive.models';

describe('P0.4 archive ownership binding',()=>{
 function fixture(){
  let owner='A';
  const projects={readConfig:vi.fn().mockResolvedValue({}),create:vi.fn(),mergeConfig:vi.fn()},exporter={loadBundle:vi.fn()},localDrafts={list:vi.fn().mockResolvedValue([])};
  const documents={create:vi.fn(),save:vi.fn()};
  const service=Object.assign(Object.create(ScriptoriaArchiveService.prototype),{projects,exporter,localDrafts,documents,session:{user:()=>({id:owner})}}) as ScriptoriaArchiveService;
  return {service,projects,exporter,localDrafts,documents,switchOwner:()=>{owner='B';}};
 }
 it('rejects an export response obtained under the previous account',async()=>{
  const f=fixture();let finish!:(value:unknown)=>void;
  f.exporter.loadBundle.mockReturnValue(new Promise(resolve=>{finish=resolve;}));
  const building=f.service.buildFor('p');f.switchOwner();finish({});
  await expect(building).rejects.toThrow(/cuenta cambió/);
  expect(f.localDrafts.list).not.toHaveBeenCalled();
 });
 it('does not continue restoration after the account changes during project creation',async()=>{
  const f=fixture();let finish!:(value:string)=>void;
  f.projects.create.mockReturnValue(new Promise(resolve=>{finish=resolve;}));
  const project:CanonicalProject={identity:{title:'Private A',tagline:'',description:'',projectType:'BOOK',primaryGenre:'',secondaryGenres:[],writingLocale:'es-CO'},dna:null,manuscript:[],encyclopedia:[],relationships:[],timeline:[],plot:[],notes:[]};
  const importing=f.service.import(project);f.switchOwner();finish('created-for-A');
  await expect(importing).rejects.toThrow(/cuenta cambió/);
  expect(f.documents.create).not.toHaveBeenCalled();expect(f.projects.mergeConfig).not.toHaveBeenCalled();
 });
 it('fails closed when local drafts cannot be read instead of certifying a remote-only backup',async()=>{
  const f=fixture();f.exporter.loadBundle.mockResolvedValue({});f.localDrafts.list.mockRejectedValue(new Error('IndexedDB unavailable'));
  await expect(f.service.buildFor('p')).rejects.toThrow('IndexedDB unavailable');
 });
 it('reports SDK failures as readable partial restore evidence, not [object Object]',async()=>{
  const f=fixture();f.projects.create.mockResolvedValue('p');f.documents.create.mockRejectedValue({code:'PGRST116',message:'No se pudo enlazar la escena recuperada.'});
  const project:CanonicalProject={identity:{title:'Fixture',tagline:'',description:'',projectType:'BOOK',primaryGenre:'',secondaryGenres:[],writingLocale:'es-CO'},dna:null,
   manuscript:[{key:'d1',parentKey:null,kind:'SCENE',title:'Scene',synopsis:'',text:'keep',contentJson:{},metadata:{},status:'DRAFT',writingStatus:'DRAFT',order:0,wordCount:1,estimatedReadingMinutes:1}],encyclopedia:[],relationships:[],timeline:[],plot:[],notes:[]};
  const report=await f.service.import(project);expect(report.complete).toBe(false);
  expect(report.failures[0]).toMatchObject({stage:'manuscript',key:'d1',reason:'No se pudo enlazar la escena recuperada.'});
 });
});
