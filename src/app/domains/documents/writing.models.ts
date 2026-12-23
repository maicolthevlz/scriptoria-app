import {uiText} from '../../shared/i18n/ui-locale';
import { NarrativeDocument } from './document.models';

export type WritingMode = 'FIRST_DRAFT' | 'REVISION';
export type WritingSessionStatus = 'ACTIVE' | 'COMPLETED' | 'ABANDONED';
export type RevisionMarkStatus = 'OPEN' | 'RESOLVED';
export type RevisionReason =
  | 'PACING'
  | 'CONTINUITY'
  | 'CHARACTER'
  | 'STYLE'
  | 'CLARITY'
  | 'RESEARCH'
  | 'OTHER';

export interface WritingSession {
  id: string;
  userId: string;
  projectId: string;
  documentId: string;
  mode: WritingMode;
  goalWords: number | null;
  startWordCount: number;
  currentWordCount: number;
  wordsWritten: number;
  activeSeconds: number;
  status: WritingSessionStatus;
  startedAt: Date;
  lastActivityAt: Date;
  endedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RevisionSelection {
  from: number;
  to: number;
  quotedText: string;
}

export interface RevisionChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface DocumentRevisionMark {
  id: string;
  projectId: string;
  documentId: string;
  documentVersion: number;
  createdBy: string | null;
  selection: RevisionSelection | null;
  reason: RevisionReason;
  notes: string;
  checklist: RevisionChecklistItem[];
  status: RevisionMarkStatus;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
}

export interface StartWritingSessionInput {
  projectId: string;
  documentId: string;
  mode: WritingMode;
  goalWords: number | null;
  startWordCount: number;
}

export interface HeartbeatWritingSessionInput {
  sessionId: string;
  currentWordCount: number;
  activeSeconds: number;
  goalWords: number | null;
}

export interface FinishWritingSessionInput {
  sessionId: string;
  currentWordCount: number;
  activeSeconds: number;
  status: Extract<WritingSessionStatus, 'COMPLETED' | 'ABANDONED'>;
}

export interface CreateRevisionMarkInput {
  projectId: string;
  documentId: string;
  selection: RevisionSelection | null;
  reason: RevisionReason;
  notes: string;
  checklist: RevisionChecklistItem[];
}

export interface UpdateRevisionMarkInput {
  projectId: string;
  markId: string;
  reason: RevisionReason;
  notes: string;
  checklist: RevisionChecklistItem[];
}

export interface ContinueWritingTarget {
  document: NarrativeDocument;
  openRevisionMarks: number;
}

export const WRITING_STATUS_OPTIONS = [
  { value: 'NOT_STARTED', get label(){return uiText("Sin empezar");} },
  { value: 'DRAFT', get label(){return uiText("Borrador");} },
  { value: 'INCOMPLETE', get label(){return uiText("Incompleto");} },
  { value: 'NEEDS_WORK', get label(){return uiText("A mejorar");} },
  { value: 'IN_REVIEW', get label(){return uiText("En revisión");} },
  { value: 'COMPLETE', get label(){return uiText("Terminado");} },
] as const;

export const REVISION_REASON_OPTIONS: ReadonlyArray<{
  value: RevisionReason;
  label: string;
}> = [
  { value: 'PACING', get label(){return uiText("Ritmo");} },
  { value: 'CONTINUITY', get label(){return uiText("Continuidad");} },
  { value: 'CHARACTER', get label(){return uiText("Personaje");} },
  { value: 'STYLE', get label(){return uiText("Estilo");} },
  { value: 'CLARITY', get label(){return uiText("Claridad");} },
  { value: 'RESEARCH', get label(){return uiText("Investigación");} },
  { value: 'OTHER', get label(){return uiText("Otro");} },
];

export function writingSessionProgress(session: WritingSession): number {
  if (!session.goalWords || session.goalWords <= 0) return 0;
  return Math.min(100, Math.round((session.wordsWritten / session.goalWords) * 100));
}

export function activeTimeLabel(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export function shouldCountWritingSecond(input: {
  hasSession: boolean;
  windowFocused: boolean;
  documentHidden: boolean;
  lastActivityAt: number;
  now: number;
  idleThresholdMs?: number;
}): boolean {
  const threshold = Math.max(1000, input.idleThresholdMs ?? 60000);
  return input.hasSession &&
    input.windowFocused &&
    !input.documentHidden &&
    input.lastActivityAt > 0 &&
    input.now - input.lastActivityAt <= threshold;
}
