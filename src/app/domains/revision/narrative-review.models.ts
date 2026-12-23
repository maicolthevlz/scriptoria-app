import {uiText} from '../../shared/i18n/ui-locale';
export type NarrativeReviewSource = 'LOCAL' | 'PYTHON';
export type NarrativeReviewSeverity = 'LOW' | 'MEDIUM' | 'HIGH';
/**
 * `LATER` es una postergación, no una resolución: la sugerencia sigue viva y
 * vuelve cuando el escritor quiera, pero deja de estorbar en la lista de
 * pendientes. Se comporta como OPEN a efectos de resolución (sin `resolvedAt`)
 * y como cerrada a efectos de ruido.
 */
export type NarrativeReviewStatus = 'OPEN' | 'LATER' | 'ACCEPTED' | 'DISMISSED' | 'EDITED' | 'RESOLVED';

/** Estados que el escritor todavía no ha zanjado. */
export const NARRATIVE_REVIEW_UNRESOLVED: readonly NarrativeReviewStatus[] = ['OPEN', 'LATER'];

export function isNarrativeReviewResolved(status: NarrativeReviewStatus): boolean {
  return !NARRATIVE_REVIEW_UNRESOLVED.includes(status);
}
export type NarrativeReviewFindingType =
  | 'SPELLING'
  | 'GRAMMAR'
  | 'REPETITION'
  | 'CLARITY'
  | 'STYLE'
  | 'CONTINUITY'
  | 'POV'
  | 'CHARACTER'
  | 'LOCATION'
  | 'DATE'
  | 'OBJECT'
  | 'WORLDBUILDING'
  | 'MARKED_FRAGMENT';

export interface NarrativeReviewSelection {
  from: number;
  to: number;
  quotedText: string;
}

export interface NarrativeReviewFindingDraft {
  findingKey: string;
  source: NarrativeReviewSource;
  findingType: NarrativeReviewFindingType;
  severity: NarrativeReviewSeverity;
  title: string;
  explanation: string;
  fragment: string;
  suggestion: string;
  beforeText: string;
  afterText: string;
  selection: NarrativeReviewSelection | null;
  analysis: Record<string, unknown>;
}

export interface NarrativeReviewFinding extends NarrativeReviewFindingDraft {
  id: string;
  projectId: string;
  documentId: string;
  documentVersion: number;
  createdBy: string | null;
  status: NarrativeReviewStatus;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
}

/** A successful run records coverage even when it produced zero findings. */
export interface NarrativeReviewRunSummary {
  projectId: string;
  documentId: string;
  documentVersion: number;
  source: NarrativeReviewSource;
  findingCount: number;
  analyzedAt: Date;
}

export interface NarrativeReviewContext {
  /** Project language, never inferred from the language currently used by the UI. */
  writingLocale?: WritingLocale;
  projectId: string;
  projectTitle: string;
  documentId: string;
  documentTitle: string;
  documentVersion: number;
  plainText: string;
  metadata: Record<string, unknown>;
  chapterTitles: readonly string[];
  characterNames: readonly string[];
  locationNames: readonly string[];
  objectNames: readonly string[];
  continuityFacts: readonly string[];
  reviewMarkers: readonly string[];
  previousSummary: string | null;
}

export interface NarrativeReviewRequest extends NarrativeReviewContext {}

export interface NarrativeReviewResponse {
  source: NarrativeReviewSource;
  analyzedAt: string;
  findings: NarrativeReviewFindingDraft[];
  unavailableReason?: string;
  /** A successful local fallback may disclose which optional source was unavailable. */
  fallbackReason?: string;
}

export const NARRATIVE_REVIEW_TYPE_LABELS: Readonly<Record<NarrativeReviewFindingType, string>> = {
  get SPELLING(){return uiText("Ortografía");},
  get GRAMMAR(){return uiText("Gramática");},
  get REPETITION(){return uiText("Repetición");},
  get CLARITY(){return uiText("Claridad");},
  get STYLE(){return uiText("Estilo");},
  get CONTINUITY(){return uiText("Continuidad");},
  get POV(){return uiText("Punto de vista");},
  get CHARACTER(){return uiText("Personaje");},
  get LOCATION(){return uiText("Lugar");},
  get DATE(){return uiText("Fecha");},
  get OBJECT(){return uiText("Objeto");},
  get WORLDBUILDING(){return uiText("Worldbuilding");},
  get MARKED_FRAGMENT(){return uiText("Marcado para revisión");},
};

export const NARRATIVE_REVIEW_SEVERITY_LABELS: Readonly<Record<NarrativeReviewSeverity, string>> = {
  get LOW(){return uiText("Baja");},
  get MEDIUM(){return uiText("Media");},
  get HIGH(){return uiText("Alta");},
};

export const NARRATIVE_REVIEW_STATUS_LABELS: Readonly<Record<NarrativeReviewStatus, string>> = {
  get OPEN(){return uiText("Pendiente");},
  get LATER(){return uiText("Para después");},
  get ACCEPTED(){return uiText("Aceptada");},
  get DISMISSED(){return uiText("Descartada");},
  get EDITED(){return uiText("Editada");},
  get RESOLVED(){return uiText("Resuelta por una revisión posterior");},
};

export const NARRATIVE_REVIEW_SEVERITY_TOKENS: Readonly<Record<NarrativeReviewSeverity, string>> = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
};

export const NARRATIVE_REVIEW_TYPE_OPTIONS: ReadonlyArray<{
  value: NarrativeReviewFindingType;
  label: string;
}> = Object.entries(NARRATIVE_REVIEW_TYPE_LABELS).map(([value, label]) => ({
  value: value as NarrativeReviewFindingType,
  label,
}));

export const NARRATIVE_REVIEW_STATUS_OPTIONS: ReadonlyArray<{
  value: NarrativeReviewStatus;
  label: string;
}> = Object.entries(NARRATIVE_REVIEW_STATUS_LABELS).map(([value, label]) => ({
  value: value as NarrativeReviewStatus,
  label,
}));

export function narrativeReviewTypeLabel(value: NarrativeReviewFindingType): string {
  return NARRATIVE_REVIEW_TYPE_LABELS[value] ?? value;
}

export function narrativeReviewSeverityLabel(value: NarrativeReviewSeverity): string {
  return NARRATIVE_REVIEW_SEVERITY_LABELS[value] ?? value;
}

export function narrativeReviewStatusLabel(value: NarrativeReviewStatus): string {
  return NARRATIVE_REVIEW_STATUS_LABELS[value] ?? value;
}
import type { WritingLocale } from '../../shared/i18n/scriptoria-i18n.models';
