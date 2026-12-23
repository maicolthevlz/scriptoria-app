import { WritingStatus } from '../../domains/documents/document.models';
import { Project } from '../../shared/models';

/** Compact document data intentionally returned by `home_read_model`. */
export interface HomeDocumentPreview {
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
  readonly wordCount: number;
  readonly updatedAt: Date;
  readonly writingStatus: WritingStatus | null;
}

/** Active-session fields returned by `home_read_model`; no fabricated session data. */
export interface HomeActiveSession {
  readonly id: string;
  readonly projectId: string;
  readonly documentId: string;
  readonly startedAt: Date;
  readonly wordsWritten: number;
  readonly activeSeconds: number;
}

export interface HomeReadModel {
  /** LOCAL is an explicitly partial library view, not a fresh server aggregate. */
  readonly source?: 'LOCAL' | 'REMOTE';
  readonly projects: readonly Project[];
  readonly recentChapters: readonly HomeDocumentPreview[];
  readonly continueTarget: HomeDocumentPreview | null;
  readonly activeSession: HomeActiveSession | null;
  readonly openFindingCount: number;
  readonly generatedAt: Date | null;
}

/**
 * Client boundary for the Home aggregate. Consumers never assemble its core
 * panels from per-project queries; the database read model is the source of
 * truth for that coherent snapshot.
 */
export abstract class HomeReadRepository {
  abstract load(maxProjects: number): Promise<HomeReadModel>;
}
