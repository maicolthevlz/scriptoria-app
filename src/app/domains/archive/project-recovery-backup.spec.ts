import { describe, expect, it } from 'vitest';
import { ALL_RECOVERY_TABLES, RecoverySnapshot, canonicalJson, createRecoveryBackup, readRecoveryBackup, recoveryHash, validateRecoverySnapshot, remapRecoverySnapshot } from './project-recovery-backup';
import { newRecoveryJob } from './project-recovery-restore';

const id=(n:number)=>'dbf06000-0000-4000-8000-'+String(n).padStart(12,'0');
export function recoveryFixture():RecoverySnapshot {
 const tables=Object.fromEntries(ALL_RECOVERY_TABLES.map(t=>[t,[]])) as unknown as RecoverySnapshot['tables'];
 tables.entity_type_definitions=[{id:id(4),project_id:id(1),type_key:'CHARACTER'}];
 tables.documents=[{id:id(2),project_id:id(1),parent_id:null,title:'Capítulo 🌌',plain_text:'Exacto e\u0301\r\n終  ',content_json:{type:'doc'},metadata:{keep:{all:true}},version:3},{id:id(3),project_id:id(1),parent_id:id(2),title:'Escena'}];
 tables.entities=[{id:id(5),project_id:id(1),entity_type_id:id(4),name:'Ana',cover_media_id:id(7),data:{reference:id(6)}},{id:id(6),project_id:id(1),entity_type_id:id(4),name:'Luis'}];
 tables.entity_relations=[{id:id(8),project_id:id(1),source_entity_id:id(5),target_entity_id:id(6),metadata:{secret:'recuperable'}}];
 tables.media_assets=[{id:id(7),project_id:id(1),entity_id:id(5),document_id:id(3),mime_type:'image/webp',size_bytes:128,variants:{}}];
 return {project:{id:id(1),title:'RECOVERY SYNTHETIC',config:{extension:{preserve:true}}},tables};
}
const bytes=Uint8Array.from({length:128},(_,i)=>i);
bytes.set(new TextEncoder().encode('RIFF'),0);bytes.set(new TextEncoder().encode('WEBP'),8);
describe('integrity checked complete recovery packages',()=>{
 it('roundtrips all narrative records, rich content, relationships and exact image bytes',async()=>{const snapshot=recoveryFixture(),backup=await createRecoveryBackup(snapshot,async()=>bytes);const parsed=await readRecoveryBackup(JSON.stringify(backup));expect(parsed.snapshot).toEqual(snapshot);expect(parsed.images[0].sha256).toBe(await recoveryHash(bytes));});
 it('rejects truncated JSON before restoration',async()=>{const b=await createRecoveryBackup(recoveryFixture(),async()=>bytes);await expect(readRecoveryBackup(JSON.stringify(b).slice(0,-8))).rejects.toThrow('incompleto');});
 it('rejects changed manuscript even with otherwise valid JSON',async()=>{const b=await createRecoveryBackup(recoveryFixture(),async()=>bytes);b.snapshot.tables.documents[0]['plain_text']='corruption';await expect(readRecoveryBackup(JSON.stringify(b))).rejects.toThrow('hash');});
 it('checks binary hashes independently of the outer envelope',async()=>{const b=await createRecoveryBackup(recoveryFixture(),async()=>bytes);b.images[0].base64=btoa('z'.repeat(128));const {sha256,...body}=b;b.sha256=await recoveryHash(canonicalJson(body));await expect(readRecoveryBackup(JSON.stringify(b))).rejects.toThrow('imagen');});
 it('rejects absent sections, duplicate IDs, dangling references and parent cycles',()=>{
  const base=recoveryFixture();const cases=[()=>{delete (base.tables as any).entities;},()=>base.tables.documents.push({...base.tables.documents[0]}),()=>{base.tables.entity_relations[0]['target_entity_id']=id(99);},()=>{base.tables.documents[0]['parent_id']=id(3);}];
  for(const alter of cases){const fresh=recoveryFixture();Object.assign(base,fresh);alter();expect(()=>validateRecoverySnapshot(base)).toThrow();}
 });
 it('rejects unsupported future formats rather than interpreting them as current',async()=>{const b=await createRecoveryBackup(recoveryFixture(),async()=>bytes);await expect(readRecoveryBackup(JSON.stringify({...b,version:999}))).rejects.toThrow('versión');});
 it('creates a stable destination map without reusing source identities',async()=>{const b=await createRecoveryBackup(recoveryFixture(),async()=>bytes),job=newRecoveryJob(b,id(100));expect(job.ids[id(1)]).toBe(job.projectId);expect(Object.values(job.ids)).not.toContain(id(2));expect(new Set(Object.values(job.ids)).size).toBe(Object.keys(job.ids).length);});
 it('preserves ordinary text matching Object prototype property names',()=>{const snapshot=recoveryFixture();snapshot.project['description']='constructor';snapshot.tables.entities[0]['summary']='__proto__';const mapped=remapRecoverySnapshot(snapshot,id(100),id(101),{[id(1)]:id(100)});expect(mapped.project['description']).toBe('constructor');expect(mapped.tables.entities[0]['summary']).toBe('__proto__');});
 it('does not rewrite manuscript, rich text or scalar fields that exactly equal a graph UUID',()=>{const s=recoveryFixture();s.tables.documents[0]['plain_text']=id(5);s.tables.documents[0]['content_json']={type:'doc',content:[{type:'text',text:id(5)}]};s.tables.field_definitions.push({id:id(20),entity_type_id:id(4),field_key:'PAST',field_type:'LONG_TEXT'});s.tables.entities[0]['data']={PAST:id(5),friend:id(6)};const m=remapRecoverySnapshot(s,id(100),id(101),{[id(5)]:id(105),[id(6)]:id(106)});expect(m.tables.documents[0]['plain_text']).toBe(id(5));expect(m.tables.documents[0]['content_json']).toEqual(s.tables.documents[0]['content_json']);expect(m.tables.entities[0]['data']).toEqual({PAST:id(5),friend:id(106)});});
 it('still reads version 1 recovery packages with the original integrity rules',async()=>{const b=await createRecoveryBackup(recoveryFixture(),async()=>bytes);const {sha256,localCopies,pendingImages,...rest}=b;const body={...rest,version:1 as const};const legacy={...body,sha256:await recoveryHash(canonicalJson(body))};expect((await readRecoveryBackup(JSON.stringify(legacy))).snapshot).toEqual(b.snapshot);});
 it('v2 preserves unsent/conflicting branches and verifies pending image bytes',async()=>{const copy={projectId:id(1),title:'Rama sin enviar',payload:{content:'LOCAL 🌌',contentJson:{type:'doc'}}};const pending={id:'pending',mime:'image/webp',size:bytes.length,sha256:await recoveryHash(bytes),base64:btoa(String.fromCharCode(...bytes)),input:{projectId:id(1)}};const b=await createRecoveryBackup(recoveryFixture(),async()=>bytes,{copies:[copy],images:[pending]});const restored=await readRecoveryBackup(JSON.stringify(b));expect(restored.localCopies).toEqual([copy]);expect(restored.pendingImages?.[0]).toEqual(pending);});
 it('hashes the persisted JSON representation of drafts with optional undefined properties',async()=>{const b=await createRecoveryBackup(recoveryFixture(),async()=>bytes,{copies:[{projectId:id(1),title:'Local',localRevision:undefined,payload:{content:'LOCAL 🌌',optional:undefined}}]});expect((await readRecoveryBackup(JSON.stringify(b))).localCopies?.[0]['payload']).toEqual({content:'LOCAL 🌌'});});
});
