import {describe,expect,it} from 'vitest';
import {referenceNameReview} from './reference-name-review';
import type {ReferenceCandidate} from './writing-surface.models';
const entity:ReferenceCandidate={entityId:'a',name:'Ryuji',aliases:['El Lobo'],kind:'CHARACTER',typeKey:'CHARACTER',summary:'',thumbnailUrl:null};
const doc=(name:string,count=1)=>({type:'doc',content:Array.from({length:count},()=>({type:'paragraph',content:[{type:'text',text:name,marks:[{type:'narrativeReference',attrs:{entityId:'a'}}]}]}))});
describe('former-reference review with preserved source identity',()=>{
 it('counts confirmed old labels after a rename without replacing prose',()=>{const content=doc('Rito',23);expect(referenceNameReview(content,[entity]).items[0]).toMatchObject({literal:'Rito',current:'Ryuji',count:23,status:'REVIEW_NAME'});expect(JSON.stringify(content)).toContain('Rito');});
 it('does not call a current alias an obsolete name',()=>expect(referenceNameReview(doc('El Lobo'),[entity]).items).toEqual([]));
 it('distinguishes unavailable sources from renamed sources',()=>expect(referenceNameReview(doc('Rito'),[]).items[0].status).toBe('SOURCE_UNAVAILABLE'));
 it('never guesses the identity of unlinked old prose',()=>expect(referenceNameReview({type:'doc',content:[{type:'text',text:'Rito'}]},[entity]).items).toEqual([]));
 it('bounds review output and discloses a partial traversal',()=>{const result=referenceNameReview({type:'doc',content:Array.from({length:20_100},()=>({type:'text',text:'Rito',marks:[{type:'narrativeReference',attrs:{entityId:'a'}}]}))},[entity]);expect(result.partial).toBe(true);expect(result.items).toHaveLength(1);});
});
