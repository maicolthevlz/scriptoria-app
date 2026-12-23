import {stripNul,stripNulDeep} from '../../shared/text/strip-nul';
import { Injectable } from '@angular/core';
import { newLocalId } from '../../domains/offline/local-id';
import { supabase } from '../../core/services';
import { CreateDocumentInput, DocumentEntityLink, DocumentPage, DocumentVersion, NarrativeDocument, SaveDocumentInput, documentMetrics, legacyWritingStatus } from '../../domains/documents/document.models';
import { DocumentListQuery, DocumentRepository } from '../repositories/document.repository';
import { SupabaseMutationNotAppliedError, requireMutationRow } from '../../core/supabase-mutation';
import { ProjectReadInvalidationService } from '../project-read-invalidation.service';

interface DocumentRow{id:string;project_id:string;parent_id:string|null;document_type:NarrativeDocument['documentType'];title:string;summary:string|null;content_json:Record<string,unknown>;plain_text:string|null;status:NarrativeDocument['status'];writing_status?:NarrativeDocument['writingStatus'];position:number;word_count:number;estimated_reading_minutes:number;metadata:Record<string,unknown>;version:number;created_at:string;updated_at:string;}
interface VersionRow{id:string;project_id:string;document_id:string;version:number;title:string;summary:string|null;content_json:Record<string,unknown>;plain_text:string|null;status:NarrativeDocument['status'];writing_status?:NarrativeDocument['writingStatus'];metadata:Record<string,unknown>;word_count:number;created_at:string;}
const mapDocument=(row:DocumentRow):NarrativeDocument=>({id:row.id,projectId:row.project_id,parentId:row.parent_id,documentType:row.document_type,title:row.title,summary:row.summary,contentJson:row.content_json,plainText:row.plain_text??'',status:row.status,writingStatus:row.writing_status??legacyWritingStatus(row.status),position:row.position,wordCount:row.word_count,estimatedReadingMinutes:row.estimated_reading_minutes,metadata:row.metadata??{},version:row.version,createdAt:new Date(row.created_at),updatedAt:new Date(row.updated_at)});
const mapVersion=(row:VersionRow):DocumentVersion=>({id:row.id,projectId:row.project_id,documentId:row.document_id,version:row.version,title:row.title,summary:row.summary,contentJson:row.content_json,plainText:row.plain_text??'',status:row.status,writingStatus:row.writing_status??legacyWritingStatus(row.status),metadata:row.metadata??{},wordCount:row.word_count,createdAt:new Date(row.created_at)});

@Injectable({providedIn:'root'})export class SupabaseDocumentRepository extends DocumentRepository{
  constructor(private readonly invalidation:ProjectReadInvalidationService){super();}
  override async list(query:DocumentListQuery):Promise<DocumentPage>{const page=Math.max(0,query.page??0);const pageSize=Math.min(50,Math.max(1,query.pageSize??30));const from=page*pageSize;let request=supabase.from('documents').select('*').eq('project_id',query.projectId);if(query.documentType)request=request.eq('document_type',query.documentType);if(query.parentId===null)request=request.is('parent_id',null);else if(query.parentId)request=request.eq('parent_id',query.parentId);request=query.status?request.eq('status',query.status):request.neq('status','TRASHED');if(query.writingStatus)request=request.eq('writing_status',query.writingStatus);if(query.search?.trim())request=request.ilike('title',`%${query.search.trim().replaceAll('%','\\%').replaceAll('_','\\_')}%`);const{data,error}=await request.order('position').order('updated_at',{ascending:false}).range(from,from+pageSize);if(error)throw error;const rows=(data??[])as DocumentRow[];return{items:rows.slice(0,pageSize).map(mapDocument),page,pageSize,hasMore:rows.length>pageSize};}
  override async get(projectId:string,documentId:string):Promise<NarrativeDocument>{const{data,error}=await supabase.from('documents').select('*').eq('project_id',projectId).eq('id',documentId).single();if(error)throw error;return mapDocument(data as DocumentRow);}
  override async create(input:CreateDocumentInput):Promise<NarrativeDocument>{let order=supabase.from('documents').select('position').eq('project_id',input.projectId).eq('document_type',input.documentType).order('position',{ascending:false}).limit(1);order=input.parentId?order.eq('parent_id',input.parentId):order.is('parent_id',null);const{data:last,error:orderError}=await order.maybeSingle();if(orderError)throw orderError;const{data,error}=await supabase.from('documents').insert({id:input.id??newLocalId(),project_id:input.projectId,parent_id:input.parentId??null,document_type:input.documentType,title:input.title.trim(),summary:input.summary?.trim()||null,content_json:{type:'doc',content:[{type:'paragraph'}]},plain_text:'',status:'IDEA',writing_status:'NOT_STARTED',position:last?Number(last['position'])+1:0,metadata:input.metadata??{}}).select().single();if(error){if(error.code==='23505'&&input.id)return this.get(input.projectId,input.id);throw error;}const document=mapDocument(data as DocumentRow);this.invalidation.projectChanged(input.projectId);return document;}
  override save(input:SaveDocumentInput):Promise<NarrativeDocument>{return this.persistDocument(input,'save_writer_document');}
  override restoreVersionSnapshot(input:SaveDocumentInput):Promise<NarrativeDocument>{return this.persistDocument(input,'restore_writer_document');}
  private async persistDocument(input:SaveDocumentInput,rpc:'save_writer_document'|'restore_writer_document'):Promise<NarrativeDocument>{const metrics=documentMetrics(stripNul(input.plainText),input.writingLocale);const{data,error}=await supabase.rpc(rpc,{target_project_id:input.projectId,target_document_id:input.documentId,expected_version:input.expectedVersion,new_title:stripNul(input.title),new_summary:stripNul(input.summary),new_content_json:stripNulDeep(input.contentJson),new_plain_text:stripNul(input.plainText),new_status:input.status,new_writing_status:input.writingStatus,new_metadata:input.metadata,new_word_count:metrics.wordCount,new_reading_minutes:metrics.estimatedReadingMinutes});if(error)throw error;const row=Array.isArray(data)?data[0]:data;if(!row)throw new Error('No se pudo guardar el documento.');const document=mapDocument(row as DocumentRow);this.invalidation.projectChanged(input.projectId);return document;}
  override moveToTrash(projectId:string,documentId:string,expectedVersion:number):Promise<void>{return this.changeTrashState(projectId,documentId,expectedVersion,'TRASHED');}
  override restore(projectId:string,documentId:string,expectedVersion:number):Promise<void>{return this.changeTrashState(projectId,documentId,expectedVersion,'DRAFT');}
  private async changeTrashState(projectId:string,documentId:string,expectedVersion:number,status:'TRASHED'|'DRAFT'):Promise<void>{
    if(!Number.isSafeInteger(expectedVersion)||expectedVersion<1)throw {code:'PT409',message:'Falta una revisión válida. Recarga antes de cambiar la papelera.'};
    // PostgREST performs the version predicate and UPDATE atomically. Existing
    // durability triggers increment the revision and snapshot the replaced row.
    const result=await supabase.from('documents').update({status}).eq('project_id',projectId).eq('id',documentId).eq('version',expectedVersion).select('id').maybeSingle();
    if(result.error)throw result.error;
    if(!result.data){
      const current=await this.get(projectId,documentId);
      // Lost ACK / same operation from another tab: exactly one transition and
      // the requested state is already present. Never acknowledge an ABA cycle.
      if(current.version!==expectedVersion+1||current.status!==status)throw {code:'PT409',message:'El documento cambió en otro dispositivo. La operación de papelera no se aplicó.'};
    }
    this.invalidation.projectChanged(projectId);
  }
  /**
   * Reordenar el índice en una sola transacción.
   *
   * Antes era un `Promise.all` sobre los identificadores: arrastrar un capítulo
   * en un índice de veinte costaba veinte peticiones, veinte transacciones y
   * veinte bloqueos sobre la misma fila de `projects`, porque `documents` lleva
   * el disparador que sella la última edición del proyecto. Medido en staging,
   * ese sello era la escritura más repetida de la base de datos.
   *
   * El RPC comprueba lo mismo que comprobaba `requireMutationRow` fila por
   * fila -- que ningún identificador sea ajeno al ámbito -- y conserva el mismo
   * mensaje, para que la interfaz no cambie de texto por un cambio de
   * rendimiento.
   */
  override async reorder(projectId:string,parentId:string|null,documentType:NarrativeDocument['documentType'],orderedIds:readonly string[]):Promise<void>{
    if(!orderedIds.length)return;
    const{error}=await supabase.rpc('reorder_writer_documents',{target_project_id:projectId,target_document_type:documentType,ordered_document_ids:orderedIds,target_parent_id:parentId});
    if(error){
      // Un identificador fuera del ámbito o un índice desfasado es el caso que
      // antes producía «no aplicada» en una de las N escrituras.
      if((error as{code?:string}).code==='22023')throw new SupabaseMutationNotAppliedError('No se pudo reordenar uno de los documentos.');
      throw error;
    }
    this.invalidation.projectChanged(projectId);
  }
  override async listVersions(projectId:string,documentId:string):Promise<DocumentVersion[]>{const{data,error}=await supabase.from('document_versions').select('*').eq('project_id',projectId).eq('document_id',documentId).order('version',{ascending:false}).limit(30);if(error)throw error;return((data??[])as VersionRow[]).map(mapVersion);}
  override async listEntityLinks(projectId:string,documentId:string):Promise<DocumentEntityLink[]>{const{data,error}=await supabase.from('document_entity_links').select('id,entity_id,link_role').eq('project_id',projectId).eq('document_id',documentId);if(error)throw error;const rows=(data??[])as {id:string;entity_id:string;link_role:string}[];if(!rows.length)return[];const entities=await supabase.from('entities').select('id,name,type_key').eq('project_id',projectId).in('id',rows.map(row=>row.entity_id));if(entities.error)throw entities.error;const names=new Map((entities.data??[]).map(item=>[item.id as string,item]));return rows.flatMap(row=>{const entity=names.get(row.entity_id);return entity?[{id:row.id,entityId:row.entity_id,entityName:entity.name as string,entityType:entity.type_key as string,role:row.link_role}]:[];});}
  override async linkEntity(projectId:string,documentId:string,entityId:string,role:string):Promise<void>{const{error}=await supabase.from('document_entity_links').insert({project_id:projectId,document_id:documentId,entity_id:entityId,link_role:role});if(error)throw error;this.invalidation.projectChanged(projectId);}
  override async unlinkEntity(projectId:string,linkId:string):Promise<void>{const result=await supabase.from('document_entity_links').delete().eq('project_id',projectId).eq('id',linkId).select('id').maybeSingle();requireMutationRow(result,'No se pudo quitar el vínculo del documento.');this.invalidation.projectChanged(projectId);}
}
