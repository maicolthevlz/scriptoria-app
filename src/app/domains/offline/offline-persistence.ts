import {
  OfflineMediaUpload,
  OfflineQueueItem,
  OfflineRecord,
  OfflineStoryCompilerSnapshot,
} from './offline.models';

export abstract class OfflinePersistence {
  abstract listAllRecords(): Promise<OfflineRecord[]>;
  abstract listRecords(projectId: string): Promise<OfflineRecord[]>;
  abstract getRecord(localId: string): Promise<OfflineRecord | null>;
  async findDocument(userId:string,documentId:string):Promise<OfflineRecord|null>{return (await this.listAllRecords()).find(r=>r.userId===userId&&r.remoteId===documentId&&(r.kind==='CHAPTER'||r.kind==='SCENE'))??null;}
  abstract putRecord(record: OfflineRecord): Promise<void>;
  /** Atomic record/outbox commit. Queue undefined keeps it; queue null removes it.
   * expected is a CAS revision; expected null requires the record to be absent. */
  abstract commitRecord(record:OfflineRecord,queue:OfflineQueueItem|null|undefined,expected?:OfflineRecord|null):Promise<boolean>;
  abstract removeRecord(localId: string, expected?: OfflineRecord): Promise<void>;
  abstract listQueue(projectId: string): Promise<OfflineQueueItem[]>;
  abstract putQueue(item: OfflineQueueItem): Promise<void>;
  abstract removeQueue(id: string): Promise<void>;
  abstract listAllMediaUploads(): Promise<OfflineMediaUpload[]>;
  abstract listMediaUploads(projectId: string): Promise<OfflineMediaUpload[]>;
  abstract getMediaUpload(id: string): Promise<OfflineMediaUpload | null>;
  abstract putMediaUpload(upload: OfflineMediaUpload): Promise<void>;
  abstract removeMediaUpload(id: string): Promise<void>;
  abstract getStoryCompilerSnapshot(id: string): Promise<OfflineStoryCompilerSnapshot | null>;
  abstract listStoryCompilerSnapshots(userId: string): Promise<OfflineStoryCompilerSnapshot[]>;
  abstract putStoryCompilerSnapshot(snapshot: OfflineStoryCompilerSnapshot): Promise<void>;
  abstract removeStoryCompilerSnapshot(id: string): Promise<void>;
  abstract clearProject(projectId: string): Promise<void>;
  abstract clearAll(): Promise<void>;
}
