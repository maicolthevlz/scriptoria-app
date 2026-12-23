import '@angular/compiler';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
import { WizardPage } from '../../features/pages';
import { EMPTY_DRAFT, FORMAT_DEFINITIONS, ProjectDraft } from '../../shared/models';
import { FORMAT_EDITOR_EXPERIENCES } from './editor-experience.models';

describe('wizard editor selection',()=>{
  function setup() {
    const draft=signal<ProjectDraft>({...EMPTY_DRAFT});
    const page=Object.create(WizardPage.prototype) as WizardPage;
    Object.assign(page,{draft,store:{draft,patch:(patch:Partial<ProjectDraft>)=>draft.update(value=>({...value,...patch}))}});
    return {page,draft};
  }
  it.each(FORMAT_DEFINITIONS)('selects the default for $key without an explicit customization',format=>{
    const {page,draft}=setup();page.selectFormat(format.key);
    expect(draft().editorExperience).toBe(FORMAT_EDITOR_EXPERIENCES[format.key].defaultEditorExperience);
  });
  it('accepts a novel selection even when the restored draft was lyrics',()=>{
    const {page,draft}=setup();page.selectFormat('NOVEL');page.selectEditorExperience('LYRICS');
    page.selectEditorExperience('NOVEL');expect(draft().editorExperience).toBe('NOVEL');expect(draft().writingProfile).toBe('NOVEL');
    expect(page.selectedEditorExperience()?.key).toBe('NOVEL');
  });
  it('retains a deliberate cross-format editor instead of forcibly deriving it from format',()=>{
    const {page,draft}=setup();page.selectFormat('SONG_LYRICS');page.selectEditorExperience('NON_FICTION');page.selectFormat('NOVEL');
    expect(draft().editorExperience).toBe('NON_FICTION');
  });
  it('binds the current account on every navigation, including a cached wizard after login',()=>{
    const {page}=setup(),useUser=vi.fn();let id='account-a';
    Object.assign(page,{store:{useUser},sessions:{user:()=>({id})},route:{snapshot:{paramMap:{get:()=> 'obra'}}},STEP_ALIASES:{},order:['obra'],step:signal('obra')});
    const read=()=> (page as unknown as {readStep():void}).readStep();
    read();id='account-b';read();
    expect(useUser.mock.calls).toEqual([['account-a'],['account-b']]);
  });
});
