import {
  OBSERVABILITY_LIMITS,
  SEVERITY_RANK,
  isEssential,
  type ObservabilityBreadcrumb,
  type ObservabilityEvent,
  type ObservabilityEventCode,
  type ObservabilityModule,
} from './observability.models';

/**
 * La memoria corta de la observabilidad.
 *
 * Dos estructuras con un mismo principio: **capacidad fija**. Un buffer que
 * crece sin límite en una aplicación que puede pasar horas sin conexión no es
 * un buffer, es una fuga de memoria con nombre técnico. Aquí, cuando algo no
 * cabe, se descarta lo menos valioso y se deja constancia de cuántos se
 * descartaron.
 */

/** Anillo de migas de pan. Lo viejo se cae por su propio peso. */
export class BreadcrumbTrail {
  private readonly trail: ObservabilityBreadcrumb[] = [];

  constructor(private readonly capacity = OBSERVABILITY_LIMITS.breadcrumbBuffer) {}

  add(crumb: ObservabilityBreadcrumb): void {
    this.trail.push(crumb);
    if (this.trail.length > this.capacity) this.trail.splice(0, this.trail.length - this.capacity);
  }

  /** Las últimas migas, de la más antigua a la más reciente. */
  recent(limit = OBSERVABILITY_LIMITS.breadcrumbsPerEvent): readonly ObservabilityBreadcrumb[] {
    return this.trail.slice(-limit);
  }

  clear(): void {
    this.trail.length = 0;
  }

  get size(): number {
    return this.trail.length;
  }
}

/**
 * Un incidente: un fallo y sus repeticiones.
 *
 * El contador es lo que convierte un panel inservible en uno legible. Un
 * dispositivo con la cola bloqueada puede producir el mismo evento cada diez
 * segundos durante una noche; sin agrupar, son tres mil filas que esconden los
 * otros cuatro incidentes de esa noche.
 */
export interface IncidentGroup {
  readonly fingerprint: string;
  readonly event: ObservabilityEvent;
  occurrences: number;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface QueueAdmission {
  readonly admitted: boolean;
  /** `true` cuando sumó a un incidente ya encolado en lugar de crear uno. */
  readonly merged: boolean;
  readonly reason: 'ACCEPTED' | 'MERGED' | 'CAPACITY' | 'DUPLICATE_WINDOW';
}

/**
 * La cola de salida.
 *
 * Deduplica por huella dentro de una ventana, ordena por severidad al expulsar
 * y nunca deja que un evento esencial sea la víctima del desbordamiento. Esa
 * última regla es la que importa: el momento en que la cola se llena es,
 * estadísticamente, el momento en que algo va muy mal, y es exactamente cuando
 * no se puede perder el aviso de pérdida de datos.
 */
export class EventQueue {
  private readonly groups = new Map<string, IncidentGroup>();
  private droppedCount = 0;

  constructor(
    private readonly capacity = OBSERVABILITY_LIMITS.queueCapacity,
    private readonly dedupeWindowMs = OBSERVABILITY_LIMITS.dedupeWindowMs,
  ) {}

  admit(event: ObservabilityEvent, now = Date.now()): QueueAdmission {
    const existing = this.groups.get(event.fingerprint);
    if (existing && now - existing.lastSeenAt <= this.dedupeWindowMs) {
      existing.occurrences += 1;
      existing.lastSeenAt = now;
      return { admitted: true, merged: true, reason: 'MERGED' };
    }
    if (existing) {
      // Fuera de la ventana: el incidente sigue abierto pero esta aparición
      // merece contarse como nueva ráfaga. Se reinicia la cuenta y la ventana.
      existing.occurrences += 1;
      existing.lastSeenAt = now;
      return { admitted: true, merged: true, reason: 'DUPLICATE_WINDOW' };
    }
    if (this.groups.size >= this.capacity && !this.evictOne(event)) {
      this.droppedCount += 1;
      return { admitted: false, merged: false, reason: 'CAPACITY' };
    }
    this.groups.set(event.fingerprint, {
      fingerprint: event.fingerprint,
      event,
      occurrences: 1,
      firstSeenAt: now,
      lastSeenAt: now,
    });
    return { admitted: true, merged: false, reason: 'ACCEPTED' };
  }

  /**
   * Extrae un lote, lo más grave primero.
   *
   * Los extraídos salen de la cola: si el envío falla, quien lo intentó decide
   * si los devuelve. Así el transporte puede aplicar su propia política de
   * reintento sin que la cola tenga que conocerla.
   */
  take(size = OBSERVABILITY_LIMITS.batchSize): IncidentGroup[] {
    const ordered = [...this.groups.values()].sort(compareUrgency);
    const batch = ordered.slice(0, size);
    for (const group of batch) this.groups.delete(group.fingerprint);
    return batch;
  }

  /** Devuelve a la cola lo que no se pudo enviar, sin perder las cuentas. */
  restore(groups: readonly IncidentGroup[]): void {
    for (const group of groups) {
      const existing = this.groups.get(group.fingerprint);
      if (existing) {
        existing.occurrences += group.occurrences;
        existing.lastSeenAt = Math.max(existing.lastSeenAt, group.lastSeenAt);
        continue;
      }
      if (this.groups.size >= this.capacity && !this.evictOne(group.event)) {
        this.droppedCount += group.occurrences;
        continue;
      }
      this.groups.set(group.fingerprint, { ...group });
    }
  }

  get size(): number {
    return this.groups.size;
  }

  get dropped(): number {
    return this.droppedCount;
  }

  /** Lo pendiente, sin sacarlo. Para el panel de diagnóstico local. */
  snapshot(): readonly IncidentGroup[] {
    return [...this.groups.values()].sort(compareUrgency);
  }

  clear(): void {
    this.groups.clear();
    this.droppedCount = 0;
  }

  /**
   * Hace sitio sacrificando al candidato menos urgente.
   *
   * Devuelve `false` si el entrante no merece desplazar a nadie, caso en el que
   * se descarta él. Un evento esencial nunca es sacrificado: antes se rechaza
   * un `AD_LOAD_FAILED` que se pierde un `LOCAL_WRITE_FAILED`.
   */
  private evictOne(incoming: ObservabilityEvent): boolean {
    let victim: IncidentGroup | null = null;
    for (const group of this.groups.values()) {
      if (isEssential(group.event.code)) continue;
      if (!victim || compareUrgency(group, victim) > 0) victim = group;
    }
    if (!victim) return false;
    // Solo se expulsa si el entrante es al menos tan urgente como la víctima.
    const incomingRank = SEVERITY_RANK[incoming.severity];
    const victimRank = SEVERITY_RANK[victim.event.severity];
    if (!isEssential(incoming.code) && incomingRank < victimRank) return false;
    this.groups.delete(victim.fingerprint);
    this.droppedCount += victim.occurrences;
    return true;
  }
}

/**
 * Orden de urgencia: lo primero es lo que hay que enviar antes.
 *
 * Severidad, luego lo esencial, luego lo más reciente. Devuelve negativo
 * cuando `a` es más urgente que `b`, de modo que `sort` lo coloca primero y
 * `compareUrgency(x, y) > 0` identifica a `x` como mejor candidato a ser
 * descartado.
 */
export function compareUrgency(a: IncidentGroup, b: IncidentGroup): number {
  const bySeverity = SEVERITY_RANK[b.event.severity] - SEVERITY_RANK[a.event.severity];
  if (bySeverity !== 0) return bySeverity;
  const byEssential = Number(isEssential(b.event.code)) - Number(isEssential(a.event.code));
  if (byEssential !== 0) return byEssential;
  return b.lastSeenAt - a.lastSeenAt;
}

/** Miga de pan lista para el anillo. */
export function breadcrumb(
  code: ObservabilityBreadcrumb['code'],
  module: ObservabilityModule,
  detail: string | null = null,
  at = new Date(),
): ObservabilityBreadcrumb {
  return { code, module, at: at.toISOString(), detail };
}

/**
 * Aplana un incidente en lo que viaja por la red.
 *
 * El contador entra como medida `occurrences` porque el esquema no tiene un
 * campo propio: así el mismo evento sirve para una aparición y para mil, y la
 * consulta de agregación suma en lugar de contar filas.
 */
export function toWireEvent(group: IncidentGroup): ObservabilityEvent {
  if (group.occurrences <= 1) return group.event;
  return {
    ...group.event,
    measures: { ...group.event.measures, occurrences: group.occurrences },
  };
}

export function isEssentialCode(code: ObservabilityEventCode): boolean {
  return isEssential(code);
}
