import {describe,expect,it} from 'vitest';
import {createStoryValidationCorpus} from './story-compiler.validation-corpus';
import {buildStoryKnowledgeGraph} from './story-knowledge';
import {compileStoryFoundation} from './story-compiler.engine';
import type {ContinuityState} from '../timeline/timeline.models';
import type {StoryCompilerSnapshot} from './story-compiler.snapshot';
import {scopeKnowledgeForScene} from '../assistant/knowledge-boundaries';
import {inspectorKnowledgeRows} from './narrative-inspector.models';

const RULE='KNOWLEDGE_FACT_DEFINITION_CONFLICT_001';
const NOW='2026-10-21T12:00:00Z';
const base=createStoryValidationCorpus({kind:'SMALL',chapters:20,characters:3,locations:2,events:20,threads:2}).snapshot;
const projectId=base.timelineEvents[0].projectId;
function declaration(id:string,data:Record<string,unknown>={},character='character-1'):ContinuityState{
 return {id,projectId,subjectEntityId:character,subjectName:character,propertyKey:'KNOWLEDGE',valueEntityId:null,valueEntityName:null,
  valueData:{factId:'one-fact',fact:'La torre está abierta',truthStatus:'TRUE',epistemicStatus:'KNOWS',...data},
  startsAtEventId:'event-1',endsAtEventId:null,notes:null,createdAt:new Date(NOW),updatedAt:new Date(NOW)};
}
const snapshot=(states:readonly ContinuityState[]):StoryCompilerSnapshot=>({...base,timelineStates:states,coverage:{...base.coverage,knowledge:true,pov:true}});
const compile=(source:StoryCompilerSnapshot,previous?:ReturnType<typeof compileStoryFoundation>)=>compileStoryFoundation({projectId,context:source.continuity,snapshot:source,now:NOW,
 ...(previous?{previousManifest:previous.manifest,previousFindings:previous.findings}:{})});

describe('fact declaration reconciliation — canonical graph, not a second fact store',()=>{
 it('is independent of source ordering and preserves every declaration ID',()=>{
  const a=declaration('a'),b=declaration('b',{truthStatus:'FALSE'}),c=declaration('c');
  const orders=[[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]];
  const graphs=orders.map(rows=>buildStoryKnowledgeGraph(snapshot(rows)).facts);
  for(const graph of graphs)expect(graph).toEqual(graphs[0]);
  expect(graphs[0][0].truthStatus).toBe('UNKNOWN');
  expect(graphs[0][0].reconciliation).toMatchObject({status:'CONFLICTING',conflicts:['TRUTH'],sourceStateIds:['a','b','c']});
 });
 it('does not turn a later TRUE row into a resolution of TRUE/FALSE/TRUE',()=>{
  const fact=buildStoryKnowledgeGraph(snapshot([declaration('a'),declaration('b',{truthStatus:'FALSE'}),declaration('c')])).facts[0];
  expect(fact.truthStatus).toBe('UNKNOWN');
 });
 it('does not choose one of two incompatible labels sharing an explicit ID',()=>{
  const fact=buildStoryKnowledgeGraph(snapshot([declaration('a'),declaration('b',{fact:'La torre está cerrada'})])).facts[0];
  expect(fact.reconciliation?.conflicts).toContain('LABEL');
  expect(fact.label).not.toContain('abierta');
  expect(fact.label).not.toContain('cerrada');
 });
 it('compares full labels before the 240 character presentation cap',()=>{
  const prefix='x'.repeat(240);
  const fact=buildStoryKnowledgeGraph(snapshot([declaration('a',{fact:prefix+'uno'}),declaration('b',{fact:prefix+'dos'})])).facts[0];
  expect(fact.reconciliation?.conflicts).toContain('LABEL');
 });
 it('does not confuse accented words with different meanings',()=>{
  const fact=buildStoryKnowledgeGraph(snapshot([declaration('a',{fact:'El papa vive'}),declaration('b',{fact:'El papá vive'})])).facts[0];
  expect(fact.reconciliation?.conflicts).toContain('LABEL');
 });
 it('keeps legacy fact IDs stable but surfaces an accented-label collision instead of overwriting it',()=>{
  const source=snapshot([declaration('a',{factId:null,fact:'El papa vive'}),declaration('b',{factId:null,fact:'El papá vive'})]);
  const facts=buildStoryKnowledgeGraph(source).facts;
  expect(facts).toHaveLength(1);
  expect(facts[0].id).toMatch(/^fact_/);
  expect(facts[0].reconciliation?.conflicts).toContain('LABEL');
  expect(facts[0].reconciliation?.sourceStateIds).toEqual(['a','b']);
 });
 it('accepts Unicode, spacing and case variants without fabricating a conflict',()=>{
  const a=declaration('a',{fact:'  La torre está abierta  ',truthStatus:'UNKNOWN'}),b=declaration('b',{fact:'LA  TORRE ESTA\u0301 ABIERTA'});
  const first=buildStoryKnowledgeGraph(snapshot([a,b])).facts[0],second=buildStoryKnowledgeGraph(snapshot([b,a])).facts[0];
  expect(first).toEqual(second);
  expect(first.truthStatus).toBe('TRUE');
  expect(first.reconciliation?.status).toBe('CONSISTENT');
 });
 it('does not arbitrarily choose a reader reveal among incompatible declarations',()=>{
  const source=snapshot([declaration('a',{isSecret:true,readerRevealEventId:'event-1'}),declaration('b',{isSecret:true,readerRevealEventId:'event-10'})]);
  const graph=buildStoryKnowledgeGraph(source),scoped=scopeKnowledgeForScene(graph,source.timelineEvents,'event-20','character-1');
  expect(graph.facts[0].readerRevealEventId).toBeNull();
  expect(graph.facts[0].reconciliation?.conflicts).toContain('READER_REVEAL');
  expect(JSON.stringify(scoped)).not.toContain('La torre está abierta');
 });
 it('does not treat an unplaced secret reveal as confirmed by another row',()=>{
  const source=snapshot([declaration('a',{isSecret:true}),declaration('b',{isSecret:true,readerRevealEventId:'event-1'})]);
  const graph=buildStoryKnowledgeGraph(source);
  expect(graph.facts[0].readerRevealEventId).toBeNull();
  expect(scopeKnowledgeForScene(graph,source.timelineEvents,'event-20','character-1').facts[0].label).not.toContain('abierta');
 });
 it('withholds all ambiguous alias variants, not just the first one',()=>{
  const source=snapshot([declaration('a',{kind:'ALIAS',aliasEntityId:'character-1',alias:'La Vigía'}),declaration('b',{kind:'ALIAS',aliasEntityId:'character-2',alias:'La Reina'})]);
  const graph=buildStoryKnowledgeGraph(source);
  const aliases={...graph,aliases:[{entityId:'character-1',canonicalName:'Ada',aliases:['La Vigi\u0301a','La Reina','A']}]};
  expect(graph.facts[0].reconciliation?.conflicts).toContain('ALIAS');
  expect(scopeKnowledgeForScene(aliases,source.timelineEvents,'event-2','character-1').aliases[0].aliases).toEqual(['A']);
 });
 it('marks active assertions as conflicting in Musa and the existing inspector, without mutating source',()=>{
  const source=snapshot([declaration('a'),declaration('b',{truthStatus:'FALSE'})]),before=JSON.stringify(source);
  const context=scopeKnowledgeForScene(buildStoryKnowledgeGraph(source),source.timelineEvents,'event-2','character-1');
  expect(context.assertions.every(item=>item.status==='CONFLICTING')).toBe(true);
  expect(context.facts[0].truthStatus).toBe('UNKNOWN');
  expect(context.facts[0].label).not.toContain('abierta');
  expect(inspectorKnowledgeRows(source,'character-1','event-2').every(item=>item.status==='CONFLICTING')).toBe(true);
  expect(JSON.stringify(source)).toBe(before);
 });
 it('emits one stable finding with source IDs and locators, independent of row order',()=>{
  const rows=[declaration('a'),declaration('b',{truthStatus:'FALSE'},'character-2')];
  const first=compile(snapshot(rows)).findings.filter(item=>item.ruleId===RULE),second=compile(snapshot([...rows].reverse())).findings.filter(item=>item.ruleId===RULE);
  expect(first).toHaveLength(1);
  expect(first.map(item=>[item.id,item.fingerprint])).toEqual(second.map(item=>[item.id,item.fingerprint]));
  expect(first[0].metadata).toMatchObject({factId:'one-fact',sourceStateIds:['a','b']});
  expect(first[0].evidence.map(item=>item.metadata['continuityStateId'])).toEqual(['a','b']);
  expect(first[0].sourceLocations.every(item=>item.eventId==='event-1')).toBe(true);
 });
 it('resolves after an explicit correction; incremental output equals full output and restores the same finding on regression',()=>{
  const a=declaration('a'),b=declaration('b',{truthStatus:'FALSE'},'character-2');
  const initial=compile(snapshot([a,b]));
  expect(initial.findings.some(item=>item.ruleId===RULE)).toBe(true);
  const corrected=snapshot([a,{...b,valueData:{...b.valueData,truthStatus:'TRUE'}}]);
  const incremental=compile(corrected,initial),full=compile(corrected);
  expect(incremental.manifest.executionMode).toBe('INCREMENTAL');
  expect(incremental.findings.filter(item=>item.ruleId===RULE)).toEqual(full.findings.filter(item=>item.ruleId===RULE));
  expect(incremental.resolvedFindings.some(item=>item.ruleId===RULE)).toBe(true);
  const restored=compile(snapshot([a,b]),incremental).findings.find(item=>item.ruleId===RULE);
  expect(restored?.id).toBe(initial.findings.find(item=>item.ruleId===RULE)?.id);
 });
 it('keeps the author decision after recompilation',()=>{
  const source=snapshot([declaration('a'),declaration('b',{truthStatus:'FALSE'})]),first=compile(source);
  const finding=first.findings.find(item=>item.ruleId===RULE);
  expect(finding).toBeDefined();
  const second=compile(source,{...first,findings:first.findings.map(item=>item.ruleId===RULE?{...item,status:'IGNORED' as const}:item)});
  expect(second.findings.find(item=>item.id===finding?.id)?.status).toBe('IGNORED');
 });
 it('invalidates an old engine manifest without losing author decisions or source content',()=>{
  const source=snapshot([declaration('a'),declaration('b',{truthStatus:'FALSE',epistemicStatus:'DOES_NOT_KNOW'})]),before=JSON.stringify(source),first=compile(source);
  const legacy={...first,manifest:{...first.manifest,storyCompilerVersion:'6.0.0'},findings:first.findings.map(item=>({...item,status:'IGNORED' as const}))};
  const next=compile(source,legacy);
  expect(next.manifest.executionMode).toBe('FULL');
  expect(next.findings.find(item=>item.ruleId===RULE)?.status).toBe('IGNORED');
  expect(next.findings.find(item=>item.ruleId==='KNOWLEDGE_STATE_CONFLICT_001')?.status).toBe('IGNORED');
  expect(JSON.stringify(source)).toBe(before);
 });
 it('resolves on deletion of the conflicting declaration and detects its restoration without duplicated IDs',()=>{
  const a=declaration('a'),b=declaration('b',{truthStatus:'FALSE'},'character-2'),first=compile(snapshot([a,b]));
  const removed=compile(snapshot([a]),first);
  expect(removed.findings.some(item=>item.ruleId===RULE)).toBe(false);
  expect(removed.resolvedFindings.some(item=>item.ruleId===RULE)).toBe(true);
  const restored=compile(snapshot([a,b]),removed);
  expect(restored.findings.filter(item=>item.ruleId===RULE)).toHaveLength(1);
  expect(new Set(restored.findings.map(item=>item.id)).size).toBe(restored.findings.length);
 });
});
