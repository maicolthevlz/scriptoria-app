import { WritingLocale } from '../../shared/i18n/scriptoria-i18n.models';

/**
 * PROJECT CONTEXT ENGINE — shared contracts
 *
 * One spine feeding five features that would otherwise each invent their own
 * notion of "what this work is about":
 *
 *   Project DNA          the author-declared rules of the work
 *   Narrative Backlinks  where an entity actually appears
 *   Scene Memory         what you need to remember before continuing
 *   Contextual Pins      what you want at hand while writing
 *   Project Health       objective, verifiable gaps in the work
 *
 * Two rules hold everywhere in this file:
 *
 *  1. Nothing here invents narrative facts. Every value traces back to
 *     something the author wrote, linked, or declared. Inference is allowed
 *     only when it is labelled as inference (`ContextConfidence`).
 *  2. Nothing here duplicates domain data. Context objects point at domain
 *     records through `ContextRef`; they never copy a character sheet.
 */

/* ══════════════════════════════════════════════════════════════════
   Shared reference + confidence primitives
   ══════════════════════════════════════════════════════════════════ */

export type ContextRefKind =
  | 'DOCUMENT'
  | 'ENTITY'
  | 'TIMELINE_EVENT'
  | 'PLOT_THREAD'
  | 'IDEA'
  | 'REVISION_MARK'
  | 'DNA_RULE';

/**
 * A pointer into the work. Context features exchange these instead of whole
 * records, so a pin, a backlink and a health signal can all be rendered and
 * navigated by the same components.
 */
export interface ContextRef {
  readonly kind: ContextRefKind;
  readonly id: string;
  readonly label: string;
  /** Router commands. Null when the target has no addressable screen yet. */
  readonly route: readonly string[] | null;
  readonly queryParams?: Readonly<Record<string, string>>;
}

/**
 * `LINKED` is a relationship the author created (scene participants, entity
 * relations, timeline links). `DETECTED` is something Scriptoria noticed in
 * the text. The UI must render them differently — presenting a guess as a
 * fact is the fastest way to lose an author's trust in the whole panel.
 */
export type ContextConfidence = 'LINKED' | 'DETECTED';

/* ══════════════════════════════════════════════════════════════════
   Project DNA
   ══════════════════════════════════════════════════════════════════ */

export type NarrativePov =
  | 'FIRST'
  | 'SECOND'
  | 'THIRD_LIMITED'
  | 'THIRD_OMNISCIENT'
  | 'MIXED'
  | 'UNSET';

export type NarrativeTense = 'PAST' | 'PRESENT' | 'MIXED' | 'UNSET';

export type DialogueConvention = 'EM_DASH' | 'QUOTES' | 'ANGLE_QUOTES' | 'CORNER_BRACKETS' | 'UNSET';

export type AudienceRating = 'ALL_AGES' | 'YOUNG_ADULT' | 'ADULT' | 'UNSET';

/**
 * The author-declared identity of a work.
 *
 * Persisted inside the existing `projects.config` JSONB under `projectDna`,
 * which is why this needs no migration. Every field is optional-by-default
 * (`UNSET` / empty) because Project DNA is progressive disclosure, not a
 * gate: a project with an empty DNA must behave exactly as it does today.
 */
export interface ProjectDna {
  readonly genre: string;
  readonly subgenre: string;
  readonly tone: readonly string[];
  readonly pov: NarrativePov;
  /** Entity id of the main POV character, when the author named one. */
  readonly povEntityId: string | null;
  readonly tense: NarrativeTense;
  readonly audience: AudienceRating;
  readonly themes: readonly string[];
  readonly dialogueConvention: DialogueConvention;
  /** Free-form rules the author wants respected ("no exposition openings"). */
  readonly styleNotes: readonly string[];
  /** Project-specific vocabulary that must not be "corrected" by review. */
  readonly terminology: readonly string[];
  readonly writingLocale: WritingLocale | null;
  readonly updatedAt: string | null;
}

export const EMPTY_PROJECT_DNA: ProjectDna = {
  genre: '',
  subgenre: '',
  tone: [],
  pov: 'UNSET',
  povEntityId: null,
  tense: 'UNSET',
  audience: 'UNSET',
  themes: [],
  dialogueConvention: 'UNSET',
  styleNotes: [],
  terminology: [],
  writingLocale: null,
  updatedAt: null,
};

const POV_VALUES = new Set<NarrativePov>([
  'FIRST', 'SECOND', 'THIRD_LIMITED', 'THIRD_OMNISCIENT', 'MIXED', 'UNSET',
]);
const TENSE_VALUES = new Set<NarrativeTense>(['PAST', 'PRESENT', 'MIXED', 'UNSET']);
const DIALOGUE_VALUES = new Set<DialogueConvention>([
  'EM_DASH', 'QUOTES', 'ANGLE_QUOTES', 'CORNER_BRACKETS', 'UNSET',
]);
const AUDIENCE_VALUES = new Set<AudienceRating>(['ALL_AGES', 'YOUNG_ADULT', 'ADULT', 'UNSET']);

/** Caps keep a hand-edited or imported archive from producing unbounded lists. */
const MAX_LIST_ITEMS = 24;
const MAX_ITEM_LENGTH = 160;

export function normalizeProjectDna(value: unknown): ProjectDna {
  const source = isRecord(value) ? value : {};

  return {
    genre: readText(source['genre']),
    subgenre: readText(source['subgenre']),
    tone: readTextList(source['tone']),
    pov: readEnum(source['pov'], POV_VALUES, 'UNSET'),
    povEntityId: readText(source['povEntityId']) || null,
    tense: readEnum(source['tense'], TENSE_VALUES, 'UNSET'),
    audience: readEnum(source['audience'], AUDIENCE_VALUES, 'UNSET'),
    themes: readTextList(source['themes']),
    dialogueConvention: readEnum(source['dialogueConvention'], DIALOGUE_VALUES, 'UNSET'),
    styleNotes: readTextList(source['styleNotes']),
    terminology: readTextList(source['terminology']),
    writingLocale: readText(source['writingLocale']) || null,
    updatedAt: readIsoDate(source['updatedAt']),
  };
}

/**
 * True when the author has declared nothing. Consumers use this to stay
 * silent rather than render an empty dossier — and, critically, so review
 * and Scene Memory never enforce a rule that was never set.
 */
export function projectDnaIsEmpty(dna: ProjectDna): boolean {
  return (
    !dna.genre &&
    !dna.subgenre &&
    !dna.tone.length &&
    dna.pov === 'UNSET' &&
    !dna.povEntityId &&
    dna.tense === 'UNSET' &&
    dna.audience === 'UNSET' &&
    !dna.themes.length &&
    dna.dialogueConvention === 'UNSET' &&
    !dna.styleNotes.length &&
    !dna.terminology.length
  );
}

/** The declared rules a later block may check text against. Never inferred. */
export function declaredDnaRules(dna: ProjectDna): readonly ContextRef[] {
  const rules: ContextRef[] = [];
  if (dna.pov !== 'UNSET') rules.push(dnaRule('pov', `Punto de vista: ${povLabel(dna.pov)}`));
  if (dna.tense !== 'UNSET') rules.push(dnaRule('tense', `Tiempo verbal: ${tenseLabel(dna.tense)}`));
  if (dna.dialogueConvention !== 'UNSET') {
    rules.push(dnaRule('dialogue', `Diálogo: ${dialogueLabel(dna.dialogueConvention)}`));
  }
  for (const [index, note] of dna.styleNotes.entries()) {
    rules.push(dnaRule(`style-${index}`, note));
  }
  return rules;
}

function dnaRule(id: string, label: string): ContextRef {
  return { kind: 'DNA_RULE', id, label, route: null };
}

export function povLabel(pov: NarrativePov): string {
  const labels: Record<NarrativePov, string> = {
    FIRST: 'Primera persona',
    SECOND: 'Segunda persona',
    THIRD_LIMITED: 'Tercera limitada',
    THIRD_OMNISCIENT: 'Tercera omnisciente',
    MIXED: 'Mixto',
    UNSET: 'Sin definir',
  };
  return labels[pov];
}

export function tenseLabel(tense: NarrativeTense): string {
  const labels: Record<NarrativeTense, string> = {
    PAST: 'Pasado',
    PRESENT: 'Presente',
    MIXED: 'Mixto',
    UNSET: 'Sin definir',
  };
  return labels[tense];
}

export function dialogueLabel(convention: DialogueConvention): string {
  const labels: Record<DialogueConvention, string> = {
    EM_DASH: 'Raya de diálogo (—)',
    QUOTES: 'Comillas dobles (“ ”)',
    ANGLE_QUOTES: 'Comillas angulares (« »)',
    CORNER_BRACKETS: 'Corchetes japoneses (「 」)',
    UNSET: 'Sin definir',
  };
  return labels[convention];
}

/* ══════════════════════════════════════════════════════════════════
   Narrative backlinks
   ══════════════════════════════════════════════════════════════════ */

export type BacklinkRelation =
  | 'APPEARS_IN'
  | 'MENTIONED_IN'
  | 'RELATED_TO'
  | 'LOCATED_AT'
  | 'PARTICIPATES_IN'
  | 'REFERENCED_BY';

export interface NarrativeBacklink {
  /** What the backlink points at (a scene, a chapter, another entity…). */
  readonly target: ContextRef;
  readonly relation: BacklinkRelation;
  readonly confidence: ContextConfidence;
  /** Short disambiguating line, e.g. the chapter a scene belongs to. */
  readonly context: string;
  readonly occurredAt: string | null;
}

export interface EntityBacklinks {
  readonly subject: ContextRef;
  readonly links: readonly NarrativeBacklink[];
  /** Counts of explicit source links; capped reads expose partial coverage. */
  readonly appearsInCount: number;
  readonly mentionedInCount: number;
  readonly appearanceOrder?:DocumentAppearanceOrder;
  readonly partial?:boolean;
  readonly generatedAt: string;
}

/** Explicit links always outrank detected ones, then most recent first. */
export interface DocumentAppearanceOrder {readonly first:ContextRef|null;readonly last:ContextRef|null;readonly complete:boolean;readonly note:string;}
/** Only compare explicit sibling positions. Mixed hierarchies and capped
 * reads cannot establish a global first/last narrative appearance. */
export function documentAppearanceOrder(projectId:string,documents:readonly {id:string;title:string;document_type:string;parent_id:string|null;position?:number}[],capped=false):DocumentAppearanceOrder {
 const rows=[...new Map(documents.map(row=>[row.id,row])).values()];
 if(!rows.length)return {first:null,last:null,complete:!capped,note:capped?'Cobertura parcial.':'Sin apariciones documentales vinculadas.'};
 const [sample]=rows;
 if(capped||rows.some(row=>row.parent_id!==sample.parent_id||row.document_type!==sample.document_type||!Number.isFinite(row.position))||new Set(rows.map(row=>row.position)).size!==rows.length)return {first:null,last:null,complete:false,note:'Orden no concluyente: jerarquías distintas, posiciones insuficientes o cobertura parcial.'};
 rows.sort((a,b)=>a.position!-b.position!);const ref=(row:typeof sample):ContextRef=>({kind:'DOCUMENT',id:row.id,label:row.title,route:['/projects',projectId,'documents',row.id]});
 return {first:ref(rows[0]),last:ref(rows.at(-1)!),complete:true,note:'Primera/última entre unidades vinculadas del mismo contenedor, según su orden declarado. No es un barrido del texto libre.'};
}
/** Explicit links always outrank detected ones, then most recent first. */
export function sortBacklinks(links: readonly NarrativeBacklink[]): NarrativeBacklink[] {
  return [...links].sort((first, second) => {
    if (first.confidence !== second.confidence) return first.confidence === 'LINKED' ? -1 : 1;
    return (second.occurredAt ?? '').localeCompare(first.occurredAt ?? '');
  });
}

/* ══════════════════════════════════════════════════════════════════
   Scene memory
   ══════════════════════════════════════════════════════════════════ */

export interface SceneMemory {
  readonly document: ContextRef;
  readonly povEntity: ContextRef | null;
  readonly place: ContextRef | null;
  readonly characters: readonly ContextRef[];
  /** Explicit saved links, not inferred presence or world state. */
  readonly references?: readonly {ref:ContextRef;typeKey:string;role:string}[];
  readonly partial?: boolean;
  /** The author's own stated objective for the scene, when they wrote one. */
  readonly objective: string;
  /** Title + synopsis of the preceding manuscript document. */
  readonly previousScene: ContextRef | null;
  readonly previousSceneSummary: string;
  /** Revision marker for the summary source, not an inferred story date. */
  readonly previousSceneUpdatedAt?: string | null;
  readonly notes: readonly string[];
  readonly openRevisionMarks: number;
  readonly lastEditedAt: string | null;
}

/** Days away after which returning to a scene is worth a context recap. */
export const SCENE_MEMORY_STALE_DAYS = 3;

/**
 * Scene Memory is a courtesy, not a checkpoint (§8.2). It only earns the
 * writer's attention when they have actually been away, or when the scene
 * carries unresolved work — never on every open.
 */
export function sceneMemoryIsWorthShowing(
  memory: SceneMemory,
  now: Date = new Date(),
  staleDays: number = SCENE_MEMORY_STALE_DAYS,
): boolean {
  if (memory.openRevisionMarks > 0) return true;
  if (!memory.lastEditedAt) return false;

  const edited = Date.parse(memory.lastEditedAt);
  if (!Number.isFinite(edited)) return false;

  const daysAway = (now.getTime() - edited) / 86_400_000;
  if (daysAway < staleDays) return false;

  // Nothing to recall means nothing to show, however long they were gone.
  return Boolean(
    memory.povEntity ||
    memory.place ||
    memory.characters.length ||
    memory.objective ||
    memory.previousSceneSummary ||
    memory.notes.length,
  );
}

/* ══════════════════════════════════════════════════════════════════
   Contextual pins
   ══════════════════════════════════════════════════════════════════ */

/**
 * Pins are deliberately temporary (§11.3): a session pin dies with the
 * session, a scene pin belongs to one document. Neither is a bookmark
 * system, and neither should accumulate silently — hence the hard cap.
 */
export type PinScope = 'SESSION' | 'SCENE';

/** Authenticated writers never share device-local pins with another account. */
export function contextualPinsStorageKey(userId: string | null): string {
  return userId ? `scriptoria.context-pins.v2.user.${encodeURIComponent(userId)}` : 'scriptoria.context-pins.v1';
}

export const MAX_PINS_PER_SCOPE = 8;

export interface ContextualPin {
  readonly id: string;
  readonly scope: PinScope;
  /** Session id or document id, depending on `scope`. */
  readonly ownerId: string;
  readonly ref: ContextRef;
  /** Optional author annotation ("Marcus aún no sabe lo de la traición"). */
  readonly note: string;
  readonly pinnedAt: string;
}

export function canPin(existing: readonly ContextualPin[], scope: PinScope): boolean {
  return existing.filter(pin => pin.scope === scope).length < MAX_PINS_PER_SCOPE;
}

/* ══════════════════════════════════════════════════════════════════
   Project health
   ══════════════════════════════════════════════════════════════════ */

export type HealthCategory =
  | 'STRUCTURE'
  | 'CONTINUITY'
  | 'ORGANIZATION'
  | 'RECOVERY'
  | 'REFERENCES'
  | 'REVIEW';

export type HealthSeverity = 'INFO' | 'ATTENTION' | 'URGENT';

/**
 * One verifiable, countable observation about the project.
 *
 * Deliberately never a score (§7.1). "Tu novela está 62% bien" is both
 * meaningless and demoralising; "3 personajes sin descripción → Revisar" is
 * a fact the author can act on or dismiss.
 */
export interface ProjectHealthSignal {
  readonly id: string;
  readonly category: HealthCategory;
  readonly severity: HealthSeverity;
  /** Human sentence already including the count: "3 personajes sin rol". */
  readonly summary: string;
  readonly count: number;
  /** Where "Revisar" goes. Null when the fix has no single destination. */
  readonly action: ContextRef | null;
}

export interface ProjectHealthReport {
  readonly projectId: string;
  readonly signals: readonly ProjectHealthSignal[];
  readonly generatedAt: string;
  /** True when the report ran against a partial read and may understate. */
  readonly partial: boolean;
}

const SEVERITY_ORDER: Readonly<Record<HealthSeverity, number>> = {
  URGENT: 0,
  ATTENTION: 1,
  INFO: 2,
};

export function sortHealthSignals(
  signals: readonly ProjectHealthSignal[],
): ProjectHealthSignal[] {
  return [...signals].sort((first, second) => {
    const bySeverity = SEVERITY_ORDER[first.severity] - SEVERITY_ORDER[second.severity];
    return bySeverity !== 0 ? bySeverity : second.count - first.count;
  });
}

export function healthCategoryLabel(category: HealthCategory): string {
  const labels: Record<HealthCategory, string> = {
    STRUCTURE: 'Estructura',
    CONTINUITY: 'Continuidad',
    ORGANIZATION: 'Organización',
    RECOVERY: 'Protección',
    REFERENCES: 'Referencias',
    REVIEW: 'Revisión',
  };
  return labels[category];
}

/* ══════════════════════════════════════════════════════════════════
   Internals
   ══════════════════════════════════════════════════════════════════ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_ITEM_LENGTH) : '';
}

function readTextList(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const item of value) {
    const text = readText(item);
    if (text) seen.add(text);
    if (seen.size >= MAX_LIST_ITEMS) break;
  }
  return [...seen];
}

function readEnum<T extends string>(value: unknown, allowed: ReadonlySet<T>, fallback: T): T {
  return typeof value === 'string' && allowed.has(value as T) ? (value as T) : fallback;
}

function readIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}
