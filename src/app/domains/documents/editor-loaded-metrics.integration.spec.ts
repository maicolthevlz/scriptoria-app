import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,expect,it,vi} from 'vitest';
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));
import {DocumentEditorPage} from './document-editor.page';
import {SpecializedEditorSurfaceComponent} from './specialized-editor-surface.component';
import type {NarrativeDocument} from './document.models';

function fixture(){
 const page=Object.create(DocumentEditorPage.prototype) as DocumentEditorPage;
 const livePlainText=signal(''),form=()=>({setValue:vi.fn()}),changed=vi.fn();
 Object.assign(page,{document:signal(null),savedNote:signal(null),continuityNotes:{read:()=>null},documentId:'fixture',loadStructure:vi.fn(),
  headerForm:form(),sceneForm:form(),writerForm:form(),writerTools:signal({}),smartWriter:signal({}),writingMode:signal('FIRST_DRAFT'),
  writerMode:signal(false),focusMode:signal(false),typewriterMode:signal(false),livePlainText,specializedEditorState:signal({}),
  branchState:signal({}),editorContent:signal({}),writingLocale:()=> 'es',wordCount:signal(0),readingMinutes:signal(0),saveState:signal('idle'),changed});
 const apply=(text:string)=>(page as unknown as {applyDocument(document:NarrativeDocument):void}).applyDocument({
  id:'fixture',title:'Poema ficticio',plainText:text,contentJson:{type:'doc',content:[]},metadata:{},writingStatus:'DRAFT',
 } as unknown as NarrativeDocument);
 const surface=new SpecializedEditorSurfaceComponent();
 return {page,livePlainText,changed,surface,apply};
}

describe('loaded manuscript metrics before the first keystroke',()=>{
 it('shows the existing verses and stanzas without touching or saving the manuscript',()=>{
  const {apply,livePlainText,surface,changed}=fixture();
  const poem='Hay una isla\nque solo existe\ncuando cierro los ojos.\n\nY un faro\nque pronuncia tu nombre\ncon su luz.';
  apply(poem);surface.plainText=livePlainText();
  expect(surface.verseCount()).toBe(6);expect(surface.stanzaCount()).toBe(2);
  expect(livePlainText()).toBe(poem);expect(changed).not.toHaveBeenCalled();
 });
 it('replaces previous live text on navigation or restore, including an empty document',()=>{
  const {apply,livePlainText,surface}=fixture();
  apply('Obra anterior');apply('ÚNICO 🌌 e\u0301\r\n終  ');
  expect(livePlainText()).toBe('ÚNICO 🌌 e\u0301\r\n終  ');
  apply('');surface.plainText=livePlainText();
  expect(surface.verseCount()).toBe(0);expect(surface.stanzaCount()).toBe(0);
 });
});
