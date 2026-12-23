import {uiText} from '../../shared/i18n/ui-locale';
import type { WritingLocale } from '../../shared/i18n/scriptoria-i18n.models';
import type { NarrativeContext } from './narrative-context.models';
import type { AssistantResponseValidation } from './assistant-response-validation';
import type { AssistantToolResult } from './assistant-tools';
import type { AssistantProviderPreference } from './assistant-provider-status';

export const WRITING_ASSISTANT_ACTIONS = [
  { id: 'CONTINUE', get label(){return uiText("Continuar");}, get hint(){return uiText("Propone el siguiente fragmento sin cerrar la escena.");} },
  { id: 'IMPROVE', get label(){return uiText("Mejorar redacción");}, get hint(){return uiText("Aclara y pule respetando la voz original.");} },
  { id: 'DIALOGUE', get label(){return uiText("Afinar diálogo");}, get hint(){return uiText("Da naturalidad, intención y subtexto.");} },
  { id: 'IDEAS', get label(){return uiText("Ideas para la escena");}, get hint(){return uiText("Ofrece caminos concretos para avanzar.");} },
  { id: 'SUMMARIZE', get label(){return uiText("Resumir");}, get hint(){return uiText("Condensa el fragmento o capítulo.");} },
  { id: 'POETIC', get label(){return uiText("Más poético");}, get hint(){return uiText("Trabaja ritmo e imagen sin recargar.");} },
  { id: 'REVIEW', get label(){return uiText("Revisar coherencia");}, get hint(){return uiText("Señala errores e incoherencias con alternativas.");} },
  { id: 'NAMES', get label(){return uiText("Sugerir nombres");}, get hint(){return uiText("Propone nombres acordes al contexto.");} },
  { id: 'UNBLOCK', get label(){return uiText("Destrabarme");}, get hint(){return uiText("Hace preguntas y propone un próximo paso pequeño.");} },
] as const;

export type WritingAssistantAction = typeof WRITING_ASSISTANT_ACTIONS[number]['id'];

export interface WritingAssistantSelection {
  readonly from: number;
  readonly to: number;
  readonly quotedText: string;
}

export interface WritingAssistantRequest {
  readonly knowledgeScope?: 'SCENE'|'WORK'|'UNIVERSE';
  readonly universeId?:string|null;
  readonly aiSharing?: { readonly accepted: true; readonly version: '2026-10-27'; readonly providers: readonly ('GEMINI' | 'GROQ' | 'CLOUDFLARE_AI')[] };
  readonly providerPreference?: AssistantProviderPreference;
  readonly requestKey: string;
  readonly action: WritingAssistantAction;
  readonly projectId: string;
  readonly documentId: string;
  readonly projectTitle: string;
  readonly documentTitle: string;
  readonly writingLocale: WritingLocale;
  readonly documentText: string;
  readonly selectedText: string | null;
  readonly instruction: string;
  readonly characterNames: readonly string[];
  readonly locationNames: readonly string[];
  readonly chapterTitles: readonly string[];
  /** Structured Story Compiler context; optional for backwards compatibility. */
  readonly narrativeContext?: NarrativeContext | null;
  readonly contextFingerprint?: string | null;
  readonly toolResults?: readonly AssistantToolResult[];
}

export interface AssistantGrounding {
  readonly status: 'CITATIONS_VALIDATED';
  readonly coverage: 'PARTIAL';
  readonly contentKind: 'EXTRACTIVE' | 'PROPOSAL' | 'EVIDENCE_REPORT';
  readonly fingerprint: string;
  readonly claims: readonly {kind: 'SOURCE_QUOTE' | 'INFERENCE' | 'UNKNOWN' | 'PROPOSAL'; text: string; sourceIds: readonly string[]; quotes: readonly string[]; entityIds: readonly string[]}[];
  readonly sources: readonly {id: string; kind: 'MANUSCRIPT' | 'LOCAL_DRAFT' | 'CANON_DECLARATION'|'STRUCTURED_RECORD'; documentId: string | null; version: number | null; sha256: string;projectId?:string;title?:string;from?:number;to?:number}[];
  readonly limitations: readonly string[];
}
export interface WritingAssistantResponse {
  readonly omnis?:{readonly scope:'SCENE'|'WORK'|'UNIVERSE';readonly projectIds:readonly string[];readonly coverage:import('../story-compiler/omnis/omnis.models').OmnisCoverage;
    readonly sources:number;readonly matchedSources:number;readonly sufficient:boolean;readonly limitations:readonly string[]};
  readonly grounding?: AssistantGrounding;
  readonly requestId: string;
  readonly action: WritingAssistantAction;
  readonly title: string;
  readonly content: string;
  readonly notes: readonly string[];
  readonly model: string;
  readonly promptVersion?: string;
  readonly contextStatus?: 'PARTIAL' | 'UNAVAILABLE';
  readonly provider?: 'GEMINI' | 'GROQ' | 'CLOUDFLARE_AI';
  readonly fallback?: boolean;
  readonly remainingUnits?: number;
  readonly plan?: 'FREE' | 'PREMIUM';
  readonly remainingRequests: number;
  readonly validation?: AssistantResponseValidation;
}

export const ASSISTANT_CONTEXT_LIMIT = 12_000;
export const ASSISTANT_SELECTION_LIMIT = 4_000;
export const ASSISTANT_INSTRUCTION_LIMIT = 500;

/**
 * The client trims context for speed and clarity. The server repeats every
 * bound because anything running in a browser is a convenience, not a trust
 * boundary.
 */
export function normalizeAssistantRequest(
  request: WritingAssistantRequest,
): WritingAssistantRequest {
  // The panel/runtime selects the action profile before this lightweight wire
  // normalizer. Importing the compiler-backed profile builder here also pulls
  // it into startup through the provider-status/action catalog.
  const context = request.narrativeContext ?? null;
  const characterNames = context ? context.story.entities
    .filter(entity => ['CHARACTER', 'PERSON'].includes(entity.type.toUpperCase())).map(entity => entity.name) : request.characterNames;
  const locationNames = context ? context.story.entities
    .filter(entity => ['PLACE', 'LOCATION'].includes(entity.type.toUpperCase())).map(entity => entity.name) : request.locationNames;
  return {
    ...request,
    projectTitle: request.projectTitle.trim().slice(0, 160),
    documentTitle: request.documentTitle.trim().slice(0, 160),
    documentText: request.documentText.trim().slice(-ASSISTANT_CONTEXT_LIMIT),
    selectedText: request.selectedText?.trim().slice(0, ASSISTANT_SELECTION_LIMIT) || null,
    instruction: request.instruction.trim().slice(0, ASSISTANT_INSTRUCTION_LIMIT),
    // Legacy headers cannot bypass the scoped structured context. Empty
    // projections stay empty; never fall back to the whole project's names.
    characterNames: cleanNames(characterNames),
    locationNames: cleanNames(locationNames),
    chapterTitles: cleanNames(context ? context.story.chapters.map(chapter => chapter.title) : request.chapterTitles),
    narrativeContext: context,
    contextFingerprint: context?.fingerprint ?? request.contextFingerprint ?? null,
    toolResults: (request.toolResults ?? []).slice(0, 6),
  };
}

export function newAssistantRequestKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function cleanNames(values: readonly string[]): string[] {
  return values
    .map(value => value.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 40);
}
