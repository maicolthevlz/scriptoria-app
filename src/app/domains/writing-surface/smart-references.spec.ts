import {describe,expect,it} from 'vitest';
import {findEntityMentions,findUnlinkedMentions} from './entity-mentions';
import {rankCandidates,type ReferenceCandidate} from './writing-surface.models';
const candidate=(id:string,name:string,aliases:string[]=[],extras:Partial<ReferenceCandidate>={}):ReferenceCandidate=>({entityId:id,name,aliases,kind:'CHARACTER',typeKey:'CHARACTER',summary:'',thumbnailUrl:null,...extras});
describe('smart reference matching stays local and does not decide identity',()=>{
 it('finds a canonical entity from an alias in autocomplete',()=>expect(rankCandidates([candidate('k','Kiba',['Lobo Gris'])],'lobo')[0].entityId).toBe('k'));
 it('ranks recent and frequent entries only after textual match quality',()=>{
   const list=[candidate('a','Kinana'),candidate('b','Kiba',[],{recentOrder:4}),candidate('c','Reino de Kirath',[],{recentOrder:90})];
   expect(rankCandidates(list,'ki').map(c=>c.entityId)).toEqual(['b','a','c']);
 });
 it('never arbitrarily links a character and place sharing the same name',()=>{
   const list=[candidate('a','Rosa'),candidate('b','Rosa')];expect(findEntityMentions('Rosa llegó.',list)).toEqual([]);
 });
 it('can still identify a unique longer alias of an ambiguous canonical name',()=>{
   const list=[candidate('a','Rosa',['Capitana Rosa']),candidate('b','Rosa')];
   expect(findEntityMentions('Capitana Rosa llegó a Rosa.',list).map(m=>m.entityId)).toEqual(['a']);
 });
 it('does not erase ambiguity by filtering entities already linked elsewhere in the document',()=>{
   expect(findUnlinkedMentions('Rosa llegó.',[candidate('a','Rosa'),candidate('b','Rosa')],['a'])).toEqual([]);
 });
 it('keeps accents, Unicode and alias offsets exact',()=>{
   const text='El Lobo Gris encontró a María.';
   for(const mention of findEntityMentions(text,[candidate('k','Kiba',['Lobo Gris']),candidate('m','Maria')]))expect(text.slice(mention.start,mention.end)).toBe(mention.matched);
 });
});
