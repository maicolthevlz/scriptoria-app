/**
 * El sprint compartido: la cita de las nueve.
 *
 * Todo lo demás en Scriptoria es una relación entre el escritor y su obra.
 * Esto es lo único que le pone a alguien **al otro lado**, y por eso es la
 * pieza social más fuerte que puede tener una aplicación de escritura: no
 * compite con nadie por escribir más, pero a las nueve hay gente escribiendo y
 * eso es una razón para sentarse. La cultura del NaNoWriMo vive de esto desde
 * antes de que existiera ninguna app.
 *
 * Decisiones que están aquí porque son las discutibles:
 *
 * - **La sala mide el total del grupo, no quién gana.** El ranking existe
 *   —saber que Marta lleva 300 empuja— pero lo que se enseña grande es la suma.
 *   Un marcador individual convierte a un escritor lento en un perdedor, y un
 *   escritor lento que se siente perdedor cierra la aplicación.
 * - **Las palabras las declara cada cliente.** Se puede mentir. Es una sala
 *   para escribir con gente, no una liga con premios: poner un anticopia
 *   encima costaría más que el problema que evita.
 * - **El código evita caracteres ambiguos.** Un código que se dicta en voz alta
 *   por WhatsApp no puede tener `0` y `O`.
 */

/** Los tiempos clásicos del sprint. Veinticinco es el pomodoro. */
export const SPRINT_DURATIONS = [10, 15, 25, 45] as const;
export type SprintDuration = typeof SPRINT_DURATIONS[number];

/** Sin `0/O`, `1/I/L`: el código se dicta en voz alta. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;

export type SprintPhase =
  /** Creado y todavía sin empezar: hay tiempo de que entre gente. */
  | 'WAITING'
  /** Corriendo. */
  | 'RUNNING'
  /** Terminado: se enseña el resultado y ya no se cuenta nada. */
  | 'FINISHED';

export interface SprintParticipant {
  readonly userId: string;
  readonly displayName: string;
  readonly startWords: number;
  readonly currentWords: number;
}

export interface Sprint {
  readonly id: string;
  readonly code: string;
  readonly hostId: string;
  readonly durationMinutes: number;
  readonly startsAt: Date;
  readonly endsAt: Date;
}

export interface RankedParticipant extends SprintParticipant {
  /** Lo escrito dentro del sprint, nunca negativo. */
  readonly written: number;
  readonly position: number;
}

export interface SprintView {
  readonly phase: SprintPhase;
  /** Segundos que quedan de lo que toque: para empezar o para terminar. */
  readonly secondsLeft: number;
  /** Avance del sprint, de 0 a 100. */
  readonly percent: number;
  /** Lo que lleva el grupo. Es el número grande. */
  readonly totalWritten: number;
  readonly participants: readonly RankedParticipant[];
}

export function sprintPhase(sprint: Sprint, now: Date): SprintPhase {
  if (now < sprint.startsAt) return 'WAITING';
  return now < sprint.endsAt ? 'RUNNING' : 'FINISHED';
}

/**
 * Lo que escribió cada uno, ordenado.
 *
 * Nunca negativo: quien borra un párrafo dentro del sprint no baja de cero.
 * Un número negativo al lado de un nombre es un castigo por revisar, y revisar
 * también es escribir.
 */
export function rankParticipants(participants: readonly SprintParticipant[]): RankedParticipant[] {
  return [...participants]
    .map(participant => ({
      ...participant,
      written: Math.max(0, participant.currentWords - participant.startWords),
    }))
    .sort((left, right) =>
      right.written - left.written || left.displayName.localeCompare(right.displayName, 'es'))
    .map((participant, index) => ({ ...participant, position: index + 1 }));
}

/** El estado completo de la sala en un instante. */
export function sprintView(
  sprint: Sprint,
  participants: readonly SprintParticipant[],
  now: Date,
): SprintView {
  const phase = sprintPhase(sprint, now);
  const ranked = rankParticipants(participants);
  const total = sprint.endsAt.getTime() - sprint.startsAt.getTime();
  const elapsed = now.getTime() - sprint.startsAt.getTime();

  // Esperando se cuenta hacia el arranque; corriendo, hacia el final.
  const target = phase === 'WAITING' ? sprint.startsAt : sprint.endsAt;

  return {
    phase,
    secondsLeft: Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 1000)),
    percent: phase === 'WAITING'
      ? 0
      : total > 0 ? Math.min(100, Math.max(0, Math.floor((elapsed / total) * 100))) : 100,
    totalWritten: ranked.reduce((sum, participant) => sum + participant.written, 0),
    participants: ranked,
  };
}

/** `12:30`, que es como se lee una cuenta atrás. */
export function countdownLabel(secondsLeft: number): string {
  const safe = Math.max(0, Math.floor(secondsLeft));
  const minutes = Math.floor(safe / 60);
  return `${minutes}:${String(safe % 60).padStart(2, '0')}`;
}

/** Mayúsculas y sin espacios: el código se teclea a mano y con prisa. */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/gu, '').slice(0, CODE_LENGTH);
}

export function isValidCode(raw: string): boolean {
  const code = normalizeCode(raw);
  return code.length === CODE_LENGTH && [...code].every(char => CODE_ALPHABET.includes(char));
}

/**
 * Un código nuevo.
 *
 * `random` se inyecta para poder probarlo. El servidor genera el suyo y es el
 * que manda; este existe para que la interfaz pueda enseñar uno mientras
 * llega la respuesta.
 */
export function generateCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    const index = Math.min(CODE_ALPHABET.length - 1, Math.floor(random() * CODE_ALPHABET.length));
    code += CODE_ALPHABET[index];
  }
  return code;
}

export function isSprintDuration(value: number): value is SprintDuration {
  return (SPRINT_DURATIONS as readonly number[]).includes(value);
}
