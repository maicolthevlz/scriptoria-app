import '@angular/compiler';
import { signal } from '@angular/core';
import { afterEach,describe,expect,it,vi } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { EditorState,Transaction } from '@tiptap/pm/state';
import { history,undo } from '@tiptap/pm/history';
import { StructuredEditorComponent } from '../../shared/components/structured-editor.component';
import { ProgressionToolsComponent } from './progression-tools.component';
const schema=new Schema({nodes:{doc:{content:'paragraph+'},paragraph:{content:'inline*',group:'block'},text:{group:'inline'},entityReference:{inline:true,group:'inline',atom:true,attrs:{label:{default:'Ana'}}}},marks:{strong:{}}});
function editor(content= [schema.text('Ana '),schema.nodes['entityReference'].create(),schema.text(' Ana',[schema.marks['strong'].create()])]){
 let state=EditorState.create({doc:schema.nodes['doc'].create(null,schema.nodes['paragraph'].create(null,content)),plugins:[history()]});
 const controller=Object.create(StructuredEditorComponent.prototype) as StructuredEditorComponent;
 const apply=(tr:Transaction)=>{state=state.apply(tr);};
 Object.assign(controller,{revision:signal(0),editor:{get state(){return state;},view:{dispatch:apply}}});
 return {controller,state:()=>state,apply};
}
afterEach(()=>vi.unstubAllGlobals());
describe('progression tools use the real editor model',()=>{
 it('replaces literal text, preserving references/marks, as one undo step',()=>{
  const {controller,state,apply}=editor();const original=state().doc.toJSON();
  expect(controller.replaceLiteral('Ana','Elena',true)).toBe(2);
  const paragraph=state().doc.firstChild!;expect(paragraph.child(1).type.name).toBe('entityReference');expect(paragraph.child(2).marks[0].type.name).toBe('strong');
  expect(undo(state(),apply)).toBe(true);expect(state().doc.toJSON()).toEqual(original);
 });
 it('inserts replacement markup as plain text, not HTML',()=>{const {controller,state}=editor();controller.replaceLiteral('Ana','<b>Ana</b>',true);expect(state().doc.firstChild!.firstChild!.text).toBe('<b>Ana</b> ');});
 it('never partially modifies a document with more than 1000 matches',()=>{const {controller,state}=editor([schema.text('x'.repeat(1001))]);const original=state().doc.toJSON();expect(controller.replaceLiteral('x','z',true)).toBeNull();expect(state().doc.toJSON()).toEqual(original);});
 it('does not flatten a match across a reference or differently formatted nodes',()=>{const {controller,state}=editor();const original=state().doc.toJSON();expect(controller.replaceLiteral('Ana Ana','x',true)).toBe(0);expect(state().doc.toJSON()).toEqual(original);});
});
function reader(local=true){
 const speech={getVoices:()=>[{voiceURI:'test',lang:'es-CO',localService:local}],speak:vi.fn(),cancel:vi.fn()};
 vi.stubGlobal('speechSynthesis',speech);vi.stubGlobal('SpeechSynthesisUtterance',class {constructor(readonly text:string){}});
 const controller=Object.create(ProgressionToolsComponent.prototype) as ProgressionToolsComponent;
 Object.assign(controller,{access:{has:()=>true},voices:signal([]),voiceUri:signal(''),text:()=> 'Una historia '.repeat(200),rate:signal(1),notice:signal(''),speaking:signal(false),speechRevision:0});
 return {controller,speech};
}
describe('local read-aloud privacy and queue',()=>{
 it('rejects a remote system voice rather than leaking the manuscript',()=>{const {controller,speech}=reader(false);controller.read();expect(speech.speak).not.toHaveBeenCalled();expect(controller.notice()).toContain('locales');});
 it('queues only one bounded local utterance and stops late callbacks on destruction',()=>{const {controller,speech}=reader();controller.read();expect(speech.speak).toHaveBeenCalledTimes(1);const utterance=speech.speak.mock.calls[0][0];expect(utterance.text.length).toBeLessThanOrEqual(800);expect(utterance.voice.localService).toBe(true);controller.ngOnDestroy();utterance.onend();expect(speech.speak).toHaveBeenCalledTimes(1);expect(speech.cancel).toHaveBeenCalledTimes(1);});
});
