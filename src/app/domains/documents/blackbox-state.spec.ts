import {describe,expect,it} from 'vitest';
import {blackboxStateInput} from './blackbox-state';
import {buildStoryKnowledgeGraph} from '../story-compiler/story-knowledge';
import type {StoryCompilerSnapshot} from '../story-compiler/story-compiler.snapshot';
const fields={fact:'La llave abre la torre',factId:'secret-1',entity:'Kiba',start:'event3',reveal:'event8',status:'DOES_NOT_KNOW',clues:'Una marca junto al umbral'};
const characters=new Set(['Kiba']),events=new Set(['event3','event8']);
describe('black box writes the existing knowledge contract',()=>{
 it.each(['KNOWS','DOES_NOT_KNOW','SUSPECTS'])('records %s without inference',status=>expect(blackboxStateInput({...fields,status},characters,events)?.valueData?.['epistemicStatus']).toBe(status));
 it('requires an explicit source point, not document/caret position',()=>expect(blackboxStateInput({...fields,start:''},characters,events)).toBeNull());
 it('rejects entities and events outside the loaded project sources',()=>{expect(blackboxStateInput({...fields,entity:'other'},characters,events)).toBeNull();expect(blackboxStateInput({...fields,reveal:'unknown'},characters,events)).toBeNull();});
 it('uses the existing half-open endpoints and keeps unknown truth explicit',()=>expect(blackboxStateInput({...fields,end:'event8'},characters,events)).toMatchObject({startsAtEventId:'event3',endsAtEventId:'event8',valueData:{truthStatus:'UNKNOWN',readerRevealEventId:'event8'}}));
 it('the actual compiler graph consumes the resulting secret and assertion',()=>{
  const input=blackboxStateInput(fields,characters,events)!;
  const snapshot={timelineStates:[{id:'state1',projectId:'p',...input}],timelineEvents:[],timelineParticipations:[],continuity:{entities:[],mentions:[]},projectDna:{pov:'UNSET'}} as unknown as StoryCompilerSnapshot;
  const graph=buildStoryKnowledgeGraph(snapshot);expect(graph.facts[0]).toMatchObject({id:'secret-1',kind:'SECRET',readerRevealEventId:'event8'});expect(graph.assertions[0]).toMatchObject({characterId:'Kiba',status:'DOES_NOT_KNOW',startsAtEventId:'event3'});
 });
});
