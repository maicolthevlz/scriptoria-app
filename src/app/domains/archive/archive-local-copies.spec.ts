import { describe, expect, it } from 'vitest';
import type { OfflineRecord } from '../offline/offline.models';
import type { ProjectExportBundle } from '../export/project-export.models';
import { withLocalArchiveCopies } from './archive-local-copies';
import { buildArchive } from './scriptoria-archive.serializer';
import { parseCanonicalProject } from './scriptoria-archive.parser';
import { readArchiveEnvelope } from './scriptoria-archive.models';

const record=(patch:Partial<OfflineRecord>={}):OfflineRecord=>({localId:'local-A',userId:'owner',projectId:'p',remoteId:'server-doc',
 kind:'CHAPTER',title:'Capítulo',payload:{content:'LOCAL 🔥 e\u0301\r\n終  ',contentJson:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'LOCAL 🔥 e\u0301\r\n終  '}]}]},metadata:{role:'POV',specialized:{panel:'keep'}}},
 baseVersion:3,serverUpdatedAt:null,syncState:'CONFLICT',lastError:'Review',updatedAt:'2026-10-15T00:00:00Z',...patch});
const fixture=()=>({format:'scriptoria-project',version:3,exportedAt:'now',project:{id:'p',title:'Fixture',projectType:'BOOK',secondaryGenres:[]},modules:[],definitions:{entityTypes:[],fields:[]},entities:[],documentVersions:[],
documents:[{id:'server-doc',parent_id:null,document_type:'CHAPTER',title:'Server',plain_text:'REMOTE',summary:'',content_json:{},metadata:{remote:true},status:'DRAFT',writing_status:'DRAFT',position:0,word_count:1,estimated_reading_minutes:1,version:3,created_at:'now',updated_at:'now'}],
writing:{sessions:[],revisionMarks:[]},media:{binaryFilesIncluded:false,restoreNote:'',assets:[]},ideas:[],timeline:{events:[],participations:[],continuityStates:[]},plot:{threads:[],beats:[],entityLinks:[]},relations:{entities:[],documents:[]}} as unknown as ProjectExportBundle);

describe('P0.4 backup includes unacknowledged prose without replacing remote copies',()=>{
 it('preserves both copies and does not mutate records or consume their outbox state',()=>{
  const bundle=fixture(),draft=record(),before=structuredClone(draft);
  const captured=withLocalArchiveCopies(bundle,[draft],'owner');
  expect(captured.localCopies).toBe(1);expect(captured.bundle.documents.map(d=>d.plain_text)).toEqual(['REMOTE',draft.payload['content']]);
  expect(captured.bundle.documents[1].content_json).toEqual(draft.payload['contentJson']);
  expect(captured.bundle.documents[1].metadata).toEqual(draft.payload['metadata']);
  expect(draft).toEqual(before);expect(bundle.documents).toHaveLength(1);
 });
 it('survives the real serializer/envelope/parser with exact characters and rich metadata',()=>{
  const captured=withLocalArchiveCopies(fixture(),[record()],'owner');
  const archive=buildArchive({bundle:captured.bundle,dna:null,appVersion:'test'}),read=readArchiveEnvelope(JSON.stringify(archive));
  expect(read.ok).toBe(true);if(!read.ok)throw Error(read.message);
  const parsed=parseCanonicalProject(read.body).project;
  expect(parsed.manuscript.map(d=>d.text)).toContain(record().payload['content']);
  expect(parsed.manuscript.find(d=>d.text===record().payload['content'])?.metadata).toEqual(record().payload['metadata']);
 });
 it('isolates accounts/projects and excludes only acknowledged or deleted local copies',()=>{
  const rows=[record(),record({userId:'other'}),record({projectId:'other'}),record({syncState:'SYNCED'}),record({payload:{deleted:true,content:'deleted'}})];
  expect(withLocalArchiveCopies(fixture(),rows,'owner').localCopies).toBe(1);
 });
 it('keeps local-only parent/child references without manufacturing remote IDs',()=>{
  const parent=record({localId:'a',remoteId:'new-parent'}),child=record({localId:'b',remoteId:'new-child',payload:{...record().payload,parentId:'new-parent'}});
  const docs=withLocalArchiveCopies(fixture(),[parent,child],'owner').bundle.documents;
  expect(docs.find(d=>d.id==='local:b')?.parent_id).toBe('local:a');
 });
 it('rejects unreadable local content instead of claiming a successful empty backup',()=>{
  expect(()=>withLocalArchiveCopies(fixture(),[record({payload:{content:null}})],'owner')).toThrow(/incompleto/);
  expect(()=>withLocalArchiveCopies(fixture(),[record({payload:{content:'keep',contentJson:'broken'}})],'owner')).toThrow(/dañada/);
 });
});
