import {
  NarrativeReviewFinding,
  NarrativeReviewFindingDraft,
  NarrativeReviewResponse,
  NarrativeReviewRunSummary,
  NarrativeReviewSource,
  NarrativeReviewStatus,
} from '../../domains/revision/narrative-review.models';

export interface NarrativeReviewListQuery {
  documentId?: string | null;
  documentVersion?: number | null;
  status?: NarrativeReviewStatus | 'ALL';
  limit?: number;
}

export interface SyncNarrativeReviewFindingsInput {
  userId: string;
  projectId: string;
  documentId: string;
  documentVersion: number;
  source: NarrativeReviewSource;
  findings: readonly NarrativeReviewFindingDraft[];
}

export interface UpdateNarrativeReviewFindingInput {
  projectId: string;
  findingId: string;
  status?: NarrativeReviewStatus;
  suggestion?: string;
  explanation?: string;
  fragment?: string;
  beforeText?: string;
  afterText?: string;
  analysis?: Record<string, unknown>;
}

export abstract class NarrativeReviewRepository {
  abstract listFindings(projectId: string, query?: NarrativeReviewListQuery): Promise<NarrativeReviewFinding[]>;
  abstract listRecentRuns(projectId: string, limit?: number): Promise<NarrativeReviewRunSummary[]>;
  abstract syncFindings(input: SyncNarrativeReviewFindingsInput): Promise<NarrativeReviewFinding[]>;
  abstract updateFinding(input: UpdateNarrativeReviewFindingInput): Promise<NarrativeReviewFinding>;
  abstract deleteFinding(projectId: string, findingId: string): Promise<void>;
  abstract clearDocumentFindings(projectId: string, documentId: string): Promise<void>;
  abstract persistAnalysis(
    input: SyncNarrativeReviewFindingsInput,
    analysis: NarrativeReviewResponse,
  ): Promise<NarrativeReviewFinding[]>;
}
