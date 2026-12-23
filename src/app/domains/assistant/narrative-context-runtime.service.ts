import { Injectable, inject } from '@angular/core';

import { PerformanceTelemetryService } from '../../core/performance-telemetry.service';
import { applyContextBudget, ContextBudget, DEFAULT_CONTEXT_BUDGET } from './narrative-context-budget';
import { buildNarrativeContext, NarrativeContext, NarrativeContextInput } from './narrative-context.models';

/** Single application boundary for assembling AI context. It is deliberately
 * provider-agnostic: Gemini, an offline adapter, or a future provider consume
 * the same bounded contract. */
@Injectable({ providedIn: 'root' })
export class NarrativeContextRuntimeService {
  private readonly telemetry = inject(PerformanceTelemetryService);

  build(input: NarrativeContextInput, budget: ContextBudget = DEFAULT_CONTEXT_BUDGET): NarrativeContext {
    const startedAt = performance.now();
    const context = applyContextBudget(buildNarrativeContext(input), budget);
    this.telemetry.record({
      metric: 'MUSA_CONTEXT_BUILD',
      context: 'EDITOR',
      durationMs: performance.now() - startedAt,
      numericValue: context.story.entities.length,
    });
    this.telemetry.record({
      metric: 'MUSA_CONTEXT_SIZE',
      context: 'EDITOR',
      numericValue: serializedBytes(context),
    });
    return context;
  }
}

function serializedBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return 0;
  }
}
