import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';

import { supabase } from './services';
import { environment } from '../../environments/environment';

export type PerformanceMetricName =
  | 'APP_STARTUP_READY'
  | 'EDITOR_SNAPSHOT'
  | 'IMAGE_OPTIMIZATION'
  | 'AD_REQUEST'
  | 'NAVIGATION'
  | 'STORY_COMPILER_NETWORK_DB'
  | 'STORY_COMPILER_SNAPSHOT_LOAD'
  | 'STORY_COMPILER_ENGINE'
  | 'STORY_COMPILER_PERSISTENCE'
  | 'STORY_COMPILER_RENDER'
  | 'STORY_COMPILER_TOTAL'
  | 'MUSA_CONTEXT_BUILD'
  | 'MUSA_CONTEXT_SIZE'
  | 'MUSA_REQUEST';
export type PerformanceMetricContext =
  | 'HOME'
  | 'LIBRARY'
  | 'EDITOR'
  | 'MEDIA'
  | 'SETTINGS'
  | 'CONTINUITY'
  | 'OTHER';

export interface PerformanceMetricInput {
  readonly metric: PerformanceMetricName;
  readonly context: PerformanceMetricContext;
  readonly durationMs?: number;
  readonly numericValue?: number;
}

interface SafePerformanceMetric {
  readonly metric: PerformanceMetricName;
  readonly context: PerformanceMetricContext;
  readonly platform: 'WEB' | 'ANDROID' | 'IOS';
  readonly durationMs: number | null;
  readonly numericValue: number | null;
}

@Injectable({ providedIn: 'root' })
export class PerformanceTelemetryService {
  private readonly sampled = environment.production && Math.random() < 0.2;
  private readonly queue: SafePerformanceMetric[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  record(input: PerformanceMetricInput): void {
    if (!this.sampled) return;
    this.queue.push(sanitizePerformanceMetric(input, platform()));
    if (this.queue.length >= 5) void this.flush();
    else this.flushTimer ??= setTimeout(() => void this.flush(), 5000);
  }

  async flush(): Promise<void> {
    if (this.flushTimer !== null) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    const batch = this.queue.splice(0, 20);
    if (!batch.length) return;
    const { error } = await supabase.rpc('record_client_performance_metrics', { metrics: batch });
    if (error && this.queue.length < 20) this.queue.unshift(...batch);
  }
}

export function sanitizePerformanceMetric(
  input: PerformanceMetricInput,
  targetPlatform: SafePerformanceMetric['platform'],
): SafePerformanceMetric {
  return {
    metric: input.metric,
    context: input.context,
    platform: targetPlatform,
    durationMs: finiteInteger(input.durationMs, 600_000),
    numericValue: finiteInteger(input.numericValue, 1_099_511_627_776),
  };
}

function finiteInteger(value: number | undefined, maximum: number): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(maximum, Math.max(0, Math.round(value)))
    : null;
}

function platform(): SafePerformanceMetric['platform'] {
  const current = Capacitor.getPlatform().toUpperCase();
  return current === 'ANDROID' || current === 'IOS' ? current : 'WEB';
}
