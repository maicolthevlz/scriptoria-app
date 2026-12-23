import {uiText} from '../../shared/i18n/ui-locale';
import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';

import { OfflineStoreService } from './offline-store.service';
import { OfflineSyncService } from './offline-sync.service';
import { reconnectDelay, retryDelay, shouldKeepTrying } from './sync-backoff';
import { SessionService } from '../../core/services';

/**
 * El que sube lo pendiente sin que nadie se lo pida.
 *
 * En el modelo local-first el escritor nunca espera a la red: guarda en su
 * aparato y sigue. Alguien tiene que llevar eso al servidor después, y ese
 * alguien es esto.
 *
 * Se despierta por tres motivos y ninguno es un botón:
 *
 * - **Al guardar algo** (`kick`), porque con red lo normal es que suba en el
 *   acto y el escritor vea «sincronizado» a los dos segundos.
 * - **Al volver la conexión**, que es el caso del avión que aterriza.
 * - **Por su cuenta**, con espera creciente, mientras quede algo por subir.
 *
 * No se rinde nunca. Puede espaciar los intentos hasta cinco minutos, pero no
 * descarta trabajo: un capítulo que no sube no es un capítulo que se pierde.
 */
@Injectable({ providedIn: 'root' })
export class SyncEngineService {
  private readonly store = inject(OfflineStoreService);
  private readonly sync = inject(OfflineSyncService);

  /** Cuántas piezas quedan por subir. Cero es «todo arriba». */
  readonly pending = signal(0);
  /** Las que necesitan una decisión del escritor. */
  readonly conflicts = signal(0);
  readonly online = this.sync.online;
  readonly syncing = this.sync.syncing;
  readonly requiresAuthentication = this.sync.requiresAuthentication;
  readonly storageError = signal('');
  readonly ready = signal(false);

  readonly state = computed<'IDLE' | 'PENDING' | 'SYNCING' | 'CONFLICT' | 'OFFLINE' | 'STORAGE_ERROR'>(() => {
    if (this.storageError()) return 'STORAGE_ERROR';
    if (this.conflicts() > 0) return 'CONFLICT';
    // Sin red no se está «subiendo» nada, aunque quedara un intento en vuelo:
    // decirlo sería prometer un envío que no está ocurriendo.
    if (!this.online()) return this.pending() > 0 ? 'OFFLINE' : 'IDLE';
    if (this.syncing()) return 'SYNCING';
    return this.pending() > 0 ? 'PENDING' : 'IDLE';
  });

  private timer: ReturnType<typeof setTimeout> | undefined;
  private attempt = 0;
  private started = false;
  private draining = false;
  private destroyed = false;
  private wakeRequested = false;
  private projects = new Set<string>();
  private readonly reconnect = () => {
    this.attempt = 0;
    this.schedule(reconnectDelay());
  };

  constructor() {
    effect(() => {
      this.store.workspaceWrites?.();
      if(this.started&&!this.destroyed)this.kick();
    });
    const unsubscribe = inject(SessionService).onUserChange(() => {
      if (this.started && !this.destroyed) void this.start().catch(() => this.schedule(retryDelay(this.attempt++)));
    });
    effect(() => {
      if (this.online() && this.started) this.reconnect();
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      unsubscribe();
      clearTimeout(this.timer);
      if (typeof removeEventListener !== 'undefined') removeEventListener('online', this.reconnect);
    });
  }

  /**
   * Empieza a vigilar una obra.
   *
   * Se llama al abrir un proyecto. Se recuerdan todas las abiertas en la
   * sesión: alguien puede escribir en dos obras seguidas sin recargar, y la
   * cola de la primera no puede quedarse esperando a que vuelva a abrirla.
   */
  async watch(projectId: string): Promise<void> {
    if (!projectId) return;
    this.projects.add(projectId);
    await this.start();
  }

  /** Starts on app launch, even when no project is opened in this session. */
  async start(): Promise<void> {
    if (this.destroyed) return;
    if (!this.started) {
      this.started = true;
      if (typeof addEventListener !== 'undefined') addEventListener('online', this.reconnect);
      void this.sync.initialize().then(() => this.sync.syncEverything()).then(() => this.kick()).catch(() => this.schedule(retryDelay(this.attempt++)));
    }
    await this.refreshCounters();
    this.kick();
  }

  /** «Hay algo nuevo que subir.» Sin esperar: quien guarda no espera a la red. */
  kick(): void {
    if (this.destroyed) return;
    this.ready.set(false);
    // A transport can remain in flight while a new local commit arrives.
    // Refresh its durable state independently; never make the save indicator
    // wait for the server-side drain to finish.
    void this.refreshCounters().catch(() => undefined);
    this.attempt = 0;
    if (this.draining) { this.wakeRequested = true; return; }
    this.schedule(0);
  }

  private schedule(delay: number): void {
    if (this.destroyed) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.drain(), delay);
  }

  private async drain(): Promise<void> {
    if (this.draining || this.destroyed) return;
    this.draining = true;
    this.wakeRequested = false;
    try {
    await this.refreshCounters();
    if (this.pending() === 0) {
      this.attempt = 0;
      return;
    }

    if (!shouldKeepTrying(this.online())) {
      // Sin red no se intenta: gastaría batería para fallar. El evento
      // `online` lo despertará.
      return;
    }

    let subieron = 0;
    for (const projectId of this.projects) {
      try {
      /*
       * Se vuelve a poner en la cola lo que quedó en «local».
       *
       * Un intento fallido devuelve el registro a LOCAL y lo saca de la cola,
       * y la sincronización solo recorre la cola. Sin esta línea, el primer
       * fallo —una red que se cayó a mitad— dejaba el capítulo fuera para
       * siempre: seguía contándose como pendiente en pantalla y no lo
       * intentaba nadie nunca más. Se vio probando el modo avión de verdad.
       */
      await this.store.enqueueAllLocal(projectId).catch(() => undefined);
      const result = await this.sync.syncProject(projectId);
      subieron += result.synced;
      } catch { /* Keep this project's durable work; continue with the others. */ }
    }

    await this.refreshCounters();

    if (this.pending() === 0) {
      this.attempt = 0;
      return;
    }

    // Queda algo. Si algo subió, se reintenta pronto —la red va—; si no subió
    // nada, se espacia.
    this.attempt = subieron > 0 ? 0 : this.attempt + 1;
    this.schedule(retryDelay(this.attempt));
    } catch {
      this.schedule(retryDelay(this.attempt++));
    } finally {
      this.draining = false;
      if (this.wakeRequested) this.schedule(0);
    }
  }

  private async refreshCounters(): Promise<void> {
    try {
      const [records, mediaUploads] = await Promise.all([
        this.store.listAll(),
        this.store.listAllMediaUploads(),
      ]);
      this.pending.set(records.filter(record =>
        record.syncState === 'LOCAL' || record.syncState === 'PENDING').length
        + mediaUploads.length);
      this.conflicts.set(records.filter(record => record.syncState === 'CONFLICT').length);
      this.projects = new Set([
        ...records.filter(record => record.syncState === 'LOCAL' || record.syncState === 'PENDING').map(record => record.projectId),
        ...mediaUploads.map(upload => upload.projectId),
      ]);
      this.storageError.set('');
      this.ready.set(true);
    } catch {
      // A failed disk read is not evidence of an empty/synchronized outbox.
      this.storageError.set(uiText("No se pudo leer el almacenamiento local. Tus copias se conservan; vuelve a intentarlo antes de cerrar."));
      throw new Error('Local storage unavailable');
    }
  }
}
