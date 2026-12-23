import { Injectable, signal } from '@angular/core';

export interface ReadCacheOptions {
  /** Group used by the lightweight local diagnostics. */
  readonly scope: string;
  /** Freshness window. Expired data is never returned as a cache hit. */
  readonly ttlMs: number;
  /** Bypass an existing value but still share the new request with consumers. */
  readonly force?: boolean;
  /** Opt-in diagnostics: serializing a large snapshot must not tax every read. */
  readonly measurePayload?: boolean;
}

export interface ReadCacheMetric {
  readonly requests: number;
  readonly cacheHits: number;
  readonly deduplicated: number;
  readonly invalidations: number;
  readonly lastDurationMs: number | null;
  readonly lastPayloadBytes: number | null;
}

interface CacheEntry<T> {
  readonly value: T;
  readonly expiresAt: number;
}

const EMPTY_METRIC: ReadCacheMetric = {
  requests: 0,
  cacheHits: 0,
  deduplicated: 0,
  invalidations: 0,
  lastDurationMs: null,
  lastPayloadBytes: null,
};

export const MAX_READ_CACHE_ENTRIES = 64;

/**
 * Small in-memory read cache for view models and reference data.
 *
 * It deliberately has no persistence: drafts/offline queues and mutable editor
 * state continue to belong to the offline domain. Values are shared only while
 * fresh, concurrent callers share one network request, and mutations remove
 * their affected keys through ProjectReadInvalidationService.
 */
@Injectable({ providedIn: 'root' })
export class ClientReadCacheService {
  readonly metrics = signal<Readonly<Record<string, ReadCacheMetric>>>({});

  private readonly values = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly forcedInFlight = new Map<string, boolean>();

  async getOrLoad<T>(key: string, loader: () => Promise<T>, options: ReadCacheOptions): Promise<T> {
    const now = Date.now();
    this.pruneExpired(now);
    const existing = this.values.get(key) as CacheEntry<T> | undefined;
    if (!options.force && existing && existing.expiresAt > now) {
      this.values.delete(key);
      this.values.set(key, existing);
      this.record(options.scope, metric => ({ ...metric, cacheHits: metric.cacheHits + 1 }));
      return existing.value;
    }

    const current = this.inFlight.get(key) as Promise<T> | undefined;
    if (current) {
      if (!options.force || this.forcedInFlight.get(key)) {
        this.record(options.scope, metric => ({ ...metric, deduplicated: metric.deduplicated + 1 }));
        return current;
      }
      // A forced refresh must not join an older ordinary read, or the caller
      // could receive a value whose source changed while that read was pending.
    }
    if (options.force) this.values.delete(key);

    const startedAt = performance.now();
    this.record(options.scope, metric => ({ ...metric, requests: metric.requests + 1 }));
    let task!: Promise<T>;
    task = loader()
      .then(value => {
        // Identity survives invalidation, forced refresh and logout without
        // retaining a generation/tombstone for every key ever visited.
        if (this.inFlight.get(key) === task && options.ttlMs > 0) {
          this.pruneExpired(Date.now());
          this.values.delete(key);
          this.values.set(key, {
            value,
            expiresAt: Date.now() + Math.max(0, options.ttlMs),
          });
          while (this.values.size > MAX_READ_CACHE_ENTRIES) {
            this.values.delete(this.values.keys().next().value!);
          }
        }
        this.record(options.scope, metric => ({
          ...metric,
          lastDurationMs: Math.round(performance.now() - startedAt),
          lastPayloadBytes: options.measurePayload ? estimatePayloadBytes(value) : null,
        }));
        return value;
      })
      .finally(() => {
        if (this.inFlight.get(key) === task) {
          this.inFlight.delete(key);
          this.forcedInFlight.delete(key);
        }
      });
    this.inFlight.set(key, task);
    this.forcedInFlight.set(key, Boolean(options.force));
    return task;
  }

  invalidate(key: string): void {
    if (!this.values.delete(key) && !this.inFlight.has(key)) return;
    this.inFlight.delete(key);
    this.forcedInFlight.delete(key);
    this.record(scopeForKey(key), metric => ({ ...metric, invalidations: metric.invalidations + 1 }));
  }

  invalidatePrefix(prefix: string): void {
    let invalidated = 0;
    const keys = new Set([...this.values.keys(), ...this.inFlight.keys()]);
    for (const key of keys) {
      if (key.startsWith(prefix)) {
        this.values.delete(key);
        this.inFlight.delete(key);
        this.forcedInFlight.delete(key);
        invalidated += 1;
      }
    }
    if (invalidated) {
      const scope = scopeForKey(prefix);
      this.record(scope, metric => ({ ...metric, invalidations: metric.invalidations + invalidated }));
    }
  }

  clear(): void {
    this.values.clear();
    this.inFlight.clear();
    this.forcedInFlight.clear();
  }

  private pruneExpired(now: number): void {
    for (const [key, entry] of this.values) {
      if (entry.expiresAt <= now) this.values.delete(key);
    }
  }

  private record(scope: string, change: (metric: ReadCacheMetric) => ReadCacheMetric): void {
    this.metrics.update(current => ({
      ...current,
      [scope]: change(current[scope] ?? EMPTY_METRIC),
    }));
  }
}

function scopeForKey(key: string): string {
  return key.split(':', 1)[0] || 'other';
}

function estimatePayloadBytes(value: unknown): number | null {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return null;
  }
}
