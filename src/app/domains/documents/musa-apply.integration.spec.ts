import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,expect,it,vi} from 'vitest';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
import {DocumentEditorPage} from './document-editor.page';
import {WritingAssistantPanelComponent,type AssistantApplyEvent} from '../assistant/writing-assistant-panel.component';
const source='LOCAL 🌌 e\u0301\r\n終  ';
function setup(){
 const page=Object.create(DocumentEditorPage.prototype) as DocumentEditorPage;
 const result=signal<{content:string}|null>({content:'Propuesta nueva'});
 const commands={insertText:vi.fn(),replaceRange:vi.fn(),flushPendingChange:vi.fn()};
 const changed=vi.fn();
 Object.assign(page,{projectId:'project',documentId:'chapter',smartAccountMatches:()=>true,canWriteManuscript:()=>true,assistantOpen:()=>true,
  livePlainText:()=>source,assistantService:{result,resultRequestKey:()=> 'request-A'},structuredEditor:commands,noteActivity:vi.fn(),changed});
 const event:AssistantApplyEvent={mode:'REPLACE',text:'Propuesta nueva',selection:{from:1,to:4,quotedText:'LOC'},projectId:'project',documentId:'chapter',sourceText:source,requestKey:'request-A'};
 return {page,result,commands,changed,event};
}
describe('actual La Musa apply boundary, never a blind write',()=>{
 it('applies only the explicit current preview with its original selection',()=>{
  const {page,event,commands,changed}=setup();page.applyAssistant(event);
  expect(commands.flushPendingChange).toHaveBeenCalledOnce();expect(commands.replaceRange).toHaveBeenCalledWith(1,4,event.text);expect(changed).toHaveBeenCalledOnce();
 });
 it.each(['readonly','account','closed','document','project','text','request','proposal'] as const)('rejects a stale or unauthorized %s event',scenario=>{
  const {page,event,commands,changed,result}=setup();
  if(scenario==='readonly')Object.assign(page,{canWriteManuscript:()=>false});
  if(scenario==='account')Object.assign(page,{smartAccountMatches:()=>false});
  if(scenario==='closed')Object.assign(page,{assistantOpen:()=>false});
  if(scenario==='document')Object.assign(event,{documentId:'another'});
  if(scenario==='project')Object.assign(event,{projectId:'another'});
  if(scenario==='text')Object.assign(event,{sourceText:'Older draft'});
  if(scenario==='request')Object.assign(event,{requestKey:'old-request'});
  if(scenario==='proposal')result.set(null);
  page.applyAssistant(event);expect(commands.insertText).not.toHaveBeenCalled();expect(commands.replaceRange).not.toHaveBeenCalled();expect(changed).not.toHaveBeenCalled();
 });
 it('flushes a pending keystroke before checking freshness, without replacing it',()=>{
  const {page,event,commands,result}=setup();commands.flushPendingChange.mockImplementation(()=>result.set(null));
  page.applyAssistant(event);expect(commands.replaceRange).not.toHaveBeenCalled();
 });
 it.each([true,false])('panel refuses apply when stale=%s or context is refreshing',stale=>{
  const panel=Object.create(WritingAssistantPanelComponent.prototype) as WritingAssistantPanelComponent,emit=vi.fn();
  Object.assign(panel,{assistant:{result:()=>({content:'Do not apply'})},proposalIsStale:()=>stale,contextRefreshing:()=>!stale,applied:{emit}});
  panel.apply('REPLACE');expect(emit).not.toHaveBeenCalled();
 });
});
