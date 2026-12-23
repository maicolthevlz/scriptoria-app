import {describe,expect,it} from 'vitest';
import {Schema} from '@tiptap/pm/model';
import {EditorState} from '@tiptap/pm/state';
import {mapAnnotationAnchors} from './annotation-anchors';
import {readSmartWriterState} from '../documents/smart-writer-state';
const schema=new Schema({nodes:{doc:{content:'paragraph+'},paragraph:{content:'text*'},text:{}}});
const state=()=>EditorState.create({schema,doc:schema.node('doc',null,[schema.node('paragraph',null,schema.text('Kiba llegó. Kiba volvió.'))])});
const anchor={id:'note',quote:'Kiba',from:1,to:5,note:'Private',createdAt:'now'};
describe('private annotation transaction mapping',()=>{
 it('moves an unchanged anchor after an insertion before it',()=>{const transaction=state().tr.insertText('Hola ',1);expect(mapAnnotationAnchors([anchor],transaction)[0]).toMatchObject({from:6,to:10,detached:false});});
 it('retains provenance after editing within the selected source',()=>expect(mapAnnotationAnchors([anchor],state().tr.insertText('x',3))[0]).toMatchObject({quote:'Kiba',detached:true}));
 it('preserves a note when its source was deleted instead of dropping it',()=>{const mapped=mapAnnotationAnchors([anchor],state().tr.delete(1,5))[0];expect(mapped).toMatchObject({from:1,to:1,detached:true});expect(readSmartWriterState({notes:[{...anchor,...mapped}]}).notes).toHaveLength(1);});
 it('does not silently rebind a deleted anchor to an identical occurrence',()=>{const mapped=mapAnnotationAnchors([anchor],state().tr.delete(1,12))[0];expect(mapped.detached).toBe(true);});
 it('non-document transactions do not detach anchors',()=>expect(mapAnnotationAnchors([anchor],state().tr)[0]).toEqual(anchor));
});
