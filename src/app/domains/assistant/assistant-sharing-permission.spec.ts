import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,it,expect,vi} from 'vitest';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
import {WritingAssistantPanelComponent} from './writing-assistant-panel.component';
function fixture(provider='GROQ') {
  const panel=Object.create(WritingAssistantPanelComponent.prototype) as WritingAssistantPanelComponent;
  const assist=vi.fn(async(_request: unknown)=>null),loading=signal(false),contextRefreshing=signal(false);
  Object.assign(panel,{assistant:{assist,loading,providerPreference:()=>provider},contextRefreshing,
    sharingAccepted:signal(false),copyNotice:signal(''),generatedFromDocument:signal(null),generatedFromSelection:signal(false),generatedNarrativeSource:signal(null),
    projectId:()=> 'project-a',documentId:()=> 'chapter-a',documentTitle:()=> 'Synthetic chapter',projectTitle:()=> 'Synthetic project',
    documentText:()=> 'Synthetic fiction',selection:()=>null,requestContext:()=>null,selectedAction:()=> 'CONTINUE',writingLocale:()=> 'en-US',
    instruction:()=>'',characterNames:()=>[],locationNames:()=>[],chapterTitles:()=>[],
  });
  return {panel,assist,loading,contextRefreshing};
}
describe('La Musa explicit per-proposal permission',()=>{
  it('cannot call the assistant through run() when the checkbox is declined',async()=>{
    const {panel,assist}=fixture();await panel.run();expect(assist).not.toHaveBeenCalled();
  });
  it.each(['GROQ','GEMINI','CLOUDFLARE_AI','AUTO'])('limits the grant to the displayed %s recipients and requires a new choice on retry',async provider=>{
    const {panel,assist}=fixture(provider);panel.sharingAccepted.set(true);await panel.run();
    expect(assist).toHaveBeenCalledOnce();
    expect(assist.mock.calls[0]?.[0]).toMatchObject({aiSharing:{accepted:true,version:'2026-10-27',providers:provider==='AUTO'?['GEMINI','GROQ','CLOUDFLARE_AI']:[provider]}});
    expect(panel.sharingAccepted()).toBe(false);await panel.run();expect(assist).toHaveBeenCalledOnce();
  });
  it.each(['loading','contextRefreshing'])('does not transmit while %s',async flag=>{
    const f=fixture();f.panel.sharingAccepted.set(true);f[flag as 'loading'|'contextRefreshing'].set(true);await f.panel.run();expect(f.assist).not.toHaveBeenCalled();
  });
});
