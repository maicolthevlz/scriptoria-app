import {uiText} from '../../shared/i18n/ui-locale';
import { WritingMode, WritingSession } from './writing.models';

/**
 * WRITING SESSIONS — session intent
 *
 * The database already stores `mode: 'FIRST_DRAFT' | 'REVISION'`, which is a
 * two-value answer to a four-value question. Rather than migrate a column
 * that is already in use, intent is stored alongside it in the session's
 * metadata and *derives* a compatible `mode` — so old rows keep working and
 * a session started by an older build still reads correctly.
 */
export type SessionIntent = 'WRITE' | 'REVISE' | 'PLAN' | 'WORLDBUILD';

export interface SessionIntentOption {
  readonly intent: SessionIntent;
  readonly label: string;
  readonly description: string;
  readonly icon: string;
}

export const SESSION_INTENTS: readonly SessionIntentOption[] = [
  {
    intent: 'WRITE',
    get label(){return uiText("Escribir");},
    get description(){return uiText("Avanzar el manuscrito.");},
    icon: 'pen-line',
  },
  {
    intent: 'REVISE',
    get label(){return uiText("Revisar");},
    get description(){return uiText("Pulir lo que ya existe.");},
    icon: 'check-square',
  },
  {
    intent: 'PLAN',
    get label(){return uiText("Planear");},
    get description(){return uiText("Estructura, escaleta y decisiones.");},
    icon: 'git-branch',
  },
  {
    intent: 'WORLDBUILD',
    get label(){return uiText("Worldbuilding");},
    get description(){return uiText("Personajes, lugares y reglas del mundo.");},
    icon: 'globe',
  },
];

const INTENTS = new Set<SessionIntent>(['WRITE', 'REVISE', 'PLAN', 'WORLDBUILD']);

/**
 * Only revision maps to `REVISION`; planning and worldbuilding are drafting
 * activities as far as the existing progression rules are concerned, and
 * silently reclassifying them would change a writer's streak.
 */
export function modeForIntent(intent: SessionIntent): WritingMode {
  return intent === 'REVISE' ? 'REVISION' : 'FIRST_DRAFT';
}

export function normalizeIntent(value: unknown, fallbackMode?: WritingMode): SessionIntent {
  if (typeof value === 'string' && INTENTS.has(value as SessionIntent)) {
    return value as SessionIntent;
  }
  // A session from before intents existed still has a mode to infer from.
  return fallbackMode === 'REVISION' ? 'REVISE' : 'WRITE';
}

export function intentOf(session: Pick<WritingSession, 'mode'> & {
  metadata?: Record<string, unknown> | null;
}): SessionIntent {
  return normalizeIntent(session.metadata?.['intent'], session.mode);
}

export function intentLabel(intent: SessionIntent): string {
  return SESSION_INTENTS.find(option => option.intent === intent)?.label ?? 'Escribir';
}

export function intentIcon(intent: SessionIntent): string {
  return SESSION_INTENTS.find(option => option.intent === intent)?.icon ?? 'pen-line';
}

/* ══════════════════════════════════════════════════════════════════
   Session summary
   ══════════════════════════════════════════════════════════════════ */

export interface SessionSummary {
  readonly intent: SessionIntent;
  readonly minutes: number;
  readonly words: number;
  readonly goalWords: number | null;
  readonly goalMet: boolean;
  readonly documentTitle: string;
}

export function summarizeSession(
  session: WritingSession,
  documentTitle: string,
  intent: SessionIntent,
): SessionSummary {
  const words = Math.max(0, session.wordsWritten);
  const goalWords = session.goalWords && session.goalWords > 0 ? session.goalWords : null;

  return {
    intent,
    minutes: Math.max(0, Math.round(session.activeSeconds / 60)),
    words,
    goalWords,
    // A session with no declared goal is never "failed"; it simply had none.
    goalMet: goalWords === null ? true : words >= goalWords,
    documentTitle,
  };
}

/* ══════════════════════════════════════════════════════════════════
   History
   ══════════════════════════════════════════════════════════════════ */

export interface SessionDayTotals {
  readonly date: string;
  readonly minutes: number;
  readonly words: number;
  readonly sessions: number;
}

/**
 * Groups sessions into local days.
 *
 * Deliberately reports totals and nothing else — no streak-breaking, no
 * "you missed a day". History here is a record of creative time, not a
 * compliance report (§9.3).
 */
export function groupSessionsByDay(
  sessions: readonly WritingSession[],
): SessionDayTotals[] {
  const days = new Map<string, { minutes: number; words: number; sessions: number }>();

  for (const session of sessions) {
    const date = localDate(session.startedAt);
    const current = days.get(date) ?? { minutes: 0, words: 0, sessions: 0 };
    days.set(date, {
      minutes: current.minutes + Math.round(session.activeSeconds / 60),
      words: current.words + Math.max(0, session.wordsWritten),
      sessions: current.sessions + 1,
    });
  }

  return [...days.entries()]
    .map(([date, totals]) => ({ date, ...totals }))
    .sort((first, second) => second.date.localeCompare(first.date));
}

export function totalsByIntent(
  sessions: readonly { intent: SessionIntent; activeSeconds: number }[],
): Record<SessionIntent, number> {
  const totals: Record<SessionIntent, number> = {
    WRITE: 0, REVISE: 0, PLAN: 0, WORLDBUILD: 0,
  };

  for (const session of sessions) {
    totals[session.intent] += Math.round(session.activeSeconds / 60);
  }

  return totals;
}

/** Local calendar day — `toISOString` would shift days for negative offsets. */
function localDate(value: Date): string {
  const month = `${value.getMonth() + 1}`.padStart(2, '0');
  const day = `${value.getDate()}`.padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}
