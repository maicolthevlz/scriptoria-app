import { DestroyRef, Injectable, Injector, effect, inject, untracked } from '@angular/core';

import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { ObservabilityDomains } from './observability.domains';
import { OBSERVABILITY_LIMITS } from './observability.models';

/**
 * El vigilante de la salud de la sincronización.
 *
 * Se observa desde fuera y **sin tocar** `SyncEngineService`. Esa decisión es
 * la que hace que esta pieza exista: el motor de sincronización es el código
 * más delicado de Scriptoria y en este momento otro agente tiene cambios sin
 * confirmar sobre su familia de ficheros. Meter llamadas de telemetría en su
 * bucle de drenaje habría sido editar trabajo ajeno en vuelo a cambio de una
 * precisión que no hace falta: sus señales ya cuentan todo lo que un panel
 * necesita saber.
 *
 * Lo que detecta es distinto de lo que detecta un `try/catch`. Un `catch` ve
 * errores; esto ve **estados que duran demasiado**, que es la forma real en la
 * que un escritor pierde trabajo: no por una excepción espectacular, sino por
 * una cola que lleva seis horas con tres capítulos dentro y nadie se ha dado
 * cuenta.
 */
@Injectable({ providedIn: 'root' })
export class SyncHealthObserver {
  private readonly sync = inject(SyncEngineService);
  private readonly observability = inject(ObservabilityDomains);
  /** Capturado en construcción: `start()` puede llamarse fuera de contexto. */
  private readonly injector = inject(Injector);

  /**
   * Momento en que la cola dejó de estar vacía. `null` es «vacía».
   *
   * `null` y no cero: cero es un instante válido, y una prueba que empujaba
   * estados desde el instante cero lo demostró tratando una cola llena como
   * vacía. En producción `Date.now()` nunca vale cero, así que no era un fallo
   * observable —pero un centinela que choca con un valor legítimo es un fallo
   * esperando a que alguien inyecte un reloj.
   */
  private backlogSince: number | null = null;
  /** Profundidad en el último avance real. Detecta «baja, luego se atasca». */
  private lastProgressDepth = 0;
  private lastProgressAt: number | null = null;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  private storageErrorReported = false;
  private lastConflictCount = 0;
  private stalledReportedAt: number | null = null;
  private started = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /**
   * Empieza a vigilar.
   *
   * Idempotente. El `effect` reacciona a los cambios de estado y el temporizador
   * se encarga de lo que no genera ningún cambio: una cola que no se mueve no
   * emite señales, y es precisamente el caso que hay que detectar.
   */
  start(): void {
    if (this.started) return;
    this.started = true;

    effect(() => {
      const pending = this.sync.pending();
      const conflicts = this.sync.conflicts();
      const storageError = this.sync.storageError();
      const online = this.sync.online();
      untracked(() => this.onStateChange({ pending, conflicts, storageError, online }));
    }, { injector: this.injector });

    this.watchdog = setInterval(() => this.checkBacklogAge(), 60_000);
  }

  stop(): void {
    if (this.watchdog !== undefined) clearInterval(this.watchdog);
    this.watchdog = undefined;
    this.started = false;
  }

  /**
   * Reacciona a un cambio de estado.
   *
   * Público para que las pruebas puedan empujar estados sin montar el motor de
   * sincronización entero ni un `TestBed`.
   */
  onStateChange(state: {
    readonly pending: number;
    readonly conflicts: number;
    readonly storageError: string;
    readonly online: boolean;
  }, now = Date.now()): void {
    this.trackStorageError(state.storageError);
    this.trackConflicts(state.conflicts);
    this.trackBacklog(state.pending, state.online, now);
  }

  /**
   * El almacenamiento local no se pudo leer.
   *
   * `SyncEngineService` pone este texto cuando `refreshCounters` falla, y su
   * propio comentario explica por qué importa: un disco que no responde **no
   * es prueba de que la cola esté vacía**. Mientras ese error está en pie, la
   * aplicación no sabe si hay trabajo sin subir, y no saberlo es el escenario
   * de pérdida de datos, no un aviso de uno.
   *
   * Se registra una sola vez por episodio: es un estado, y repetirlo cada
   * minuto llenaría la cola sin añadir información.
   */
  private trackStorageError(storageError: string): void {
    if (!storageError) {
      this.storageErrorReported = false;
      return;
    }
    if (this.storageErrorReported) return;
    this.storageErrorReported = true;
    this.observability.storageUnavailable(new Error('local_storage_unreadable'));
  }

  private trackConflicts(conflicts: number): void {
    if (conflicts > this.lastConflictCount) {
      this.observability.syncConflict('offline-record', conflicts - this.lastConflictCount);
    }
    this.lastConflictCount = conflicts;
  }

  private trackBacklog(pending: number, online: boolean, now: number): void {
    if (pending === 0) {
      if (this.backlogSince !== null) {
        this.observability.syncCycleCompleted({
          queueDepth: 0,
          latencyMs: Math.min(600_000, Math.max(0, now - this.backlogSince)),
        });
      }
      this.backlogSince = null;
      this.lastProgressDepth = 0;
      this.lastProgressAt = null;
      this.stalledReportedAt = null;
      return;
    }

    if (this.backlogSince === null) {
      this.backlogSince = now;
      this.lastProgressDepth = pending;
      this.lastProgressAt = now;
      return;
    }

    // Avance real: la cola bajó. Se reinicia el cronómetro del atasco, pero no
    // el de la antigüedad total: un capítulo que lleva dos horas esperando
    // sigue llevando dos horas aunque sus compañeros hayan subido.
    if (pending < this.lastProgressDepth) {
      this.lastProgressDepth = pending;
      this.lastProgressAt = now;
      this.stalledReportedAt = null;
    }

    // Sin red, una cola quieta es lo correcto, no un incidente. El modo avión
    // es un caso de uso de Scriptoria, no un fallo.
    if (!online) return;

    this.evaluateStall(pending, now);
  }

  /** Lo llama el temporizador: detecta lo que no produce ningún cambio. */
  private checkBacklogAge(now = Date.now()): void {
    if (this.backlogSince === null || !this.sync.online()) return;
    this.evaluateStall(this.sync.pending(), now);
  }

  /**
   * Decide si un retraso se ha convertido en un incidente.
   *
   * Dos umbrales y dos eventos distintos:
   *
   *   · A los 30 minutos **con red** y sin que la cola baje, es un atasco:
   *     `SYNC_QUEUE_STALLED`, crítico. Con conexión, media hora sin subir un
   *     solo registro no es lentitud, es algo roto.
   *   · Al doble, además es riesgo de pérdida: `DATA_LOSS_RISK`. El escritor
   *     tiene trabajo que solo existe en un dispositivo que podría perder, y
   *     llevamos una hora sin poder ponerlo a salvo.
   *
   * No se repite más de una vez por hora por episodio. Un atasco de un día
   * debe ser un incidente con veinticuatro apariciones, no veinticuatro
   * incidentes.
   */
  private evaluateStall(pending: number, now: number): void {
    const since = this.lastProgressAt ?? this.backlogSince;
    if (since === null) return;
    const stalledMinutes = Math.floor(Math.max(0, now - since) / 60_000);
    if (stalledMinutes < OBSERVABILITY_LIMITS.stalledQueueMinutes) return;
    if (this.stalledReportedAt !== null && now - this.stalledReportedAt < 3_600_000) return;
    this.stalledReportedAt = now;

    this.observability.syncStalled({ queueDepth: pending, stalledMinutes });

    if (stalledMinutes >= OBSERVABILITY_LIMITS.stalledQueueMinutes * 2) {
      this.observability.dataLossRisk('sync-queue-stalled', {
        recordCount: pending,
        unsyncedMinutes: Math.floor(Math.max(0, now - (this.backlogSince ?? now)) / 60_000),
        queueDepth: pending,
      });
    }
  }
}
