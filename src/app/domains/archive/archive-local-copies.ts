import type { ProjectExportBundle, ProjectExportDocument } from '../export/project-export.models';
import type { OfflineRecord } from '../offline/offline.models';

/** Keep remote and unacknowledged local prose as separate archive documents.
 * Never consume the outbox or turn a pending edit into a server acknowledgement. */
export function withLocalArchiveCopies(bundle: ProjectExportBundle, records: readonly OfflineRecord[], owner: string): {
  bundle: ProjectExportBundle; localCopies: number;
} {
  const pending=records.filter(r=>r.userId===owner&&r.projectId===bundle.project.id
    &&(r.kind==='CHAPTER'||r.kind==='SCENE')&&r.syncState!=='SYNCED'&&r.payload['deleted']!==true);
  const remoteIds=new Set(bundle.documents.map(d=>d.id));
  const localParents=new Map(pending.filter(r=>r.remoteId&&!remoteIds.has(r.remoteId)).map(r=>[r.remoteId!,`local:${r.localId}`]));
  const copies:ProjectExportDocument[]=pending.map(record=>{
    const p=record.payload;
    if(typeof p['content']!=='string')throw new Error('Un borrador local no se puede leer. No se generó un respaldo incompleto; conserva y revisa la copia local.');
    const json=(value:unknown):Record<string,unknown>=>{
      if(value===undefined||value===null)return {};
      if(typeof value!=='object'||Array.isArray(value))throw new Error('Estructura local dañada: exporta y revisa la copia antes de respaldar.');
      return structuredClone(value as Record<string,unknown>);
    };
    const parent=typeof p['parentId']==='string'?p['parentId']:null;
    return {id:`local:${record.localId}`,parent_id:parent?(localParents.get(parent)??(remoteIds.has(parent)?parent:null)):null,
      document_type:String(p['documentType']??record.kind),title:`${record.title} (copia local pendiente)`,
      summary:typeof p['summary']==='string'?p['summary']:'',plain_text:p['content'],
      content_json:json(p['contentJson']),metadata:json(p['metadata']),
      status:typeof p['status']==='string'?p['status']:'DRAFT',writing_status:typeof p['writingStatus']==='string'?p['writingStatus']:'DRAFT',
      position:typeof p['position']==='number'?p['position']:0,word_count:0,estimated_reading_minutes:0,
      version:record.baseVersion??0,created_at:record.updatedAt,updated_at:record.updatedAt};
  });
  return {bundle:{...bundle,documents:[...bundle.documents,...copies]},localCopies:copies.length};
}
