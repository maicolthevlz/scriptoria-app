import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,expect,it} from 'vitest';
import {Schema} from '@tiptap/pm/model';
import {EditorState,type Transaction} from '@tiptap/pm/state';
import {history,undo} from '@tiptap/pm/history';
import {StructuredEditorComponent} from '../../shared/components/structured-editor.component';
import {prepareRichReplacement,selectedReplacementRanges} from './rich-replace-preview';
const schema=new Schema({nodes:{doc:{content:'paragraph+'},paragraph:{content:'inline*'},text:{group:'inline'},entityReference:{inline:true,group:'inline',atom:true}},marks:{bold:{},narrativeReference:{attrs:{entityId:{default:'entity'}}}}});
const document=(text:string)=>schema.nodes['doc'].create(null,schema.nodes['paragraph'].create(null,schema.text(text)));
const request={query:'Ana',replacement:'Elena',sensitive:true};
function harness(){
 let state=EditorState.create({doc:schema.nodes['doc'].create(null,schema.nodes['paragraph'].create(null,[schema.text('Ana '),schema.nodes['entityReference'].create(),schema.text(' Ana',[schema.marks['bold'].create()]),schema.text(' Ana',[schema.marks['narrativeReference'].create()])])),plugins:[history()]});
 const controller=Object.create(StructuredEditorComponent.prototype) as StructuredEditorComponent;const dispatch=(tr:Transaction)=>{state=state.apply(tr);};
 Object.assign(controller,{revision:signal(0),readOnly:false,editor:{get state(){return state;},view:{dispatch}}});return {controller,state:()=>state,dispatch};
}
describe('safe rich-text replacement requires immutable preview',()=>{
 it('prepares before/after without changing document, format or confirmed references',()=>{const h=harness(),before=h.state().doc.toJSON(),preview=h.controller.previewReplacement(request)!;expect(preview.rows).toHaveLength(2);expect(preview.skippedReferences).toBe(1);expect(preview.rows[0].before).toContain('Ana');expect(preview.rows[0].after).toContain('Elena');expect(h.state().doc.toJSON()).toEqual(before);});
 it('applies only selected occurrences, preserves marks and atoms, then undoes as one unit',()=>{const h=harness(),before=h.state().doc.toJSON(),preview=h.controller.previewReplacement(request)!;expect(h.controller.applyReplacementPreview(preview,[1])).toBe(1);expect(h.state().doc.firstChild!.child(0).text).toBe('Ana ');expect(h.state().doc.firstChild!.child(1).type.name).toBe('entityReference');expect(h.state().doc.firstChild!.child(2).text).toBe(' Elena');expect(h.state().doc.firstChild!.child(2).marks[0].type.name).toBe('bold');expect(h.state().doc.firstChild!.lastChild!.text).toBe(' Ana');expect(undo(h.state(),h.dispatch)).toBe(true);expect(h.state().doc.toJSON()).toEqual(before);});
 it('keeps earlier typing in a separate undo event',()=>{const h=harness();h.dispatch(h.state().tr.insertText(' typed',1));const before=h.state().doc.toJSON(),preview=h.controller.previewReplacement(request)!;h.controller.applyReplacementPreview(preview,[0,1]);expect(undo(h.state(),h.dispatch)).toBe(true);expect(h.state().doc.toJSON()).toEqual(before);expect(undo(h.state(),h.dispatch)).toBe(true);expect(h.state().doc.textContent).not.toContain('typed');});
 it('rejects a stale preview even for formatting-only changes',()=>{const h=harness(),preview=h.controller.previewReplacement(request)!;h.dispatch(h.state().tr.addMark(1,4,schema.marks['bold'].create()));const before=h.state().doc.toJSON();expect(h.controller.applyReplacementPreview(preview,[0])).toBeNull();expect(h.state().doc.toJSON()).toEqual(before);});
 it.each([[],[-1],[0,0],[1001],[0.5]].map(indices=>({indices})))('rejects invalid selection $indices',({indices})=>{const source=document('Ana Ana'),preview=prepareRichReplacement(source,request);expect(selectedReplacementRanges(preview,source,indices)).toBeNull();});
 it('blocks reader mode and non-text editor absence',()=>{const h=harness();h.controller.readOnly=true;expect(h.controller.applyReplacementPreview(h.controller.previewReplacement(request)!,[0])).toBeNull();});
 it('honors Unicode word boundaries and case sensitivity',()=>{const source=document('Ana Anabel ana éAna Aná Ana𐐀 (Ana)');expect(prepareRichReplacement(source,{...request,wholeWord:true}).rows).toHaveLength(2);expect(prepareRichReplacement(source,{...request,wholeWord:true,sensitive:false}).rows).toHaveLength(3);});
 it('inserts replacement HTML literally',()=>{const h=harness(),preview=h.controller.previewReplacement({...request,replacement:'<b>X</b>'})!;h.controller.applyReplacementPreview(preview,[0]);expect(h.state().doc.textContent).toContain('<b>X</b>');});
 it('blocks overflowing searches rather than applying a truncated set',()=>{const source=document('Ana '.repeat(1001)),before=source.toJSON(),preview=prepareRichReplacement(source,request);expect(preview.error).toContain('1.000');expect(preview.rows).toEqual([]);expect(source.toJSON()).toEqual(before);});
 it('blocks oversized text explicitly while preserving original',()=>{const source=document('Ana '+ 'z'.repeat(200001)),preview=prepareRichReplacement(source,request);expect(preview.error).toContain('200.000');expect(preview.rows).toEqual([]);expect(source.textContent.length).toBe(200005);});
 it('does not match across differently formatted nodes',()=>{const source=schema.nodes['doc'].create(null,schema.nodes['paragraph'].create(null,[schema.text('An'),schema.text('a',[schema.marks['bold'].create()])]));expect(prepareRichReplacement(source,request).rows).toEqual([]);});
 it('checks whole-word boundaries across formatting changes without replacing across them',()=>{const source=schema.nodes['doc'].create(null,schema.nodes['paragraph'].create(null,[schema.text('Ana'),schema.text('bel',[schema.marks['bold'].create()])]));expect(prepareRichReplacement(source,{...request,wholeWord:true}).rows).toEqual([]);});
});
