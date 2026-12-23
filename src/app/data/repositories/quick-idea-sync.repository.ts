export interface SyncedQuickIdea {
  readonly id: string;
  readonly updatedAt: string;
  readonly title?: string;
  readonly content?: string;
}

export abstract class QuickIdeaSyncRepository {
  abstract getUpdatedAt(projectId: string, ideaId: string): Promise<string>;
  abstract get(projectId: string, ideaId: string): Promise<SyncedQuickIdea>;
  abstract update(projectId: string, ideaId: string, title: string, content: string, expectedUpdatedAt?: string): Promise<SyncedQuickIdea>;
  abstract create(projectId: string, title: string, content: string, id?: string): Promise<SyncedQuickIdea>;
  abstract attachMedia(projectId: string, ideaId: string, mediaAssetId: string): Promise<void>;
}
