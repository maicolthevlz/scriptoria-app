import '@angular/compiler';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {signal} from '@angular/core';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {},Platform:class {}}));
import {ProjectsHomePage} from '../../domains/projects/projects-home.page';
import {DocumentsPage} from '../../domains/documents/documents.page';

function projects(){
 const repository={duplicate:vi.fn(),setStatus:vi.fn(),deleteForever:vi.fn()};
 const component=Object.assign(Object.create(ProjectsHomePage.prototype),{
  repository,actionBusy:signal(false),actionError:signal(''),closeMenu:vi.fn(),load:vi.fn(async()=>{}),
  projects:signal([]),router:{navigate:vi.fn(async()=>true)},
 });return {component,repository};
}
afterEach(()=>vi.unstubAllGlobals());
describe('critical project actions are recoverable and single-flight',()=>{
 it('does not duplicate a project twice while the first action is pending',async()=>{
  const {component,repository}=projects();let resolve!:(id:string)=>void;
  repository.duplicate.mockReturnValue(new Promise<string>(r=>resolve=r));
  const first=component.duplicateProject('project');await component.duplicateProject('project');
  expect(repository.duplicate).toHaveBeenCalledTimes(1);expect(component.actionBusy()).toBe(true);
  resolve('copy');await first;expect(component.actionBusy()).toBe(false);
 });
 it('releases the action guard after failure so the user can retry',async()=>{
  const {component,repository}=projects();repository.setStatus.mockRejectedValue(new Error('Temporary error'));
  await component.archiveProject('project');expect(component.actionBusy()).toBe(false);
  expect(component.actionError()).toBeTruthy();await component.archiveProject('project');expect(repository.setStatus).toHaveBeenCalledTimes(2);
 });
 it('cancelling trash never writes',async()=>{
  const {component,repository}=projects();vi.stubGlobal('confirm',vi.fn(()=>false));
  await component.trashProject({id:'project',title:'My work'});expect(repository.setStatus).not.toHaveBeenCalled();expect(component.actionBusy()).toBe(false);
 });
 it('permanent deletion requires the exact confirmation phrase',async()=>{
  const {component,repository}=projects();vi.stubGlobal('prompt',vi.fn(()=>null));
  await component.deleteForeverProject({id:'project',title:'My work'});expect(repository.deleteForever).not.toHaveBeenCalled();
 });
 it('cannot discard the chapter form while its write is in progress',()=>{
  const reset=vi.fn(),creating=signal(true);
  const component=Object.assign(Object.create(DocumentsPage.prototype),{saving:signal(true),form:{reset},creating});
  component.cancel();expect(reset).not.toHaveBeenCalled();expect(creating()).toBe(true);
 });
});
