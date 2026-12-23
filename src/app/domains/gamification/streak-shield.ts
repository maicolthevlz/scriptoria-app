/**
 * El seguro de racha.
 *
 * El día que más gente se pierde no es el primero: es el día siguiente al que
 * se rompió una racha de treinta. Quien lleva un mes escribiendo y falla una
 * noche no vuelve a empezar desde uno —cierra la aplicación—. El escudo existe
 * para eso y para nada más: cubre **un** día, y solo el de ayer.
 *
 * Las reglas viven aquí, puras, porque son las que hay que poder discutir:
 *
 * - **Se ganan escribiendo.** Uno cada siete días de racha, tres como máximo.
 *   No se regalan al instalar ni se acumulan indefinidamente: un inventario
 *   infinito convierte la racha en un número que ya no significa nada.
 * - **Cubren ayer, no la semana pasada.** Un escudo tapa un hueco de un día
 *   entre dos días que sí existen. Si faltan dos, la racha ya se rompió y
 *   fingir lo contrario es mentirle a quien la mira.
 * - **No se gastan solos.** Se ofrece y se acepta con un toque. Un escudo que
 *   desaparece sin que nadie lo vea no consuela a nadie: la mitad del valor
 *   está en enterarse de que había una red.
 *
 * El servidor manda: `refresh_my_gamification` calcula la racha uniendo los
 * días escritos con los días cubiertos. Esto es la misma decisión del lado del
 * cliente, para saber qué enseñar antes de preguntar.
 */

/** Días de racha que cuesta cada escudo. */
export const DAYS_PER_SHIELD = 7;

/** Tope del inventario. Más que esto y la racha deja de medir constancia. */
export const MAX_SHIELDS = 3;

/**
 * Los hitos ganados con los días **escritos**, no con la racha.
 *
 * Espejo exacto del disparador `grant_streak_shields`. Se cuenta contra los
 * días escritos acumulados porque ese número no retrocede: si se contara
 * contra la racha, romperla y recuperarla con un escudo volvería a conceder
 * todos los hitos de golpe y un escudo compraría tres.
 *
 * No tiene tope, y el tope está en el inventario: quien lleva mil días
 * escritos sigue ganando uno cada siete, pero no puede guardar más de
 * `MAX_SHIELDS`.
 */
export function shieldMilestones(writtenDays: number): number {
  if (!Number.isFinite(writtenDays) || writtenDays <= 0) return 0;
  return Math.floor(writtenDays / DAYS_PER_SHIELD);
}

/** Días escritos que faltan para el siguiente escudo. */
export function daysToNextShield(writtenDays: number): number {
  const safe = Number.isFinite(writtenDays) ? Math.max(0, Math.floor(writtenDays)) : 0;
  return DAYS_PER_SHIELD - (safe % DAYS_PER_SHIELD);
}

/** La fecha en el formato de `user_activity_days`: `YYYY-MM-DD` en UTC. */
export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Desplaza una fecha `YYYY-MM-DD` en días, sin cruzar husos por el camino. */
export function shiftDay(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number);
  return dayKey(new Date(Date.UTC(year!, month! - 1, day! + days)));
}

export type StreakState =
  /** Nunca ha escrito, o la racha ya era cero antes de todo esto. */
  | 'NO_STREAK'
  /** Hoy ya cuenta. No hay nada que hacer. */
  | 'SAFE'
  /** Escribió ayer pero hoy todavía no: se pierde esta noche. */
  | 'AT_RISK'
  /** Falta ayer y no hay con qué taparlo. */
  | 'LOST';

export interface ShieldSituation {
  readonly state: StreakState;
  /** El día que cubriría un escudo ahora mismo, o null si no procede. */
  readonly repairDate: string | null;
  /** Escudos disponibles. */
  readonly shields: number;
  /** Cuánta racha está en juego: lo que se pierde si hoy no pasa nada. */
  readonly atStake: number;
}

export interface ShieldInput {
  /** Hoy, en la misma escala que los días de actividad. */
  readonly today: string;
  /** Días con actividad real. */
  readonly activeDates: ReadonlySet<string>;
  /** Días ya cubiertos por un escudo. */
  readonly frozenDates: ReadonlySet<string>;
  readonly currentStreak: number;
  readonly shields: number;
}

/**
 * Qué pasa con la racha ahora mismo y si hay algo que salvar.
 *
 * `repairDate` es independiente del estado a propósito. Quien ya escribió hoy
 * después de fallar ayer sigue teniendo un hueco que tapar: cubrirlo une la
 * racha vieja con la de hoy en vez de dejar dos trozos. Esa es justamente la
 * situación en la que el escudo vale más.
 */
export function shieldSituation(input: ShieldInput): ShieldSituation {
  const { today, currentStreak, shields } = input;
  const covered = (day: string) => input.activeDates.has(day) || input.frozenDates.has(day);

  const yesterday = shiftDay(today, -1);
  const before = shiftDay(today, -2);

  // Solo se tapa un hueco entre dos días que existen: un escudo puesto al aire
  // no une nada, y gastarlo así es quitárselo a quien lo necesitaba.
  const repairable = shields > 0 && !covered(yesterday) && covered(before);

  const state: StreakState = covered(today)
    ? 'SAFE'
    : covered(yesterday)
      ? 'AT_RISK'
      : currentStreak > 0 || repairable
        ? 'LOST'
        : 'NO_STREAK';

  return {
    state,
    repairDate: repairable ? yesterday : null,
    shields,
    atStake: Math.max(0, currentStreak),
  };
}

/**
 * Horas que le quedan al día de la racha.
 *
 * **Se cuenta contra la medianoche UTC, no contra la del escritor**, y no es un
 * descuido: `track_owned_content_activity` sella cada día como
 * `(statement_timestamp() at time zone 'UTC')::date`, así que el día que la
 * racha cuenta es el día UTC para todo el mundo. Enseñar aquí las horas que
 * faltan para *su* medianoche daría una cifra tranquilizadora y falsa: quien
 * escribe en Bogotá a las nueve de la noche ya está en el día siguiente.
 *
 * (Que el corte sea UTC es discutible como producto —a un escritor de la costa
 * oeste le quita la tarde— pero eso es una decisión del sistema entero, no de
 * este aviso. Mientras sea así, esto dice la verdad sobre ello.)
 */
export function hoursLeftInStreakDay(now: Date): number {
  const elapsed = now.getUTCHours() * 60 + now.getUTCMinutes();
  return Math.max(0, Math.ceil((24 * 60 - elapsed) / 60));
}
