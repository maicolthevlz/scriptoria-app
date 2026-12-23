import {
  CHALLENGE_XP,
  Challenge,
  ChallengeContext,
  ChallengeDifficulty,
  ChallengeKind,
  ChallengeMetric,
} from './challenge.models';

/**
 * Rule-based daily challenges.
 *
 * Each rule answers one question about the writer's real state and, if it
 * applies, proposes a challenge with a weight. The heaviest few are kept.
 * Weights encode editorial judgement, not randomness:
 *
 *   · a broken streak outranks everything — getting back is the whole job;
 *   · an open document outranks a blank word count, because continuing is
 *     easier than starting;
 *   · worldbuilding only surfaces when the manuscript is not starving.
 *
 * Pure and synchronous on purpose: no clock, no network, no injection. The
 * caller supplies `forDate`, so tests are deterministic.
 */

interface Candidate {
  readonly weight: number;
  readonly kind: ChallengeKind;
  readonly title: string;
  readonly rationale: string;
  readonly difficulty: ChallengeDifficulty;
  readonly metric: ChallengeMetric;
  readonly target: number;
  readonly progress: number;
  readonly documentId?: string | null;
}

const MAX_DAILY_CHALLENGES = 3;

export function generateDailyChallenges(
  context: ChallengeContext,
  limit = MAX_DAILY_CHALLENGES,
): Challenge[] {
  const candidates = [
    ...recoveryRules(context),
    ...manuscriptRules(context),
    ...reviewRules(context),
    ...worldbuildingRules(context),
  ];

  const chosen = candidates
    .sort((first, second) => second.weight - first.weight)
    .filter(uniqueByKind())
    .slice(0, Math.max(1, limit));

  // A brand-new account matches almost nothing; it still deserves a first step.
  if (!chosen.length) chosen.push(firstStep(context));

  return chosen.map(candidate => toChallenge(candidate, context));
}

/* ── Recuperar continuidad ────────────────────────────────────────── */

function recoveryRules(context: ChallengeContext): Candidate[] {
  if (context.daysSinceLastActivity < 2) return [];

  // Deliberately small. After a gap the goal is to reopen the file at all,
  // and a demanding target is exactly what keeps someone away another day.
  return [{
    weight: 100,
    kind: 'RECOVER_STREAK',
    title: 'Vuelve al manuscrito',
    rationale: context.daysSinceLastActivity >= 7
      ? 'Ha pasado más de una semana. Basta con abrir y escribir un párrafo.'
      : 'Un par de días fuera. Retomar hoy mantiene el hilo.',
    difficulty: 'LIGERO',
    metric: 'WORDS_WRITTEN',
    target: 120,
    progress: context.wordsWrittenToday,
  }];
}

/* ── Manuscrito ───────────────────────────────────────────────────── */

function manuscriptRules(context: ChallengeContext): Candidate[] {
  const out: Candidate[] = [];

  if (context.openDocumentId) {
    out.push({
      weight: 82,
      kind: 'CONTINUE_DOCUMENT',
      title: `Continúa «${context.openDocumentTitle ?? 'tu capítulo'}»`,
      rationale: 'Lo dejaste abierto. Seguir cuesta menos que empezar.',
      difficulty: 'NORMAL',
      metric: 'WORDS_WRITTEN',
      target: 400,
      progress: context.wordsWrittenToday,
      documentId: context.openDocumentId,
    });
  }

  // The weekly goal, divided into a day. Falls back to a sane figure so the
  // challenge never reads "escribe 0 palabras".
  const dailyWords = Math.max(200, Math.round((context.weeklyWordsGoal || 3000) / 7));
  out.push({
    weight: context.openDocumentId ? 55 : 78,
    kind: 'WRITE_WORDS',
    title: `Escribe ${dailyWords} palabras`,
    rationale: 'Tu ritmo de la semana, repartido en un día.',
    difficulty: dailyWords >= 700 ? 'EXIGENTE' : 'NORMAL',
    metric: 'WORDS_WRITTEN',
    target: dailyWords,
    progress: context.wordsWrittenToday,
  });

  if (context.dailyMinutesGoal > 0) {
    out.push({
      weight: 48,
      kind: 'WRITE_MINUTES',
      title: `Escribe ${context.dailyMinutesGoal} minutos`,
      rationale: 'Tiempo en la silla, sin mirar el contador de palabras.',
      difficulty: context.dailyMinutesGoal >= 45 ? 'EXIGENTE' : 'LIGERO',
      metric: 'ACTIVE_MINUTES',
      target: context.dailyMinutesGoal,
      progress: context.activeMinutesToday,
    });
  }

  // Only worth asking when there is something nearly done to close.
  if (context.chaptersInDraft > 0) {
    out.push({
      weight: 60,
      kind: 'COMPLETE_CHAPTER',
      title: 'Termina un capítulo',
      rationale: `Tienes ${context.chaptersInDraft} en borrador. Cerrar uno cambia el ánimo.`,
      difficulty: 'EXIGENTE',
      metric: 'CHAPTERS_COMPLETED',
      target: 1,
      progress: 0,
    });
  }

  return out;
}

/* ── Revisión ─────────────────────────────────────────────────────── */

function reviewRules(context: ChallengeContext): Candidate[] {
  const out: Candidate[] = [];

  if (context.openFindings > 0) {
    // Never "resolve all of them": the pile is the reason people avoid it.
    const target = Math.min(5, Math.max(2, Math.round(context.openFindings / 4)));
    out.push({
      weight: context.openFindings >= 12 ? 74 : 52,
      kind: 'REVIEW_FINDINGS',
      title: `Resuelve ${target} sugerencias`,
      rationale: `Hay ${context.openFindings} esperando en revisión. No hace falta vaciarlas hoy.`,
      difficulty: 'NORMAL',
      metric: 'FINDINGS_RESOLVED',
      target,
      progress: 0,
    });
  }

  if (context.chaptersNeedingWork > 0) {
    out.push({
      weight: 58,
      kind: 'REVISE_CHAPTER',
      title: 'Relee un capítulo marcado a mejorar',
      rationale: 'Lo marcaste tú. Veinte minutos suelen bastar para desatascarlo.',
      difficulty: 'NORMAL',
      metric: 'ACTIVE_MINUTES',
      target: 20,
      progress: context.activeMinutesToday,
    });
  }

  return out;
}

/* ── Mundo ────────────────────────────────────────────────────────── */

function worldbuildingRules(context: ChallengeContext): Candidate[] {
  // Worldbuilding is a pleasure that can quietly replace writing. It only
  // gets offered when the manuscript has been moving this week.
  const manuscriptAlive = context.wordsWrittenLast7Days >= 300;
  if (!manuscriptAlive) return [];

  const out: Candidate[] = [];

  if (context.charactersWithoutSummary > 0) {
    out.push({
      weight: 44,
      kind: 'DEEPEN_CHARACTER',
      title: 'Da fondo a un personaje',
      rationale: `${context.charactersWithoutSummary} sin una sola línea que los describa.`,
      difficulty: 'LIGERO',
      metric: 'ENTITY_FIELDS_FILLED',
      target: 1,
      progress: 0,
    });
  } else if (context.characterCount === 0) {
    out.push({
      weight: 50,
      kind: 'CREATE_CHARACTER',
      title: 'Crea tu primer personaje',
      rationale: 'La historia va a necesitar a alguien que la habite.',
      difficulty: 'LIGERO',
      metric: 'ENTITIES_CREATED',
      target: 1,
      progress: 0,
    });
  }

  if (context.placeCount === 0) {
    out.push({
      weight: 40,
      kind: 'ADD_PLACE',
      title: 'Añade un lugar',
      rationale: 'Todavía no hay ningún sitio donde ocurran las cosas.',
      difficulty: 'LIGERO',
      metric: 'ENTITIES_CREATED',
      target: 1,
      progress: 0,
    });
  }

  // Two or more characters and nothing tying them together.
  if (context.characterCount >= 2 && context.relationCount === 0) {
    out.push({
      weight: 46,
      kind: 'CONNECT_CHARACTERS',
      title: 'Conecta dos personajes',
      rationale: 'Tienes reparto, pero ninguna relación registrada entre ellos.',
      difficulty: 'LIGERO',
      metric: 'RELATIONS_CREATED',
      target: 1,
      progress: 0,
    });
  }

  if (context.plotThreadCount === 0 && context.chaptersInDraft >= 2) {
    out.push({
      weight: 42,
      kind: 'WORK_PLOT',
      title: 'Abre un hilo de trama',
      rationale: 'Ya hay capítulos en marcha y ninguna trama que los ordene.',
      difficulty: 'LIGERO',
      metric: 'PLOT_THREADS_TOUCHED',
      target: 1,
      progress: 0,
    });
  }

  return out;
}

/* ── Fallback ─────────────────────────────────────────────────────── */

function firstStep(context: ChallengeContext): Candidate {
  return {
    weight: 1,
    kind: 'WRITE_WORDS',
    title: 'Escribe 200 palabras',
    rationale: 'El primer paso del estudio. Nada más por hoy.',
    difficulty: 'LIGERO',
    metric: 'WORDS_WRITTEN',
    target: 200,
    progress: context.wordsWrittenToday,
  };
}

/* ── Helpers ──────────────────────────────────────────────────────── */

/** One challenge per kind: three variations of "write" is not a day's plan. */
function uniqueByKind(): (candidate: Candidate) => boolean {
  const seen = new Set<ChallengeKind>();
  return candidate => {
    if (seen.has(candidate.kind)) return false;
    seen.add(candidate.kind);
    return true;
  };
}

function toChallenge(candidate: Candidate, context: ChallengeContext): Challenge {
  const progress = Math.max(0, candidate.progress);
  return {
    // Stable per day and kind, so regenerating cannot duplicate a challenge.
    key: `${context.forDate}:${candidate.kind}`,
    kind: candidate.kind,
    title: candidate.title,
    rationale: candidate.rationale,
    difficulty: candidate.difficulty,
    xpReward: CHALLENGE_XP[candidate.difficulty],
    metric: candidate.metric,
    target: candidate.target,
    progress,
    status: progress >= candidate.target ? 'COMPLETED' : 'OPEN',
    forDate: context.forDate,
    projectId: context.projectId,
    documentId: candidate.documentId ?? null,
  };
}
