import { ProjectTag } from '../../domains/writing-surface/writing-surface.models';

/** One `#` tag as it appears on a chapter. */
export interface DocumentTagLink {
  readonly documentId: string;
  readonly tag: ProjectTag;
}

export interface SyncDocumentTagsInput {
  readonly projectId: string;
  readonly documentId: string;
  /** Complete desired set. Anything absent is unlinked. */
  readonly tags: readonly { slug: string; label: string }[];
}

export interface SyncDocumentReferencesInput {
  readonly projectId: string;
  readonly documentId: string;
  /** Complete desired set of `@` mentions for this chapter. */
  readonly entityIds: readonly string[];
}

/**
 * Tags and editor-detected references.
 *
 * Both sync methods are declarative: the caller sends the full desired set and
 * the server reconciles. That is what makes an autosave replay — or an offline
 * queue draining out of order — converge instead of accumulating duplicates.
 */
export abstract class ProjectTagRepository {
  abstract list(projectId: string): Promise<readonly ProjectTag[]>;
  abstract listForDocument(projectId: string, documentId: string): Promise<readonly ProjectTag[]>;
  abstract syncDocumentTags(input: SyncDocumentTagsInput): Promise<number>;
  abstract syncDocumentReferences(input: SyncDocumentReferencesInput): Promise<number>;
  /** Chapters carrying a tag, for filters and search. */
  abstract documentsWithTag(projectId: string, slug: string): Promise<readonly string[]>;
}
