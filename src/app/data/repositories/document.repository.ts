import { CreateDocumentInput, DocumentEntityLink, DocumentPage, DocumentStatus, DocumentType, DocumentVersion, NarrativeDocument, SaveDocumentInput, WritingStatus } from '../../domains/documents/document.models';
export interface DocumentListQuery{projectId:string;documentType?:DocumentType;parentId?:string|null;status?:DocumentStatus;writingStatus?:WritingStatus;search?:string;page?:number;pageSize?:number;}
export abstract class DocumentRepository{
  abstract list(query:DocumentListQuery):Promise<DocumentPage>;
  abstract get(projectId:string,documentId:string):Promise<NarrativeDocument>;
  /** Bypass offline fallback when a UI needs to label a snapshot as server-confirmed. */
  getPersistedDocument(projectId:string,documentId:string):Promise<NarrativeDocument>{return this.get(projectId,documentId);}
  abstract create(input:CreateDocumentInput):Promise<NarrativeDocument>;
  abstract save(input:SaveDocumentInput):Promise<NarrativeDocument>;
  /** Checkpoint without waiting for remote autosave. Never claim success if unavailable. */
  captureLocal(_input:SaveDocumentInput):Promise<void>{return Promise.reject(new Error('Persistencia local no disponible. No cierres el editor.'));}
  /** Historical restore must fail closed instead of queueing old content offline. */
  restoreVersionSnapshot(input:SaveDocumentInput):Promise<NarrativeDocument>{return this.save(input);}
  abstract moveToTrash(projectId:string,documentId:string,expectedVersion:number):Promise<void>;
  abstract restore(projectId:string,documentId:string,expectedVersion:number):Promise<void>;
  abstract reorder(projectId:string,parentId:string|null,documentType:DocumentType,orderedIds:readonly string[]):Promise<void>;
  abstract listVersions(projectId:string,documentId:string):Promise<DocumentVersion[]>;
  abstract listEntityLinks(projectId:string,documentId:string):Promise<DocumentEntityLink[]>;
  abstract linkEntity(projectId:string,documentId:string,entityId:string,role:string):Promise<void>;
  abstract unlinkEntity(projectId:string,linkId:string):Promise<void>;
}
