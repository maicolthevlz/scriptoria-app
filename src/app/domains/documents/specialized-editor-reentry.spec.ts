import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,expect,it,vi} from 'vitest';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
import {DocumentEditorPage} from './document-editor.page';
import {MangaWorkspacePage} from '../manga/manga-workspace.page';
import {EDITOR_EXPERIENCE_REGISTRY} from '../writing-engine/editor-experience.models';

describe('existing specialized editors reenter without replacing the manuscript',()=>{
  function editor(get:()=>Promise<unknown>){
    const page=Object.create(DocumentEditorPage.prototype) as DocumentEditorPage;
    const document=signal({plainText:'Cambios locales pendientes',metadata:{keep:true}});
    Object.assign(page,{initialized:true,editorDestroyed:false,experienceRefreshGeneration:0,projectId:'project',projectRepository:{get},document,timelineEvents:signal([]),timelineRepository:{listEvents:async()=>({items:[{id:'existing-event'}]})},
      manuscriptRole:signal('OWNER'),replacementPreview:signal(null),documentId:'document',collaboration:{watch:vi.fn(()=>vi.fn())},
      editorExperience:signal(EDITOR_EXPERIENCE_REGISTRY.LYRICS),writingProfile:signal('LYRICS'),smartAccountMatches:signal(true),sceneContextRevision:signal(0),suggestions:{invalidate:vi.fn()},warmSmartCatalogue:vi.fn(async()=>{})});
    return {page,document};
  }
  it('refreshes the actual project selection on an Ionic cached return, keeping pending content',async()=>{
    const {page,document}=editor(async()=>({project:{projectType:'BOOK',formatKey:'NOVEL',editorExperience:'NOVEL'}}));
    const before=document();await page.ionViewWillEnter();
    expect(page.editorExperience().key).toBe('NOVEL');expect(page.writingProfile()).toBe('NOVEL');expect(document()).toBe(before);
  });
  it('keeps the last confirmed selection when offline instead of selecting a fallback',async()=>{
    const {page,document}=editor(async()=>{throw new Error('Offline');});await page.ionViewWillEnter();
    expect(page.editorExperience().key).toBe('LYRICS');expect(document().plainText).toContain('pendientes');
  });
  it('refreshes smart sources on cached reentry without reloading pending prose',async()=>{
    const {page,document}=editor(async()=>({project:{editorExperience:'NOVEL'}})),before=document();
    await page.ionViewWillEnter();
    expect((page as unknown as {suggestions:{invalidate:ReturnType<typeof vi.fn>}}).suggestions.invalidate).toHaveBeenCalledWith('project');
    expect((page as unknown as {warmSmartCatalogue:ReturnType<typeof vi.fn>}).warmSmartCatalogue).toHaveBeenCalledOnce();
    expect(document()).toBe(before);
  });
  it('does not let a late request update a destroyed editor',async()=>{
    let complete!:(value:unknown)=>void;
    const {page}=editor(()=>new Promise(resolve=>{complete=resolve;}));const pending=page.ionViewWillEnter();
    Object.assign(page,{editorDestroyed:true});complete({project:{editorExperience:'NOVEL'}});await pending;
    expect(page.editorExperience().key).toBe('LYRICS');
  });
  it('discards an older refresh that completes after a newer project selection',async()=>{
    let complete!:(value:unknown)=>void;let calls=0;
    const {page}=editor(()=>++calls===1?new Promise(resolve=>{complete=resolve;}):Promise.resolve({project:{editorExperience:'NOVEL'}}));
    const old=page.ionViewWillEnter();await page.ionViewWillEnter();complete({project:{editorExperience:'LYRICS'}});await old;
    expect(page.editorExperience().key).toBe('NOVEL');
  });
  it('loads existing timeline events when a cached editor changes to memoir',async()=>{
    const {page}=editor(async()=>({project:{editorExperience:'MEMOIR'}}));await page.ionViewWillEnter();
    expect(page.editorExperience().key).toBe('MEMOIR');expect(page.timelineEvents()).toEqual([{id:'existing-event'}]);
  });
  it('keeps one scoped channel on cached reentry, releasing and recreating it when leaving',async()=>{
    const {page,document}=editor(async()=>({project:{editorExperience:'NOVEL'}}));
    const before=document();
    const watch=(page as unknown as {collaboration:{watch:ReturnType<typeof vi.fn>}}).collaboration.watch;
    await page.ionViewWillEnter();await page.ionViewWillEnter();
    expect(watch).toHaveBeenCalledTimes(1);
    const dispose=watch.mock.results[0].value;
    page.ionViewDidLeave();expect(dispose).toHaveBeenCalledOnce();
    await page.ionViewWillEnter();expect(watch).toHaveBeenCalledTimes(2);expect(document()).toBe(before);
    page.ionViewDidLeave();
  });
  it.each([{projectType:'BOOK',editorExperience:'COMIC',label:'comic'},{projectType:'COMIC',editorExperience:'MANGA',label:'manga'}])('uses chosen $editorExperience in the sequential workspace rather than the coarse format',async project=>{
    const page=Object.create(MangaWorkspacePage.prototype) as MangaWorkspacePage;
    Object.assign(page,{projectId:'project',projects:{get:async()=>({project})},projectType:signal('')});
    await (page as unknown as {loadProjectType():Promise<void>}).loadProjectType();
    expect(page.editorMedium()).toBe(project.label);
  });
});
