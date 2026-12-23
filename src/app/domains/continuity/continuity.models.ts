/**
 * The shape the continuity engine reasons over.
 *
 * Deliberately a plain snapshot rather than repositories: the engine is pure,
 * so the whole thing can be built in a test without a database. Every field
 * here already exists in the schema — `entities.data`, `document_entity_links`,
 * `timeline_event_entities`, `story_thread_entities` — so nothing new has to be
 * persisted for the rules to run.
 */

export type ContinuityFindingKind =
  /** Appears in a chapter placed after the event that wrote them out. */
  | 'APPEARANCE_AFTER_EXIT'
  /** Exists in the bible but the manuscript never mentions it. */
  | 'NEVER_MENTIONED'
  /** Introduced once and never picked up again — Chekhov's unfired gun. */
  | 'MENTIONED_ONCE'
  /** A thread nobody has touched for several chapters. */
  | 'DORMANT_THREAD'
  /** A regular who silently drops out of the manuscript. */
  | 'LONG_ABSENCE'
  /** The prose says one thing, the entity sheet says another. */
  | 'FIELD_CONTRADICTION';

/**
 * `ALERT` means the manuscript is very probably wrong. `NOTICE` means it is
 * worth a look. Nothing else exists, because a checker that cries wolf is a
 * checker the writer turns off.
 */
export type ContinuitySeverity = 'ALERT' | 'NOTICE';

export interface ContinuityFinding {
  /** Stable across runs, so a dismissal can be remembered later. */
  readonly id: string;
  readonly kind: ContinuityFindingKind;
  readonly severity: ContinuitySeverity;
  readonly title: string;
  readonly detail: string;
  readonly entityId: string | null;
  readonly documentId: string | null;
  readonly threadId: string | null;
}

export interface ContinuityDocument {
  readonly id: string;
  readonly title: string;
  /** Position in the manuscript. The engine never assumes array order. */
  readonly order: number;
  readonly wordCount: number;
  /** Version and update marker let the compiler infer a changed document safely. */
  readonly version?: number;
  readonly updatedAt?: string | null;
  readonly narrativeMode?: StoryNarrativeMode;
}

/**
 * A field whose accepted values are enumerated in `field_definitions.options`.
 *
 * Only these can be checked against the prose. With a free-text field there is
 * no vocabulary to contradict, and guessing would produce exactly the false
 * alarms this engine is built to avoid.
 */
export interface ContinuityEnumeratedField {
  readonly fieldKey: string;
  readonly label: string;
  /** What the entity sheet claims. */
  readonly value: string;
  /** Every value the field accepts, this one included. */
  readonly vocabulary: readonly string[];
}

export interface ContinuityEntity {
  readonly id: string;
  readonly name: string;
  /** Explicit names/titles accepted by the author; never inferred from prose. */
  readonly aliases?: readonly string[];
  /** `CHARACTER`, `PLACE`, `OBJECT`, `LORE`… straight from `entities.type_key`. */
  readonly typeKey: string;
  readonly enumeratedFields: readonly ContinuityEnumeratedField[];
}

export interface ContinuityMention {
  readonly documentId: string;
  readonly entityId: string;
  /**
   * Every `link_role` this pair carries. A character can be both `MENTIONED`
   * and `POV` in the same chapter — those are separate rows in
   * `document_entity_links` and would otherwise count as two appearances.
   */
  readonly roles?: readonly string[];
  /**
   * The sentences around the reference. Optional: without it the structural
   * rules still run and only the prose contradiction check goes quiet.
   */
  readonly excerpts?: readonly string[];
}

export interface ContinuityEvent {
  readonly id: string;
  readonly title: string;
  /** `timeline_events.sort_value`. Events without one cannot be ordered. */
  readonly sortValue: number | null;
  /** The chapter this event belongs to, when the writer anchored it. */
  readonly documentId: string | null;
  /** Entity id → role in the event, e.g. `MUERE`, `DIES`, `PARTE`. */
  readonly roles: Readonly<Record<string, string>>;
  readonly narrativeMode?: StoryNarrativeMode;
}

export interface ContinuityThread {
  readonly id: string;
  readonly name: string;
  readonly entityIds: readonly string[];
}

export interface ContinuityContext {
  readonly documents: readonly ContinuityDocument[];
  readonly entities: readonly ContinuityEntity[];
  readonly mentions: readonly ContinuityMention[];
  readonly events: readonly ContinuityEvent[];
  readonly threads: readonly ContinuityThread[];
}

export type StoryNarrativeMode =
  | 'CANONICAL'
  | 'FLASHBACK'
  | 'DREAM'
  | 'VISION'
  | 'MEMORY'
  | 'RECORDING'
  | 'ALTERNATE_UNIVERSE';

export const STORY_NARRATIVE_MODES: readonly StoryNarrativeMode[] = [
  'CANONICAL', 'FLASHBACK', 'DREAM', 'VISION', 'MEMORY', 'RECORDING', 'ALTERNATE_UNIVERSE',
];

export function normalizeNarrativeMode(value: unknown): StoryNarrativeMode {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return STORY_NARRATIVE_MODES.includes(normalized as StoryNarrativeMode)
    ? normalized as StoryNarrativeMode
    : 'CANONICAL';
}

/** Modes that describe presentation or imagination rather than a physical event. */
export function isNonPhysicalNarrativeMode(mode: StoryNarrativeMode | undefined): boolean {
  return mode === 'DREAM'
    || mode === 'VISION'
    || mode === 'MEMORY'
    || mode === 'RECORDING'
    || mode === 'ALTERNATE_UNIVERSE';
}

export interface ContinuityOptions {
  /** Chapters a thread may stay silent before it is called dormant. */
  readonly dormantThreadGap: number;
  /** Chapters a regular may be gone before the absence is worth a word. */
  readonly absenceGap: number;
  /** Appearances that make someone a regular, so a walk-on is not flagged. */
  readonly regularAppearances: number;
  /**
   * Roles that write a character out of the story. Matched without case or
   * accents, so `MUERE`, `muere` and `Fallece` all count.
   */
  readonly exitRoles: readonly string[];
}

export const DEFAULT_CONTINUITY_OPTIONS: ContinuityOptions = {
  dormantThreadGap: 4,
  absenceGap: 5,
  regularAppearances: 3,
  exitRoles: [
    'muere', 'fallece', 'asesinado', 'asesinada', 'desaparece',
    'exilio', 'se marcha', 'parte',
    'dies', 'death', 'killed', 'leaves', 'exits', 'departs',
  ],
};

/** Lowercase, unaccented, trimmed. Spanish roles arrive written many ways. */
export function normalizeRole(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .trim()
    .toLowerCase();
}
