import {describe,expect,it} from 'vitest';
import {documentAppearanceOrder} from './project-context.models';
const source=(id:string,position:number,parent_id:string|null=null,document_type='CHAPTER')=>({id,title:id,position,parent_id,document_type});
describe('appearance order from explicit unit positions',()=>{
 it('returns first/last linked sibling units, not wall-clock update order',()=>{const order=documentAppearanceOrder('p',[source('third',2),source('first',0)]);expect(order.first?.id).toBe('first');expect(order.last?.id).toBe('third');expect(order.first?.route).toEqual(['/projects','p','documents','first']);});
 it('deduplicates multiple link roles to the same document',()=>expect(documentAppearanceOrder('p',[source('a',1),source('a',1)]).complete).toBe(true));
 it('does not fabricate ordering between different parent scenes',()=>expect(documentAppearanceOrder('p',[source('a',1,'chapter1','SCENE'),source('b',0,'chapter2','SCENE')])).toMatchObject({first:null,last:null,complete:false}));
 it('does not compare mixed chapter/panel hierarchies',()=>expect(documentAppearanceOrder('p',[source('a',0),source('b',1,null,'PANEL')]).complete).toBe(false));
 it('treats ties as insufficient declared order',()=>expect(documentAppearanceOrder('p',[source('a',0),source('b',0)]).complete).toBe(false));
 it('does not present a capped read as complete',()=>expect(documentAppearanceOrder('p',[source('a',0)],true)).toMatchObject({first:null,last:null,complete:false}));
 it('distinguishes genuine no-links from unavailable/capped coverage',()=>{expect(documentAppearanceOrder('p',[]).complete).toBe(true);expect(documentAppearanceOrder('p',[],true).complete).toBe(false);});
 it('does not guess a legacy position',()=>expect(documentAppearanceOrder('p',[{id:'a',title:'Legacy',document_type:'SCENE',parent_id:'p'}]).first).toBeNull());
});
