import {describe,expect,it} from 'vitest';
import {createStoryValidationCorpus} from '../story-compiler/story-compiler.validation-corpus';
import {compileStoryFoundation} from '../story-compiler/story-compiler.engine';
import type {StoryCompilerExecution} from '../story-compiler/story-compiler.service';
import type {StoryCompilerSnapshot} from '../story-compiler/story-compiler.snapshot';
import type {ContinuityState} from '../timeline/timeline.models';
import {EMPTY_PROJECT_DNA} from '../project-context/project-context.models';
import {buildNarrativeContext} from './narrative-context.models';
import {applyContextBudget} from './narrative-context-budget';
import {WRITING_ASSISTANT_ACTIONS,normalizeAssistantRequest} from './writing-assistant.models';
import {profileForAction,selectProfileContext} from './narrative-context-profiles';

const NOW='2026-10-21T12:00:00Z';
const SECRET='El custodio de la Orden es Samuel';

/** Reuses the existing corpus builder; no second facts/state store. The full
 * 15-scenario literary QA corpus remains a separate release gate. */
function fixture():StoryCompilerSnapshot{
 const {snapshot}=createStoryValidationCorpus({kind:'SMALL',chapters:20,characters:3,locations:2,events:20,threads:2});
 const projectId=snapshot.timelineEvents[0].projectId;
 const assertion=(id:string,character:string,status:string,start:number,end:number|null):ContinuityState=>({
  id,projectId,subjectEntityId:character,subjectName:character,propertyKey:'KNOWLEDGE',valueEntityId:null,valueEntityName:null,
  valueData:{factId:'order-identity',fact:SECRET,isSecret:true,readerRevealEventId:'event-1',truthStatus:'TRUE',epistemicStatus:status,sourceEventId:`event-${start}`},
  startsAtEventId:`event-${start}`,endsAtEventId:end?`event-${end}`:null,notes:null,createdAt:new Date(NOW),updatedAt:new Date(NOW),
 });
 return {...snapshot,projectDna:{...EMPTY_PROJECT_DNA,pov:'THIRD_LIMITED',povEntityId:'character-1'},
  timelineEvents:snapshot.timelineEvents.map(event=>({...event,metadata:{...event.metadata,povEntityId:'character-1'}})),
  timelineStates:[assertion('rival-knows','character-2','KNOWS',1,null),assertion('hero-unknown','character-1','DOES_NOT_KNOW',1,10),assertion('hero-knows','character-1','KNOWS',10,null)],
  coverage:{...snapshot.coverage,knowledge:true,pov:true},
 };
}

function execution(snapshot:StoryCompilerSnapshot):StoryCompilerExecution{
 return {snapshot,build:{findings:[]},snapshotSource:'LIVE'} as unknown as StoryCompilerExecution;
}

describe('Story Intelligence foundation — 20 chapters, real compiler/context path',()=>{
 it.each(WRITING_ASSISTANT_ACTIONS.map(action=>action.id))('does not reintroduce future identities through knowledge aliases in %s',action=>{
  const original=fixture();
  const future={...original.continuity.entities[0],id:'future-identity',name:'Zafira del Epilogo',aliases:['La Heredera Oculta']};
  const snapshot={...original,continuity:{...original.continuity,
   entities:[...original.continuity.entities,future],
   mentions:[...original.continuity.mentions,{documentId:'chapter-18',entityId:future.id}],
  }};
  const before=JSON.stringify(snapshot);
  const build=(documentId:string)=>buildNarrativeContext({profile:profileForAction(action),projectId:snapshot.timelineEvents[0].projectId,
   projectTitle:'Fixture',documentId,documentTitle:'Fixture chapter',locale:'es-CO',documentText:'La puerta se abre.',selectedText:null,execution:execution(snapshot)});
  const raw=build('chapter-4');
  const context=applyContextBudget(raw);
  const normalized=normalizeAssistantRequest({action,requestKey:'identity-fixture',projectId:context.project.id,documentId:context.document.id,
   projectTitle:'Fixture',documentTitle:'Fixture chapter',writingLocale:'es-CO',documentText:context.focus.excerpt,selectedText:null,instruction:'',
   characterNames:[future.name],locationNames:[],chapterTitles:[],narrativeContext:context});
  for(const projection of [raw,context,normalized]){
   expect(JSON.stringify(projection)).not.toContain(future.name);
   expect(JSON.stringify(projection)).not.toContain(future.aliases[0]);
  }
  expect(applyContextBudget(build('chapter-18')).story.knowledge?.aliases.some(identity=>identity.entityId===future.id)).toBe(true);
  expect(JSON.stringify(snapshot)).toBe(before);
 });

 it('filters stale nested alias projections using the same visible entity set, without mutating input',()=>{
  const original=buildNarrativeContext({profile:'CONTINUATION',projectId:'p',projectTitle:'Fixture',documentId:'chapter-4',documentTitle:'Fixture',locale:'es-CO',documentText:'Texto',selectedText:null});
  const context={...original,document:{...original.document,order:4},story:{...original.story,
   entities:[{id:'past',name:'Ada',aliases:['A'],type:'CHARACTER',firstMentionOrder:1,mentionedInCurrentExcerpt:false},
    {id:'future',name:'Future Name',aliases:['Future Alias'],type:'CHARACTER',firstMentionOrder:18,mentionedInCurrentExcerpt:false}],
   knowledge:{facts:[],assertions:[],aliases:[{entityId:'past',canonicalName:'Ada',aliases:['A']},{entityId:'future',canonicalName:'Future Name',aliases:['Future Alias']}]},
  }};
  const before=JSON.stringify(context),selected=selectProfileContext(context);
  expect(selected.story.knowledge?.aliases).toEqual([{entityId:'past',canonicalName:'Ada',aliases:['A']}]);
  expect(selectProfileContext(selected)).toEqual(selected);
  expect(JSON.stringify(context)).toBe(before);
 });

 it('scopes identities before entity and alias caps, so future rows cannot crowd out a known name',()=>{
  const original=fixture();
  const future=Array.from({length:100},(_,index)=>({...original.continuity.entities[0],id:`future-${index}`,name:`Unseen ${index}`,aliases:[`Hidden ${index}`]}));
  const known={...original.continuity.entities[0],id:'known',name:'Ada del Bosque',aliases:['Adita']};
  const snapshot={...original,continuity:{...original.continuity,entities:[...future,known],
   mentions:[...future.map(entity=>({documentId:'chapter-18',entityId:entity.id})),{documentId:'chapter-1',entityId:known.id}],
  }};
  const raw=buildNarrativeContext({profile:'CONTINUATION',projectId:snapshot.timelineEvents[0].projectId,projectTitle:'Fixture',documentId:'chapter-4',documentTitle:'Chapter 4',locale:'es-CO',documentText:'Se abre la puerta.',selectedText:null,execution:execution(snapshot)});
  const context=applyContextBudget(raw);
  expect(raw.story.entities.map(entity=>entity.id)).toEqual(['known']);
  expect(context.story.knowledge?.aliases).toEqual([{entityId:'known',canonicalName:known.name,aliases:known.aliases}]);
  expect(JSON.stringify(context)).not.toContain('Unseen');
 });

 it('keeps explicit excerpt references without guessing an order for an unplaced document',()=>{
  const snapshot=fixture();
  const build=(text:string)=>applyContextBudget(buildNarrativeContext({profile:'CONTINUATION',projectId:snapshot.timelineEvents[0].projectId,projectTitle:'Fixture',documentId:'unplaced',documentTitle:'Unplaced',locale:'es-CO',documentText:text,selectedText:null,execution:execution(snapshot)}));
  expect(build('Sin referencias.').story.knowledge?.aliases).toEqual([]);
  const mentioned=build('@Character 1 abre la puerta.');
  expect(mentioned.story.entities.map(entity=>entity.id)).toEqual(['character-1']);
  expect(mentioned.story.knowledge?.aliases.map(identity=>identity.entityId)).toEqual(['character-1']);
  expect(mentioned.narrative.storyOrder).toBeNull();
  expect(JSON.stringify(mentioned)).not.toContain(SECRET);
 });

 it.each(WRITING_ASSISTANT_ACTIONS.map(action=>action.id))('keeps another character secret out of %s context and legacy headers',action=>{
  const snapshot=fixture(),before=JSON.stringify(snapshot);
  const context=applyContextBudget(buildNarrativeContext({profile:profileForAction(action),projectId:snapshot.timelineEvents[0].projectId,
   projectTitle:'Fixture',documentId:'chapter-4',documentTitle:'Chapter 4',locale:'es-CO',documentText:'El personaje abre la puerta.',selectedText:null,execution:execution(snapshot)}));
  expect(context.narrative.povEntityId).toBe('character-1');
  expect(JSON.stringify(context)).not.toContain(SECRET);
  const normalized=normalizeAssistantRequest({action,requestKey:'fixture-only',projectId:context.project.id,documentId:context.document.id,
   projectTitle:'Fixture',documentTitle:'Chapter 4',writingLocale:'es-CO',documentText:context.focus.excerpt,selectedText:null,instruction:'',
   characterNames:['FUTURE CHARACTER'],locationNames:['FUTURE LOCATION'],chapterTitles:['FUTURE REVEAL'],narrativeContext:context});
  expect(JSON.stringify(normalized)).not.toContain('FUTURE REVEAL');
  expect(JSON.stringify(normalized)).not.toContain(SECRET);
  expect(JSON.stringify(snapshot)).toBe(before);
 });

 it('exposes the same fact only at the confirmed acquisition for that POV',()=>{
  const snapshot=fixture();
  const context=buildNarrativeContext({profile:'CONTINUATION',projectId:snapshot.timelineEvents[0].projectId,projectTitle:'Fixture',documentId:'chapter-10',documentTitle:'Chapter 10',locale:'es-CO',documentText:'La revelación.',selectedText:null,execution:execution(snapshot)});
  expect(context.story.knowledge?.facts[0].label).toBe(SECRET);
  expect(context.story.knowledge?.assertions.some(item=>item.status==='KNOWS')).toBe(true);
 });

 it('does not choose the first POV if multiple viewpoints are declared',()=>{
  const snapshot=fixture();
  const withoutOverride={...snapshot,timelineEvents:snapshot.timelineEvents.map(event=>({...event,metadata:{}})),
   continuity:{...snapshot.continuity,mentions:[...snapshot.continuity.mentions,
    {documentId:'chapter-4',entityId:'character-1',roles:['POV']},{documentId:'chapter-4',entityId:'character-2',roles:['POV']} ]}};
  const context=buildNarrativeContext({profile:'CONTINUATION',projectId:snapshot.timelineEvents[0].projectId,projectTitle:'Fixture',documentId:'chapter-4',documentTitle:'Chapter 4',locale:'es-CO',documentText:'Escena ambigua.',selectedText:null,execution:execution(withoutOverride)});
  expect(context.narrative.povEntityId).toBeNull();
  expect(JSON.stringify(context)).not.toContain(SECRET);
  expect(context.unknowns.some(reason=>reason.includes('POV'))).toBe(true);
 });

 it('preserves a deterministic canonical build and source through repeated compilation',()=>{
  const snapshot=fixture(),before=JSON.stringify(snapshot),projectId=snapshot.timelineEvents[0].projectId;
  const input={projectId,context:snapshot.continuity,snapshot,now:NOW};
  const first=compileStoryFoundation(input),second=compileStoryFoundation(input);
  expect(first.findings.map(item=>[item.id,item.fingerprint])).toEqual(second.findings.map(item=>[item.id,item.fingerprint]));
  expect(new Set(first.findings.map(item=>item.id)).size).toBe(first.findings.length);
  expect(JSON.stringify(snapshot)).toBe(before);
 });
});
