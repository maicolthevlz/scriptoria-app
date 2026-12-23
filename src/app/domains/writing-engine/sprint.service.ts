import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { SprintRepository } from '../../data/repositories/sprint.repository';
import {
  Sprint,
  SprintParticipant,
  SprintView,
  normalizeCode,
  sprintView,
} from './sprint';

/** Cada cuánto se mira la sala. Diez segundos: es una sala, no un chat. */
const POLL_MS = 10_000;

/**
 * La sala de sprint, viva.
 *
 * **Sondeo y no tiempo real**, y es una decisión, no una carencia: una sala de
 * cinco personas durante veinticinco minutos son quince consultas por persona.
 * Abrir un canal en vivo para eso añade reconexiones, estados intermedios y
 * una dependencia más, a cambio de que un número suba nueve segundos antes.
 *
 * El reloj corre en el cliente entre sondeos —la cuenta atrás sería un
 * espectáculo triste a saltos de diez segundos— pero el estado de verdad
 * siempre viene del servidor.
 */
@Injectable({ providedIn: 'root' })
export class SprintService {
  private readonly repository = inject(SprintRepository);

  private readonly sprint = signal<Sprint | null>(null);
  private readonly participants = signal<readonly SprintParticipant[]>([]);
  /** Late cada segundo para que la cuenta atrás no vaya a saltos. */
  private readonly tick = signal(Date.now());

  readonly busy = signal(false);
  readonly error = signal('');

  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private clockTimer: ReturnType<typeof setInterval> | undefined;

  readonly room = computed<SprintView | null>(() => {
    const sprint = this.sprint();
    if (!sprint) return null;
    return sprintView(sprint, this.participants(), new Date(this.tick()));
  });

  readonly code = computed(() => this.sprint()?.code ?? '');
  readonly active = computed(() => this.sprint() !== null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopTimers());
  }

  async create(durationMinutes: number, startWords: number): Promise<boolean> {
    return this.enter(() => this.repository.create(durationMinutes, startWords));
  }

  async join(code: string, startWords: number): Promise<boolean> {
    const clean = normalizeCode(code);
    if (clean.length !== 4) {
      this.error.set('El código son cuatro caracteres.');
      return false;
    }
    return this.enter(() => this.repository.join(clean, startWords));
  }

  /**
   * Declara las palabras propias.
   *
   * Se llama desde el editor con su cuenta. Fuera del sprint el servidor lo
   * ignora, así que no hace falta comprobar la fase aquí.
   */
  async report(words: number): Promise<void> {
    const sprint = this.sprint();
    if (!sprint) return;
    try {
      await this.repository.report(sprint.id, words);
    } catch {
      // Un parte perdido se recupera en el siguiente: no merece un error en
      // pantalla mientras alguien escribe.
    }
  }

  /** Salir de la sala en esta pantalla. No borra nada: el sprint sigue. */
  leave(): void {
    this.stopTimers();
    this.sprint.set(null);
    this.participants.set([]);
    this.error.set('');
  }

  private async enter(action: () => Promise<Sprint>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.error.set('');
    try {
      const sprint = await action();
      this.sprint.set(sprint);
      await this.refresh();
      this.startTimers();
      return true;
    } catch (error) {
      this.error.set(refusalMessage(error));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private async refresh(): Promise<void> {
    const sprint = this.sprint();
    if (!sprint) return;
    try {
      const room = await this.repository.room(sprint.id);
      if (!room) return;
      this.sprint.set(room.sprint);
      this.participants.set(room.participants);
    } catch {
      // La sala sigue en pantalla con lo último que se supo. Vaciarla por un
      // fallo de red sería peor que enseñar un número de hace diez segundos.
    }
  }

  private startTimers(): void {
    this.stopTimers();
    this.pollTimer = setInterval(() => {
      void this.refresh();
      // Terminado el sprint se deja de preguntar: el marcador ya no cambia.
      if (this.room()?.phase === 'FINISHED') this.stopPolling();
    }, POLL_MS);
    this.clockTimer = setInterval(() => this.tick.set(Date.now()), 1000);
  }

  private stopPolling(): void {
    clearInterval(this.pollTimer);
    this.pollTimer = undefined;
  }

  private stopTimers(): void {
    this.stopPolling();
    clearInterval(this.clockTimer);
    this.clockTimer = undefined;
  }
}

function refusalMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('sprint_not_found')) return 'No hay ninguna sala con ese código.';
  if (raw.includes('sprint_over')) return 'Ese sprint ya terminó.';
  if (raw.includes('bad_duration')) return 'Esa duración no está disponible.';
  return 'No fue posible entrar en la sala. Inténtalo de nuevo.';
}
