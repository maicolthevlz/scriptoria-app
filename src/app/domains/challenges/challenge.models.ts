/* ═══════════════════════════════════════════════════════════════════
   SCRIPTORIA — CHALLENGE ENGINE (contrato)

   Retos diarios derivados de lo que el escritor ya hace. El motor es una
   función pura: recibe una foto del estado real y devuelve retos. No lee de
   la red, no escribe en la base de datos y no depende de Angular, así que se
   puede probar entero sin levantar la aplicación.

   Deliberadamente basado en reglas y catálogo, no en IA: elegir «continúa el
   capítulo que dejaste a medias» no necesita un modelo, necesita saber qué
   documento tocaste ayer.
   ═══════════════════════════════════════════════════════════════════ */

export type ChallengeKind =
  | 'WRITE_WORDS'
  | 'CONTINUE_DOCUMENT'
  | 'COMPLETE_CHAPTER'
  | 'WRITE_MINUTES'
  | 'REVIEW_FINDINGS'
  | 'REVISE_CHAPTER'
  | 'CREATE_CHARACTER'
  | 'DEEPEN_CHARACTER'
  | 'ADD_PLACE'
  | 'CONNECT_CHARACTERS'
  | 'WORK_PLOT'
  | 'RECOVER_STREAK';

/** Neutral difficulty, mirrored by the XP the challenge is worth. */
export type ChallengeDifficulty = 'LIGERO' | 'NORMAL' | 'EXIGENTE';

export type ChallengeStatus = 'OPEN' | 'COMPLETED' | 'EXPIRED';

/** Where the challenge sends the writer, and what its progress counts. */
export type ChallengeMetric =
  | 'WORDS_WRITTEN'
  | 'ACTIVE_MINUTES'
  | 'DOCUMENTS_TOUCHED'
  | 'CHAPTERS_COMPLETED'
  | 'FINDINGS_RESOLVED'
  | 'ENTITIES_CREATED'
  | 'ENTITY_FIELDS_FILLED'
  | 'RELATIONS_CREATED'
  | 'PLOT_THREADS_TOUCHED';

export interface Challenge {
  /** Stable within a day, so re-running the engine does not duplicate it. */
  readonly key: string;
  readonly kind: ChallengeKind;
  readonly title: string;
  /** Second line: why this one, today. Never scolding. */
  readonly rationale: string;
  readonly difficulty: ChallengeDifficulty;
  readonly xpReward: number;
  readonly metric: ChallengeMetric;
  readonly target: number;
  readonly progress: number;
  readonly status: ChallengeStatus;
  /** ISO date (local) the challenge belongs to. */
  readonly forDate: string;
  readonly projectId: string | null;
  readonly documentId: string | null;
}

/**
 * The real state the engine reasons over. Every field is optional-safe: a
 * brand-new account with nothing in it must still get a sensible challenge.
 */
export interface ChallengeContext {
  readonly forDate: string;
  readonly projectId: string | null;
  readonly projectTitle: string | null;

  /** Streak and goals, straight from the gamification dashboard. */
  readonly currentStreak: number;
  readonly daysSinceLastActivity: number;
  readonly weeklyWordsGoal: number;
  readonly dailyMinutesGoal: number;

  /** What happened lately. */
  readonly wordsWrittenToday: number;
  readonly activeMinutesToday: number;
  readonly wordsWrittenLast7Days: number;

  /** The document the writer left open, if any. */
  readonly openDocumentId: string | null;
  readonly openDocumentTitle: string | null;
  readonly openDocumentWordCount: number;

  /** Chapters that are started but not finished. */
  readonly chaptersInDraft: number;
  /** Chapters explicitly marked as needing work. */
  readonly chaptersNeedingWork: number;

  /** Review Center pressure. */
  readonly openFindings: number;

  /** Worldbuilding shape. */
  readonly characterCount: number;
  readonly placeCount: number;
  readonly relationCount: number;
  readonly plotThreadCount: number;
  /** Characters with an empty summary — the cheapest "deepen me" signal. */
  readonly charactersWithoutSummary: number;
}

/** XP is a function of difficulty, so the catalogue cannot drift. */
export const CHALLENGE_XP: Readonly<Record<ChallengeDifficulty, number>> = {
  LIGERO: 15,
  NORMAL: 30,
  EXIGENTE: 60,
};

export function challengeProgressPercent(challenge: Challenge): number {
  if (challenge.target <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((challenge.progress / challenge.target) * 100)));
}

export function isChallengeComplete(challenge: Challenge): boolean {
  return challenge.progress >= challenge.target;
}
