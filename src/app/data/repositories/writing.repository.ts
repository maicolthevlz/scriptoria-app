import {
  ContinueWritingTarget,
  CreateRevisionMarkInput,
  DocumentRevisionMark,
  FinishWritingSessionInput,
  HeartbeatWritingSessionInput,
  StartWritingSessionInput,
  UpdateRevisionMarkInput,
  WritingSession,
} from '../../domains/documents/writing.models';
import type {ProductivityQuery,ProductivitySample} from '../../domains/documents/productivity.models';

export abstract class WritingRepository {
  /** Optional read projection. Existing adapters remain compatible and fail explicitly. */
  productivitySample(_query:ProductivityQuery,_signal?:AbortSignal):Promise<ProductivitySample>{return Promise.reject(new Error('La fuente de productividad no está disponible en este adaptador.'));}
  abstract activeSession(): Promise<WritingSession | null>;
  abstract recentSessions(projectId: string, limit?: number): Promise<WritingSession[]>;
  abstract startSession(input: StartWritingSessionInput): Promise<WritingSession>;
  abstract heartbeatSession(input: HeartbeatWritingSessionInput): Promise<WritingSession>;
  abstract finishSession(input: FinishWritingSessionInput): Promise<WritingSession>;

  abstract listRevisionMarks(
    projectId: string,
    documentId: string,
    includeResolved?: boolean,
  ): Promise<DocumentRevisionMark[]>;
  abstract createRevisionMark(input: CreateRevisionMarkInput): Promise<DocumentRevisionMark>;
  abstract updateRevisionMark(input: UpdateRevisionMarkInput): Promise<DocumentRevisionMark>;
  abstract setRevisionMarkResolved(
    projectId: string,
    markId: string,
    resolved: boolean,
  ): Promise<DocumentRevisionMark>;
  abstract deleteRevisionMark(projectId: string, markId: string): Promise<void>;

  abstract continueTarget(projectId: string): Promise<ContinueWritingTarget | null>;
}
