import {describe,expect,it} from 'vitest';
import {connectStoryCards,sanitizeStoryCard,type StoryCard} from './story-cards.models';
const card=(id:string,projectId='p'):StoryCard=>({id,projectId,type:'PISTA',title:id,content:'Propuesta',position:0,sourceIdeaId:null,createdAt:'2026-01-01',updatedAt:'2026-01-01'});
describe('mystery cards reuse the manual story board',()=>{
 it('creates a declared link without changing the card content or creating canon',()=>{const original=[card('a'),card('b')],connected=connectStoryCards(original,'a','b','sugiere');expect(connected[0].connections).toEqual([{targetId:'b',label:'sugiere'}]);expect(original[0].connections).toBeUndefined();expect(connected[0].content).toBe('Propuesta');});
 it('preserves five legacy kinds and recognizes mystery kinds',()=>{for(const type of ['MOMENTO_CLAVE','GIRO','CONFLICTO','REVELACION','FINAL','PISTA','SECRETO','SOSPECHOSO','FALSA_PISTA'])expect(sanitizeStoryCard({...card('a'),type})?.type).toBe(type);});
 it('forbids cross-project links, self links and missing endpoints',()=>{for(const [source,target] of [['a','c'],['a','a'],['a','other']])expect(connectStoryCards([card('a'),card('c','q')],source,target,'link')[0].connections).toBeUndefined();});
 it('upserts an existing pair rather than duplicating the same edge',()=>{const result=connectStoryCards(connectStoryCards([card('a'),card('b')],'a','b','pista'),'a','b','contradice');expect(result[0].connections).toEqual([{targetId:'b',label:'contradice'}]);});
 it('round-trips optional connections through the existing local storage model',()=>{const source=connectStoryCards([card('a'),card('b')],'a','b','pista')[0];expect(sanitizeStoryCard(JSON.parse(JSON.stringify(source)))?.connections).toEqual(source.connections);});
 it('bounds links and retains broken targets for explicit review',()=>{const source={...card('a'),connections:Array.from({length:40},(_,i)=>({targetId:'missing'+i,label:'author'}))};expect(sanitizeStoryCard(source)?.connections).toHaveLength(32);expect(sanitizeStoryCard(source)?.connections?.[0].targetId).toBe('missing0');});
});
