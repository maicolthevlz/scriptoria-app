import '@angular/compiler';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
import { WritingAssistantPanelComponent } from './writing-assistant-panel.component';

function setup() {
  const panel=Object.create(WritingAssistantPanelComponent.prototype) as WritingAssistantPanelComponent;
  const remember=vi.fn(async()=>({}));
  Object.assign(panel,{
    assistant:{result:()=>({action:'SUMMARIZE',content:'Cita del borrador original'}),resultRequestKey:()=> 'r'},
    generatedScope:{projectId:'p',documentId:'d',requestKey:'r'},generatedSelection:null,
    generatedSource:{fingerprint:'original-hash',version:3,updatedAt:'2026-10-26T00:00:00Z',title:'Título original'},
    projectId:()=> 'p',documentId:()=> 'd',documentTitle:()=> 'Título posterior',
    narrativeContext:()=>({document:{sourceFingerprint:'later-hash',sourceVersion:8,sourceUpdatedAt:'2026-10-27T00:00:00Z'}}),
    proposalIsStale:()=>false,contextRefreshing:()=>false,summarySaving:signal(false),copyNotice:signal(''),
    memory:{rememberChapterSummary:remember},
  });
  return {panel,remember};
}
describe('explicit summary acceptance preserves its original provenance',()=>{
  it.each(['stale','refreshing','different-document','different-project','different-request','selection','duplicate'] as const)('does not persist a %s proposal',async scenario=>{
    const {panel,remember}=setup();
    if(scenario==='stale')Object.assign(panel,{proposalIsStale:()=>true});
    if(scenario==='refreshing')Object.assign(panel,{contextRefreshing:()=>true});
    if(scenario==='different-document')Object.assign(panel,{documentId:()=> 'other'});
    if(scenario==='different-project')Object.assign(panel,{projectId:()=> 'other'});
    if(scenario==='different-request')Object.assign(panel,{assistant:{result:()=>({action:'SUMMARIZE',content:'Old'}),resultRequestKey:()=> 'other'}});
    if(scenario==='selection')Object.assign(panel,{generatedSelection:{from:1,to:3,quotedText:'fragment'}});
    if(scenario==='duplicate')Object.assign(panel,{summarySaving:signal(true)});
    await panel.saveChapterSummary();expect(remember).not.toHaveBeenCalled();
  });
  it('never stamps old generated content with a newer source revision or title',async()=>{
    const {panel,remember}=setup();await panel.saveChapterSummary();
    expect(remember).toHaveBeenCalledExactlyOnceWith('p','d','Título original','Cita del borrador original','original-hash',3,'2026-10-26T00:00:00Z');
  });
});
