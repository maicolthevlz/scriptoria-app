import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,expect,it,vi} from 'vitest';
import {WritingRewardToolComponent} from './writing-reward-tool.component';
import {DocumentEditorPage} from './document-editor.page';
import {EDITOR_REWARD_TOOL_KEYS} from './progression-tools.component';
import {PROGRESSION_FEATURES} from '../gamification/progression-catalog';
import {favoriteWritingHour} from '../gamification/gamification-progress';
import {WriterToolState,writerToolState} from './writing-reward-tools.models';
// Node cannot resolve Ionic's browser-only directory export. We exercise real
// editor methods, not Ionic DOM; the actual templates are validated in browser.
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
function tool(allowed=true){
 const controller=Object.create(WritingRewardToolComponent.prototype) as WritingRewardToolComponent;
 const stateChange=vi.fn(),notesChange=vi.fn(),action=vi.fn();
 Object.assign(controller,{access:{has:()=>allowed},feature:()=> 'OFFLINE_PROMPTS',state:()=>writerToolState(null),stateChange:{emit:stateChange},notesChange:{emit:notesChange},action:{emit:action},topic:()=>'',text:()=> 'Hola mundo',notes:()=> 'Notas previas',generated:signal<string[]>([]),notice:signal(''),statistics:signal(null)});
 return {controller,stateChange,notesChange,action};
}
function editor(allowed=true){
 const controller=Object.create(DocumentEditorPage.prototype) as DocumentEditorPage;
 const changed=vi.fn();
 Object.assign(controller,{writerTools:signal(writerToolState(null)),progressionAccess:{has:()=>allowed},changed,focusMode:signal(false),typewriterMode:signal(false),writerMode:signal(false),writingMode:signal('REVISION'),ambience:{inFocus:signal(false)},progressionToolNotice:signal(''),openAssistant:vi.fn(),dictate:vi.fn()});
 return {controller,changed};
}
describe('real editor/reward tool integration',()=>{
 it('all 43 feature deep-links have an editor implementation or existing destination',()=>{expect(new Set(EDITOR_REWARD_TOOL_KEYS)).toEqual(new Set(Object.keys(PROGRESSION_FEATURES)));});
 it('locked tools do not generate, write notes/state or change mode',()=>{const {controller,stateChange,notesChange,action}=tool(false);controller.generate();controller.patch({wordGoal:500});controller.runAction('DEEP');controller.appendProposal();controller.capture();expect(controller.generated()).toEqual([]);expect(controller.statistics()).toBeNull();expect(stateChange).not.toHaveBeenCalled();expect(notesChange).not.toHaveBeenCalled();expect(action).not.toHaveBeenCalled();});
 it('proposals append explicitly to original notes, never to manuscript/canon',()=>{const {controller,notesChange}=tool();controller.generate();expect(notesChange).not.toHaveBeenCalled();controller.appendProposal();expect(notesChange).toHaveBeenCalledWith(expect.stringMatching(/^Notas previas\n\nPropuesta de herramienta local \(no canon\):/u));});
 it('does not silently truncate notes at the existing limit',()=>{const {controller,notesChange}=tool();Object.assign(controller,{notes:()=> 'x'.repeat(10_000)});controller.generate();controller.appendProposal();expect(notesChange).not.toHaveBeenCalled();expect(controller.notice()).toContain('no se recortó');});
 it('statistics require explicit capture',()=>{const {controller}=tool();expect(controller.statistics()).toBeNull();controller.capture();expect(controller.statistics()).toMatchObject({words:2,partial:false});});
 it('editor refuses unauthorized changes and uses existing autosave hook for permitted metadata',()=>{const denied=editor(false);denied.controller.updateWriterTools({...writerToolState(null),wordGoal:600});expect(denied.changed).not.toHaveBeenCalled();const allowed=editor();allowed.controller.updateWriterTools({...writerToolState(null),wordGoal:600,checklist:[{label:'POV',done:true}]});expect(allowed.changed).toHaveBeenCalledOnce();const restored=writerToolState(JSON.parse(JSON.stringify(allowed.controller.writerTools())));expect(restored).toMatchObject({wordGoal:600,checklist:[{label:'POV',done:true}]});});
 it('presets operate on the existing mode signals, never change cosmetics',()=>{const {controller,changed}=editor();controller.applyWritingToolAction('DEEP');expect(controller.focusMode()).toBe(true);expect(controller.typewriterMode()).toBe(true);expect(controller.writingMode()).toBe('FIRST_DRAFT');expect(changed).toHaveBeenCalledOnce();expect(controller.progressionToolNotice()).toContain('tema y fuente siguen');});
 it('Musa/dictation delegate existing handlers only when owned',()=>{const denied=editor(false);denied.controller.applyWritingToolAction('ASSISTANT');denied.controller.applyWritingToolAction('DICTATE');expect(denied.controller.openAssistant).not.toHaveBeenCalled();expect(denied.controller.dictate).not.toHaveBeenCalled();const allowed=editor();allowed.controller.applyWritingToolAction('ASSISTANT');allowed.controller.applyWritingToolAction('DICTATE');expect(allowed.controller.openAssistant).toHaveBeenCalledOnce();expect(allowed.controller.dictate).toHaveBeenCalledOnce();});
});
const session=(hour:string)=>({id:hour,status:'COMPLETED' as const,wordsWritten:200,activeSeconds:300,startedAt:`2026-10-12T${hour}`,endedAt:'2026-10-13T00:00:00Z'});
describe('favorite writing hour from actual recorded sessions',()=>{
 it('uses UTC across offsets and a minimum of three meaningful sessions',()=>{expect(favoriteWritingHour([session('10:00:00Z'),session('05:00:00-05:00')])).toMatchObject({hour:null});expect(favoriteWritingHour([session('10:00:00Z'),session('05:00:00-05:00'),session('12:00:00Z')])).toEqual({hour:10,sessions:3,atHour:2});});
 it('does not invent a favorite for ties, invalid dates, reversed sessions or noncompleted data',()=>{expect(favoriteWritingHour([session('10:00:00Z'),session('11:00:00Z'),session('12:00:00Z')]).hour).toBeNull();expect(favoriteWritingHour([{...session('10:00:00Z'),status:'ACTIVE'},session('10:00:00'),{...session('10:00:00Z'),endedAt:'invalid'},{...session('10:00:00Z'),endedAt:'2026-10-11T00:00Z'},{...session('10:00:00Z'),wordsWritten:1,activeSeconds:1}]).sessions).toBe(0);});
});
