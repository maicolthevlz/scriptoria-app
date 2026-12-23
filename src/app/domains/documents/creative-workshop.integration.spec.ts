import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,expect,it,vi} from 'vitest';
import {CreativeWorkshopComponent} from './creative-workshop.component';
import {CREATIVE_WORKSHOP_CATALOG} from './creative-workshop.catalog';
import {workshopDefaults} from './creative-workshop.models';
import {writerToolState} from './writing-reward-tools.models';
import {DocumentEditorPage} from './document-editor.page';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
function setup(allowed=true){
 const state=signal(writerToolState(null)),stateChange=vi.fn().mockImplementation(next=>state.set(next)),notesChange=vi.fn();
 const component=Object.create(CreativeWorkshopComponent.prototype) as CreativeWorkshopComponent;
 Object.assign(component,{access:{has:()=>allowed},feature:()=> 'PHONETIC_FORGE',state,text:()=> 'Texto privado que no se cambia.',words:()=>6,notes:()=> 'Notas previas',definition:()=>CREATIVE_WORKSHOP_CATALOG.PHONETIC_FORGE,result:signal(null),notice:signal(''),stateChange:{emit:stateChange},notesChange:{emit:notesChange},seed:0});
 return {component,state,stateChange,notesChange};
}
describe('new workshops use actual editor metadata and author controls',()=>{
 it('locked tool cannot calculate, edit drafts, reset or append',()=>{const {component,stateChange,notesChange}=setup(false);component.calculate();component.reset();component.changeField('starts',{target:{value:'Va'}} as unknown as Event);component.append();expect(component.result()).toBeNull();expect(stateChange).not.toHaveBeenCalled();expect(notesChange).not.toHaveBeenCalled();});
 it('persists user parameters and computes from them, not stock example copy',()=>{const {component,state}=setup();component.changeField('starts',{target:{value:'Va'}} as unknown as Event);component.changeField('middles',{target:{value:''}} as unknown as Event);component.changeField('ends',{target:{value:'n'}} as unknown as Event);component.calculate();expect(component.result()?.lines).toEqual(['Van']);expect(writerToolState(JSON.parse(JSON.stringify(state()))).workshops.PHONETIC_FORGE?.['starts']).toBe('Va');});
 it('rejects unknown fields, restores examples only for this tool and preserves another draft',()=>{const {component,state,stateChange}=setup();state.set(writerToolState({workshops:{FICTIONAL_EXCHANGE:{rate:'12'}}}));component.changeField('balance',{target:{value:'999'}} as unknown as Event);expect(stateChange).not.toHaveBeenCalled();component.reset();expect(state().workshops.FICTIONAL_EXCHANGE?.['rate']).toBe('12');expect(state().workshops.PHONETIC_FORGE).toEqual(workshopDefaults('PHONETIC_FORGE'));});
 it('never inserts automatically; explicitly appends noncanon result to original notes',()=>{const {component,notesChange}=setup();component.calculate();expect(notesChange).not.toHaveBeenCalled();component.append();expect(notesChange).toHaveBeenCalledWith(expect.stringContaining('Notas previas\n\nTaller creativo (propuesta / cálculo local, no canon):'));component.result.set({lines:['Resumen incompleto'],notice:'Conteo',partial:true});component.append();expect(notesChange).toHaveBeenLastCalledWith(expect.stringContaining('Muestra parcial:'));});
 it('refuses note overflow without silent truncation',()=>{const {component,notesChange}=setup();Object.assign(component,{notes:()=> 'x'.repeat(10000)});component.calculate();component.append();expect(notesChange).not.toHaveBeenCalled();expect(component.notice()).toContain('No se recortó');});
 it('actual editor authorizes every changed workshop, including removal',()=>{
  const editor=Object.create(DocumentEditorPage.prototype) as DocumentEditorPage,changed=vi.fn();
  Object.assign(editor,{writerTools:signal(writerToolState({workshops:{PHONETIC_FORGE:{starts:'A'}}})),changed,progressionAccess:{has:(key:string)=>key==='PHONETIC_FORGE'}});
  editor.updateWriterTools(writerToolState({workshops:{PHONETIC_FORGE:{starts:'B'},FICTIONAL_EXCHANGE:{rate:'9'}}}));expect(changed).not.toHaveBeenCalled();
  editor.updateWriterTools(writerToolState({workshops:{PHONETIC_FORGE:{starts:'B'}}}));expect(changed).toHaveBeenCalledOnce();expect(editor.writerTools().workshops.PHONETIC_FORGE?.['starts']).toBe('B');
 });
});
