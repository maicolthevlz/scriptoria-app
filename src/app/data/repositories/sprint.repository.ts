import { Sprint, SprintParticipant } from '../../domains/writing-engine/sprint';

export interface SprintRoom {
  readonly sprint: Sprint;
  readonly participants: readonly SprintParticipant[];
}

/**
 * La sala de sprint.
 *
 * Todo pasa por RPC: el cliente no escribe ninguna de las dos tablas. Ni se
 * mete en una sala ajena ni declara palabras por otro.
 */
export abstract class SprintRepository {
  abstract create(durationMinutes: number, startWords: number): Promise<Sprint>;
  abstract join(code: string, startWords: number): Promise<Sprint>;
  /** El estado de la sala: la propia sala y quién está dentro. */
  abstract room(sprintId: string): Promise<SprintRoom | null>;
  /** Declara las palabras propias. El servidor ignora lo de fuera del sprint. */
  abstract report(sprintId: string, words: number): Promise<void>;
}
