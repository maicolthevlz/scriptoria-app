import { detectImageMimeType } from '../media/media.models';
/** Complete narrative snapshot. Never contains auth sessions, memberships, billing or secrets. */
export const RECOVERY_TABLES = ['entity_type_definitions','field_definitions','project_modules','documents','entities','media_assets','document_versions','entity_relations','timeline_events','timeline_event_entities','story_threads','story_thread_beats','story_thread_entities','document_entity_links','continuity_states','quick_ideas','writing_sessions','document_revision_marks'] as const;
export const RECOVERY_EXTENSION_TABLES=['project_tags','document_tags','project_ai_memory','story_canon_contracts','narrative_review_runs','document_review_findings','story_compiler_runs','story_compiler_project_state','story_compiler_findings','story_compiler_exceptions'] as const;
export const ALL_RECOVERY_TABLES=[...RECOVERY_TABLES,...RECOVERY_EXTENSION_TABLES] as const;
export type RecoveryTable = typeof RECOVERY_TABLES[number];
export type RecoveryRow = Record<string, unknown>;
export interface RecoverySnapshot { project: RecoveryRow; tables: Record<RecoveryTable, RecoveryRow[]> & Partial<Record<typeof RECOVERY_EXTENSION_TABLES[number],RecoveryRow[]>>; }
export interface RecoveryBinary { id:string; mime:string; size:number; sha256:string; base64:string; }
export interface ProjectRecoveryBackup {
  format:'scriptoria-recovery'; version:1|2|3; createdAt:string; scope:'narrative-and-images';
  snapshot:RecoverySnapshot; images:RecoveryBinary[]; sha256:string;
  /** v2 keeps conflicting/unsent local branches separately; never overwrites server data. */
  localCopies?:RecoveryRow[];
  pendingImages?:Array<RecoveryBinary & {input:RecoveryRow}>;
}
export const MAX_RECOVERY_BYTES=128*1024*1024;
const encoder=new TextEncoder();
async function verifyImageType(bytes:Uint8Array,mime:string):Promise<void>{
 const detected=await detectImageMimeType(new Blob([new Uint8Array(bytes).buffer]));
 const gif=mime==='image/gif'&&['GIF87a','GIF89a'].includes(new TextDecoder().decode(bytes.subarray(0,6)));
 if(detected!==mime&&!gif)fail('contenido y tipo de imagen no coinciden');
}
export function canonicalJson(value:unknown):string {
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonicalJson).join(',')+']';
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonicalJson((value as RecoveryRow)[k])).join(',')+'}';
}
export async function recoveryHash(value:string|Uint8Array):Promise<string>{
 const bytes=typeof value==='string'?encoder.encode(value):new Uint8Array(value);
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.buffer)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function encodeRecoveryBytes(bytes:Uint8Array):string {let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
export function decodeRecoveryBytes(base64:string):Uint8Array {return Uint8Array.from(atob(base64),c=>c.charCodeAt(0));}
function fail(reason:string):never {throw new Error('Respaldo no válido: '+reason);}
function object(v:unknown):v is RecoveryRow{return !!v&&typeof v==='object'&&!Array.isArray(v);}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Full preflight before ANY write. Reject unknown sections instead of silently dropping data. */
export function validateRecoverySnapshot(snapshot:RecoverySnapshot):void {
 if(!object(snapshot)||!object(snapshot.project)||!object(snapshot.tables)||!uuid.test(String(snapshot.project['id'])))fail('estructura de proyecto');
 if(RECOVERY_TABLES.some(t=>!Object.hasOwn(snapshot.tables,t))||Object.keys(snapshot.tables).some(t=>!ALL_RECOVERY_TABLES.includes(t as typeof ALL_RECOVERY_TABLES[number])))fail('secciones incompletas o desconocidas');
 const ids=new Map<string,Set<string>>();let total=0;
 for(const table of ALL_RECOVERY_TABLES){
  const rows=snapshot.tables[table]??[];if(!Array.isArray(rows))fail('tabla '+table);
  total+=rows.length;if(total>10000)fail('más de 10.000 registros');
  const seen=new Set<string>();ids.set(table,seen);const composite=new Set<string>();
  for(const row of rows){
   if(!object(row))fail('registro');
   if('project_id' in row&&row['project_id']!==snapshot.project['id'])fail('registro de otra obra');
   if('id' in row){const id=String(row['id']);if(!uuid.test(id)||seen.has(id))fail('identificador duplicado');seen.add(id);}
   else {const key=canonicalJson(Object.fromEntries(Object.entries(row).filter(([key])=>key.endsWith('_id')&&key!=='project_id')));if(composite.has(key))fail('enlace duplicado');composite.add(key);}
  }
 }
 const ref=(row:RecoveryRow,key:string,table:string)=>{const id=row[key];if(id!=null&&!ids.get(table)?.has(String(id)))fail('referencia '+key+' en '+table);};
 for(const row of snapshot.tables.field_definitions)ref(row,'entity_type_id','entity_type_definitions');
 for(const row of snapshot.tables.project_modules)ref(row,'entity_type_id','entity_type_definitions');
 for(const row of snapshot.tables.documents)ref(row,'parent_id','documents');
 for(const row of snapshot.tables.entities){ref(row,'entity_type_id','entity_type_definitions');ref(row,'cover_media_id','media_assets');}
 for(const row of snapshot.tables.media_assets){ref(row,'entity_id','entities');ref(row,'document_id','documents');if(!['image/png','image/jpeg','image/webp','image/gif'].includes(String(row['mime_type'])))fail('formato de imagen');}
 for(const row of snapshot.tables.document_versions)ref(row,'document_id','documents');
 for(const row of snapshot.tables.entity_relations){ref(row,'source_entity_id','entities');ref(row,'target_entity_id','entities');}
 for(const row of snapshot.tables.timeline_events){ref(row,'location_entity_id','entities');ref(row,'document_id','documents');}
 for(const row of snapshot.tables.timeline_event_entities){ref(row,'event_id','timeline_events');ref(row,'entity_id','entities');}
 for(const row of snapshot.tables.story_thread_beats){ref(row,'story_thread_id','story_threads');ref(row,'document_id','documents');ref(row,'timeline_event_id','timeline_events');ref(row,'caused_by_beat_id','story_thread_beats');}
 for(const row of snapshot.tables.story_thread_entities){ref(row,'story_thread_id','story_threads');ref(row,'entity_id','entities');}
 for(const row of snapshot.tables.document_entity_links){ref(row,'document_id','documents');ref(row,'entity_id','entities');}
 for(const row of snapshot.tables.continuity_states){for(const k of ['subject_entity_id','value_entity_id'])ref(row,k,'entities');for(const k of ['starts_at_event_id','ends_at_event_id'])ref(row,k,'timeline_events');for(const k of ['starts_at_document_id','ends_at_document_id'])ref(row,k,'documents');}
 for(const row of snapshot.tables.quick_ideas){ref(row,'media_asset_id','media_assets');ref(row,'converted_entity_id','entities');ref(row,'converted_document_id','documents');ref(row,'converted_event_id','timeline_events');}
 for(const table of ['writing_sessions','document_revision_marks'] as const)for(const row of snapshot.tables[table])ref(row,'document_id','documents');
 for(const k of ['cover_media_id','representative_media_id'])ref(snapshot.project,k,'media_assets');
 for(const row of snapshot.tables.document_tags??[]){ref(row,'document_id','documents');ref(row,'tag_id','project_tags');}
 for(const row of snapshot.tables.project_ai_memory??[]){ref(row,'source_document_id','documents');ref(row,'source_entity_id','entities');}
 for(const row of snapshot.tables.story_canon_contracts??[]){ref(row,'active_from_event_id','timeline_events');ref(row,'active_until_event_id','timeline_events');ref(row,'supersedes_id','story_canon_contracts');}
 for(const table of ['narrative_review_runs','document_review_findings'] as const)for(const row of snapshot.tables[table]??[])ref(row,'document_id','documents');
 for(const row of snapshot.tables.story_compiler_findings??[]){ref(row,'current_run_id','story_compiler_runs');ref(row,'chapter_id','documents');ref(row,'scene_id','documents');}
 for(const row of snapshot.tables.story_compiler_project_state??[])ref(row,'current_run_id','story_compiler_runs');
 for(const row of snapshot.tables.story_compiler_exceptions??[])ref(row,'entity_id','entities');
 orderRecoveryDocuments(snapshot.tables.documents); // Detect cycles, including self-parenting.
}
export function orderRecoveryDocuments(rows:RecoveryRow[]):RecoveryRow[]{
 const todo=[...rows],out:RecoveryRow[]=[],done=new Set<unknown>();
 while(todo.length){const index=todo.findIndex(r=>r['parent_id']==null||done.has(r['parent_id']));if(index<0)fail('ciclo en capítulos');const [row]=todo.splice(index,1);out.push(row);done.add(row['id']);}return out;
}
export async function createRecoveryBackup(snapshot:RecoverySnapshot,load:(row:RecoveryRow)=>Promise<Uint8Array>,local:{copies?:RecoveryRow[];images?:Array<RecoveryBinary & {input:RecoveryRow}>}={}):Promise<ProjectRecoveryBackup>{
 validateRecoverySnapshot(snapshot);const images:RecoveryBinary[]=[];let total=encoder.encode(canonicalJson(snapshot)).length;
 for(const row of snapshot.tables.media_assets){
  // O1 variants currently point at the same source. Unknown extra objects must
  // never be silently omitted from a supposedly complete backup.
  for(const value of Object.values((row['variants']??{}) as RecoveryRow))if(object(value)&&value['objectKey']&&value['objectKey']!==row['object_key'])fail('variante independiente no compatible');
  const bytes=await load(row);if(bytes.length!==Number(row['size_bytes'])||bytes.length<64||bytes.length>5*1024*1024)fail('tamaño de imagen');
  const sha256=await recoveryHash(bytes);if(row['checksum']&&row['checksum']!==sha256)fail('hash original de imagen');
  await verifyImageType(bytes,String(row['mime_type']));
  total+=Math.ceil(bytes.length/3)*4;if(total>MAX_RECOVERY_BYTES)fail('límite de 128 MiB');
  images.push({id:String(row['id']),mime:String(row['mime_type']),size:bytes.length,sha256,base64:encodeRecoveryBytes(bytes)});
 }
 const captured=structuredClone(snapshot);for(const table of RECOVERY_EXTENSION_TABLES)captured.tables[table]??=[];
 const body={format:'scriptoria-recovery' as const,version:3 as const,createdAt:new Date().toISOString(),scope:'narrative-and-images' as const,snapshot:captured,images,localCopies:local.copies??[],pendingImages:local.images??[]};
 // IndexedDB can retain undefined fields and Date objects in local drafts.
 // Hash exactly the JSON representation that is written to the portable file.
 const serialized=JSON.parse(JSON.stringify(body)) as typeof body;
 const backup={...serialized,sha256:await recoveryHash(canonicalJson(serialized))};
 return readRecoveryBackup(JSON.stringify(backup));
}
export async function readRecoveryBackup(raw:string):Promise<ProjectRecoveryBackup>{
 if(encoder.encode(raw).length>MAX_RECOVERY_BYTES)fail('archivo demasiado grande');
 let value:unknown;try{value=JSON.parse(raw);}catch{fail('archivo incompleto o JSON inválido');}
 if(!object(value)||value['format']!=='scriptoria-recovery'||![1,2,3].includes(value['version'] as number)||value['scope']!=='narrative-and-images')fail('versión no compatible');
 const backup=value as unknown as ProjectRecoveryBackup;const {sha256,...body}=backup;
 if(!/^[a-f0-9]{64}$/.test(sha256)||await recoveryHash(canonicalJson(body))!==sha256)fail('hash del archivo');
 validateRecoverySnapshot(backup.snapshot);
 if(backup.version===3&&RECOVERY_EXTENSION_TABLES.some(t=>!Object.hasOwn(backup.snapshot.tables,t)))fail('extensiones narrativas incompletas');
 if(!Array.isArray(backup.images)||backup.images.length!==backup.snapshot.tables.media_assets.length)fail('imágenes incompletas');
 const seen=new Set<string>();for(const image of backup.images){
  const row=backup.snapshot.tables.media_assets.find(r=>r['id']===image.id);if(!row||seen.has(image.id))fail('imagen duplicada o desconocida');seen.add(image.id);
  const bytes=decodeRecoveryBytes(image.base64);if(bytes.length!==image.size||image.size!==Number(row['size_bytes'])||image.mime!==row['mime_type']||await recoveryHash(bytes)!==image.sha256)fail('integridad de imagen');
  await verifyImageType(bytes,image.mime);
 }
 if(backup.version>=2){
  if(!Array.isArray(backup.localCopies)||!Array.isArray(backup.pendingImages)||backup.localCopies.length>10000||backup.pendingImages.length>1000)fail('copias locales incompletas');
  for(const copy of backup.localCopies)if(!object(copy)||copy['projectId']!==backup.snapshot.project['id']||!object(copy['payload']))fail('copia local de otro proyecto');
  const pending=new Set<string>();for(const image of backup.pendingImages){if(!image||pending.has(image.id)||image.input?.['projectId']!==backup.snapshot.project['id']||image.size>5*1024*1024||image.size<64||!['image/png','image/jpeg','image/webp','image/gif'].includes(image.mime))fail('imagen pendiente inválida');pending.add(image.id);const bytes=decodeRecoveryBytes(image.base64);if(bytes.length!==image.size||await recoveryHash(bytes)!==image.sha256)fail('hash de imagen pendiente');await verifyImageType(bytes,image.mime);}
 }
 return backup;
}
/** Stable mapping is persisted in the job BEFORE remote writes; retries reuse it. */
export function remapRecoverySnapshot(snapshot:RecoverySnapshot,targetId:string,ownerId:string,map:Record<string,string>):RecoverySnapshot {
 // An exact UUID in prose is still prose. Remap graph identifiers, not text
 // nodes, titles or declared scalar custom fields that happen to contain it.
 const textKeys=new Set(['plain_text','text','title','name','subtitle','summary','description','content','notes','note','reason','message','explanation','fragment','suggestion','before_text','after_text','label','source_label','target_label','alt_text','tagline']);
 const jsonFields=new Set(['data','config','cover_config','content_json','metadata','options','validation','selection_json','analysis_json','structured_data','condition','constraint_data','scope','exceptions','manifest_json','summary_json','metrics_json','entities_json','evidence_json','source_locations_json','metadata_json','condition_json','valid_from_json','valid_until_json','checklist']);
 const rewrite=(v:unknown,key:string,literals:ReadonlySet<string>):unknown=>typeof v==='string'?(!literals.has(key)&&Object.hasOwn(map,v)?map[v]:v):Array.isArray(v)?v.map(x=>rewrite(x,key,literals)):object(v)?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,rewrite(x,k,literals)])):v;
 const row=(value:RecoveryRow):RecoveryRow=>{
  const literals=new Set(textKeys);
  for(const field of snapshot.tables.field_definitions)if(field['entity_type_id']===value['entity_type_id']&&!['ENTITY_REFERENCE','ENTITY_REFERENCE_LIST','IMAGE'].includes(String(field['field_type'])))literals.add(String(field['field_key']));
  return Object.fromEntries(Object.entries(value).map(([key,v])=>[key,
   (key==='id'||key.endsWith('_id')||key.endsWith('_ref'))&&typeof v==='string'&&Object.hasOwn(map,v)?map[v]:
   jsonFields.has(key)?rewrite(v,key,key==='data'?literals:textKeys):structuredClone(v)
  ]));
 };
 const result:RecoverySnapshot={project:row(snapshot.project),tables:Object.fromEntries(ALL_RECOVERY_TABLES.map(table=>[table,(snapshot.tables[table]??[]).map(row)])) as RecoverySnapshot['tables']};
 result.project={...result.project,id:targetId,user_id:ownerId,creation_key:targetId,cover_url:null,privacy:'PRIVATE',status:'ACTIVE',template_id:null,deleted_at:null,archived_at:null};
 for(const table of ALL_RECOVERY_TABLES)for(const row of result.tables[table]??=[]){
  if(table!=='field_definitions')row['project_id']=targetId;
  if('user_id' in row)row['user_id']=ownerId;if('created_by' in row)row['created_by']=ownerId;if('owner_user_id' in row)row['owner_user_id']=ownerId;
  if(table==='media_assets'){row['storage_provider']='SUPABASE';row['storage_bucket']='project-media';row['storage_path']=`${ownerId}/${targetId}/recovery/${row['id']}`;row['object_key']=null;row['variants']={};}
 }
 result.tables.documents=orderRecoveryDocuments(result.tables.documents);
 result.tables.story_canon_contracts=orderRecoveryDocuments((result.tables.story_canon_contracts??[]).map(row=>({...row,parent_id:row['supersedes_id']}))).map(({parent_id,...row})=>row);return result;
}
