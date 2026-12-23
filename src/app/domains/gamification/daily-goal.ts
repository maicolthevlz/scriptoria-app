/**
 * La meta del día, y el mínimo que salva el día.
 *
 * Scriptoria pedía 3000 palabras a la semana a todo el mundo: al que escribe
 * 200 al día le sobra, y al que escribe 90 le dice cada lunes que va perdiendo.
 * Una meta que no se puede cumplir no motiva — enseña a no mirarla.
 *
 * Dos decisiones, y las dos importan más que cualquier recompensa:
 *
 * 1. **La meta sale de su propia media**, no de un número redondo elegido por
 *    nosotros. Y sale de la **mediana** de sus días escritos, no del promedio:
 *    un domingo de cuatro mil palabras no puede subirle el listón el resto del
 *    mes. Después se rebaja a cuatro quintos, porque la meta tiene que ser
 *    alcanzable en un día normal, no en su mejor día.
 *
 * 2. **Cincuenta palabras salvan el día.** Es el número más importante de todo
 *    esto. La cadena no se rompe por los días buenos, se rompe por el martes
 *    en que alguien llegó reventado a las once de la noche: si ese día es
 *    imposible, se pierde la racha y detrás la persona. Un mínimo ridículo no
 *    devalúa la meta —la meta sigue ahí, en su sitio, y se ve— sino que le da
 *    a un mal día una salida que no es rendirse.
 */

/** El mínimo que mantiene el día en pie. Ridículo a propósito. */
export const RESCUE_WORDS = 50;

/** Suelo y techo de la meta sugerida. */
export const MIN_DAILY_GOAL = 100;
export const MAX_DAILY_GOAL = 5000;

/** Días escritos que hacen falta para hablar de costumbre. */
const MIN_SAMPLE_DAYS = 4;

/** Ventana que se mira hacia atrás. */
const WINDOW_DAYS = 28;

/** Lo alcanzable frente a lo habitual: cuatro quintos de su mediana. */
const ACHIEVABLE_FACTOR = 0.8;

export type DayOutcome =
  /** Todavía no cuenta nada de hoy. */
  | 'PENDING'
  /** Llegó al mínimo: el día está salvado aunque la meta quede lejos. */
  | 'RESCUED'
  /** Meta cumplida. */
  | 'MET';

export interface DailyGoalState {
  /** La meta de hoy, en palabras. */
  readonly words: number;
  /** De dónde sale, para poder decirlo sin mentir. */
  readonly source: 'ADAPTIVE' | 'CONFIGURED';
  readonly rescue: number;
  readonly writtenToday: number;
  readonly outcome: DayOutcome;
  /** Avance hacia la meta, acotado a 100. */
  readonly percent: number;
}

export interface DayWords {
  readonly date: string;
  readonly wordsWritten: number;
}

/**
 * La mediana de lo que escribe **en los días que escribe**.
 *
 * Los días en blanco se excluyen a propósito: si contaran, alguien que escribe
 * tres días a la semana tendría una mediana de cero y una meta de cero, que no
 * es una meta sino una broma.
 *
 * Devuelve null mientras no haya muestra suficiente. Con dos días no hay
 * costumbre que medir y adivinarla da un número peor que el de por defecto.
 */
export function habitualDailyWords(days: readonly DayWords[], today: string): number | null {
  const written = days
    .filter(day => day.date < today && day.wordsWritten > 0)
    .slice(-WINDOW_DAYS)
    .map(day => day.wordsWritten)
    .sort((left, right) => left - right);

  if (written.length < MIN_SAMPLE_DAYS) return null;

  const middle = Math.floor(written.length / 2);
  return written.length % 2
    ? written[middle]!
    : Math.round((written[middle - 1]! + written[middle]!) / 2);
}

/**
 * La meta de hoy.
 *
 * Con costumbre conocida manda la costumbre; sin ella se reparte la meta
 * semanal configurada entre siete, que es lo que el escritor ya había pedido.
 * Se redondea a múltiplos de veinticinco porque «escribe 487 palabras» suena a
 * hoja de cálculo y «escribe 475» suena a alguien que te conoce.
 */
export function dailyGoal(input: {
  readonly days: readonly DayWords[];
  readonly today: string;
  readonly weeklyWords: number;
  readonly writtenToday: number;
}): DailyGoalState {
  const habitual = habitualDailyWords(input.days, input.today);
  const raw = habitual !== null
    ? habitual * ACHIEVABLE_FACTOR
    : input.weeklyWords / 7;

  const words = clamp(roundTo(raw, 25), MIN_DAILY_GOAL, MAX_DAILY_GOAL);
  const writtenToday = Math.max(0, Math.round(input.writtenToday));

  return {
    words,
    source: habitual !== null ? 'ADAPTIVE' : 'CONFIGURED',
    rescue: RESCUE_WORDS,
    writtenToday,
    outcome: writtenToday >= words ? 'MET' : writtenToday >= RESCUE_WORDS ? 'RESCUED' : 'PENDING',
    percent: words > 0 ? Math.min(100, Math.floor((writtenToday / words) * 100)) : 100,
  };
}

/**
 * Lo que falta para salvar el día, o cero si ya está salvado.
 *
 * Existe para poder decir «te faltan 30 palabras» en vez de «no has escrito».
 * La primera frase es un empujón; la segunda es un reproche.
 */
export function wordsToRescue(state: DailyGoalState): number {
  return Math.max(0, state.rescue - state.writtenToday);
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
