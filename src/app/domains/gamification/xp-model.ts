import {uiText} from '../../shared/i18n/ui-locale';
/**
 * De dónde sale el XP y cuánto cuesta cada nivel.
 *
 * Hasta ahora el XP tenía **una sola fuente**: cruzar el umbral de un logro.
 * Ni una palabra escrita, ni un capítulo terminado, ni un día de racha daban
 * nada. Por eso el nivel era «una bola con un número»: no había nada que
 * detallar porque no había nada que desglosar.
 *
 * Aquí están las dos piezas que faltaban, puras y probables sin base de datos:
 * el reparto por fuentes y la curva de coste.
 */

export type XpSource =
  /** Palabras escritas. La moneda base de una app de escribir. */
  | 'WORDS'
  /** Capítulos terminados. Empezar lo hace cualquiera. */
  | 'CHAPTERS'
  /** Sesiones cerradas. Premia el hábito, no el volumen. */
  | 'SESSIONS'
  /** Días de racha. El único que crece solo si vuelves. */
  | 'STREAK'
  /** Logros desbloqueados. Lo que ya había. */
  | 'ACHIEVEMENTS'
  /** Revisiones resueltas. Volver sobre lo escrito también es escribir. */
  | 'REVISIONS';

export interface XpGrant {
  readonly source: XpSource;
  readonly amount: number;
  /** Lo que se le dice al escritor: «500 palabras», «3 capítulos». */
  readonly detail: string;
}

/**
 * Cuánto vale cada cosa.
 *
 * Las palabras dan poco por unidad y mucho en total, que es como debe ser: el
 * trabajo está en escribirlas. La racha da más por día que una sesión suelta
 * porque es lo único que exige volver mañana, y volver mañana es lo difícil.
 */
export const XP_RATES = {
  /** Por cada cien palabras: mil palabras son un buen día, y dan 50. */
  wordsPerHundred: 5,
  perChapter: 40,
  perSession: 15,
  perStreakDay: 8,
  perRevision: 12,
} as const;

/** Reparte el XP entre sus fuentes, con el texto que verá quien escribe. */
export function grantsFor(totals: {
  words: number;
  chapters: number;
  sessions: number;
  streakDays: number;
  revisions: number;
  achievementXp: number;
}): XpGrant[] {
  const out: XpGrant[] = [];
  const push = (source: XpSource, amount: number, detail: string) => {
    if (amount > 0) out.push({ source, amount: Math.floor(amount), detail });
  };

  const hundreds = Math.floor(Math.max(0, totals.words) / 100);
  push('WORDS', hundreds * XP_RATES.wordsPerHundred,
    `${hundreds * 100} palabras`);
  push('CHAPTERS', totals.chapters * XP_RATES.perChapter,
    `${totals.chapters} ${totals.chapters === 1 ? 'capítulo' : 'capítulos'}`);
  push('SESSIONS', totals.sessions * XP_RATES.perSession,
    `${totals.sessions} ${totals.sessions === 1 ? 'sesión' : 'sesiones'}`);
  push('STREAK', totals.streakDays * XP_RATES.perStreakDay,
    `${totals.streakDays} ${totals.streakDays === 1 ? 'día' : 'días'} de racha`);
  push('REVISIONS', totals.revisions * XP_RATES.perRevision,
    `${totals.revisions} ${totals.revisions === 1 ? 'revisión' : 'revisiones'}`);
  push('ACHIEVEMENTS', totals.achievementXp, 'logros, bonos confirmados y XP histórica conservada');

  // De mayor a menor: quien mira el desglose quiere saber de dónde viene el
  // grueso, no leer una lista en el orden en que la escribí.
  return out.sort((a, b) => b.amount - a.amount);
}

export function totalXp(grants: readonly XpGrant[]): number {
  return grants.reduce((sum, grant) => sum + grant.amount, 0);
}

/**
 * Lo que cuesta pasar de un nivel al siguiente.
 *
 * La curva anterior era `50 · nivel^1.3`: subía, pero poco. Del nivel 10 al 11
 * costaba 997 y del 40 al 41 costaba 5 400 — solo cinco veces más habiendo
 * cuadruplicado el nivel. Eso hace que los niveles altos lleguen casi solos y
 * dejen de significar nada.
 *
 * `60 · nivel^1.55` mantiene los primeros niveles a tiro —el 2 cuesta 60, el 5
 * unos 660— y hace que el 40 pida 21 000. Sube de verdad sin volverse un muro:
 * el objetivo es que llegar al 30 se note, no que sea imposible.
 */
export const XP_BASE = 60;
export const XP_EXPONENT = 1.55;
/** La cima narrativa: a partir de aquí progresa la maestría, no el número. */
export const MAX_LEVEL = 50;

export interface XpCurvePoint {
  readonly level: number;
  /** Coste de este nivel al siguiente; cero en el nivel máximo. */
  readonly cost: number;
  /** XP total necesario para comenzar este nivel. */
  readonly cumulativeXp: number;
  readonly milestone: boolean;
}

/** Hitos visibles de la ruta. Son navegación, no fuentes nuevas de XP. */
export const LEVEL_MILESTONES: readonly number[] = [5, 10, 15, 20, 25, 30, 35, 40, 45, MAX_LEVEL];

export function xpForLevel(level: number): number {
  if (!Number.isFinite(level) || level < 1) return XP_BASE;
  return Math.floor(XP_BASE * Math.pow(level, XP_EXPONENT));
}

export interface LevelProgress {
  readonly level: number;
  /** XP acumulado dentro del nivel actual. */
  readonly intoLevel: number;
  /** Lo que pide este nivel entero. */
  readonly levelCost: number;
  /** Cuánto falta para el siguiente. */
  readonly remaining: number;
  /** De 0 a 1, para la barra. */
  readonly ratio: number;
}

/**
 * En qué nivel está alguien y cuánto le falta.
 *
 * El bucle es el mismo que usa la función del servidor, para que cliente y
 * base no puedan discrepar: si aquí se dijera nivel 12 y allí 11, el sello de
 * subida saltaría en un sitio y no en el otro.
 */
export function levelFromXp(total: number): LevelProgress {
  const xp = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  let level = 1;
  let consumed = 0;

  // Tope de seguridad: sin él, un XP corrupto de miles de millones colgaría
  // la pestaña dando vueltas.
  while (level < MAX_LEVEL) {
    const cost = xpForLevel(level);
    if (consumed + cost > xp) break;
    consumed += cost;
    level++;
  }

  if (level === MAX_LEVEL) {
    return {
      level,
      intoLevel: Math.max(0, xp - consumed),
      levelCost: 0,
      remaining: 0,
      ratio: 1,
    };
  }

  const levelCost = xpForLevel(level);
  const intoLevel = xp - consumed;
  return {
    level,
    intoLevel,
    levelCost,
    remaining: Math.max(0, levelCost - intoLevel),
    ratio: levelCost > 0 ? Math.min(1, intoLevel / levelCost) : 0,
  };
}

/** El XP total que hace falta para alcanzar un nivel. */
export function xpToReachLevel(level: number): number {
  let total = 0;
  const target = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)));
  for (let at = 1; at < target; at++) total += xpForLevel(at);
  return total;
}

/**
 * Simulación completa usada por tests, documentación y Manager Studio.
 * Mantenerla pura permite revisar la economía antes de cambiar una constante.
 */
export function simulateXpCurve(maxLevel = MAX_LEVEL): XpCurvePoint[] {
  const cap = Math.min(MAX_LEVEL, Math.max(1, Math.floor(maxLevel)));
  let cumulativeXp = 0;
  return Array.from({ length: cap }, (_, index) => {
    const level = index + 1;
    const point: XpCurvePoint = {
      level,
      cost: level === MAX_LEVEL ? 0 : xpForLevel(level),
      cumulativeXp,
      milestone: LEVEL_MILESTONES.includes(level),
    };
    cumulativeXp += point.cost;
    return point;
  });
}

/** Cómo se llama cada fuente cuando hay que enseñarla. */
export const XP_SOURCE_LABEL: Readonly<Record<XpSource, string>> = {
  get WORDS(){return uiText("Palabras escritas");},
  get CHAPTERS(){return uiText("Capítulos terminados");},
  get SESSIONS(){return uiText("Sesiones cerradas");},
  get STREAK(){return uiText("Racha diaria");},
  get REVISIONS(){return uiText("Revisiones resueltas");},
  get ACHIEVEMENTS(){return uiText("Logros y bonos");},
};

export const XP_SOURCE_ICON: Readonly<Record<XpSource, string>> = {
  WORDS: 'pen-line',
  CHAPTERS: 'book-open',
  SESSIONS: 'clock',
  STREAK: 'flame',
  REVISIONS: 'shield-check',
  ACHIEVEMENTS: 'star',
};
