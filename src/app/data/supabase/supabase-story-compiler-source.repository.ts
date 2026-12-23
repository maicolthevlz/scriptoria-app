import { Injectable } from '@angular/core';

import { PerformanceTelemetryService } from '../../core/performance-telemetry.service';
import { supabase } from '../../core/services';
import {
  legacyStoryCompilerSnapshot,
  normalizeStoryCompilerSnapshot,
  StoryCompilerSnapshot,
} from '../../domains/story-compiler/story-compiler.snapshot';
import { normalizeContinuitySnapshot } from '../../domains/continuity/continuity.snapshot';
import { adaptStoryNarrativeSources, StoryNarrativeSourcesPayload } from '../../domains/story-compiler/story-narrative-units';
import { StoryCompilerSourceRepository } from '../repositories/story-compiler-source.repository';

@Injectable()
export class SupabaseStoryCompilerSourceRepository extends StoryCompilerSourceRepository {
  constructor(
    private readonly telemetry: PerformanceTelemetryService = new PerformanceTelemetryService(),
  ) {
    super();
  }

  override async getSnapshot(projectId: string): Promise<StoryCompilerSnapshot> {
    const startedAt = monotonicNow();
    try {
      const [snapshot, legacySources, fullSources] = await Promise.all([
        supabase.rpc('story_compiler_snapshot', { target_project_id: projectId }),
        supabase.rpc('story_narrative_sources_snapshot', { target_project_id: projectId }),
        import('./omnis-source-pagination').then(({readAllOmnisSourcePages})=>readAllOmnisSourcePages(projectId,args=>supabase.rpc('omnis_narrative_source_page',args))).catch(()=>({unavailable:true as const})),
      ]);
      const full=fullSources&&!('unavailable' in fullSources)?fullSources:null;
      const sources=fullSources&&'unavailable' in fullSources?{data:null,error:{code:'OMNIS_SOURCE_UNAVAILABLE'}}:full?{data:full,error:null}:legacySources;
      let base: StoryCompilerSnapshot;
      if (!snapshot.error) {
        base = normalizeStoryCompilerSnapshot(snapshot.data);
      } else {
        if (!isMissingFunction(snapshot.error)) throw snapshot.error;
        // Rolling deployment: existing compiler remains usable while its source RPC is deployed.
        const legacy = await supabase.rpc('continuity_snapshot', { target_project_id: projectId });
        if (legacy.error) throw legacy.error;
        base = legacyStoryCompilerSnapshot(normalizeContinuitySnapshot(legacy.data));
      }

      // This additive projection is deliberately supplementary: a rollout or
      // permission issue lowers coverage but never blocks the established compiler.
      if (sources.error) {
        return {
          ...base,
          narrativeUnits: [],
          narrativeUnitCoverage: unavailableNarrativeUnitCoverage(),
          coverage: { ...base.coverage, narrativeUnits: false },
          sourceWarning: appendWarning(base.sourceWarning, isMissingFunction(sources.error)
            ? 'La migración de unidades narrativas cross-format aún no está aplicada; esta cobertura es parcial.'
            : 'No se pudieron cargar las unidades cross-format; el resto del snapshot sigue disponible.'),
        };
      }
      const payload = sources.data as StoryNarrativeSourcesPayload;
      if (payload?.projectId !== projectId) {
        return {
          ...base,
          narrativeUnits: [],
          narrativeUnitCoverage: unavailableNarrativeUnitCoverage(),
          coverage: { ...base.coverage, narrativeUnits: false },
          sourceWarning: appendWarning(base.sourceWarning, 'La proyección cross-format no coincidió con el proyecto solicitado.'),
        };
      }
      const adapted = adaptStoryNarrativeSources(
        payload,
        projectId,
        base.timelineEvents,
        new Set(base.continuity.entities.map(entity => entity.id)),
        Boolean(full),
      );
      const unitCoverage = base.coverage.timeline
        ? adapted.coverage
        : {
            ...adapted.coverage,
            complete: false,
            limitations: [...adapted.coverage.limitations, 'La fuente de cronología estructurada aún no está disponible para todas las referencias temporales.'],
          };
      return {
        ...base,
        narrativeUnits: adapted.units,
        narrativeUnitCoverage: unitCoverage,
        coverage: { ...base.coverage, narrativeUnits: unitCoverage.complete },
      };
    } finally {
      this.telemetry.record({
        metric: 'STORY_COMPILER_NETWORK_DB',
        context: 'CONTINUITY',
        durationMs: monotonicNow() - startedAt,
      });
    }
  }
}

function unavailableNarrativeUnitCoverage() {
  return {
    available: false,
    complete: false,
    totalDocuments: 0,
    projectedDocuments: 0,
    projectedUnits: 0,
    truncated: false,
    limitations: ['La proyección cross-format aún no está disponible.'],
  } as const;
}

function appendWarning(current: string | null, next: string): string {
  return [current, next].filter(Boolean).join(' ');
}

function monotonicNow(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

function isMissingFunction(error: { code?: string; message?: string }): boolean {
  return error.code === 'PGRST202'
    || error.code === '42883'
    || /could not find the function|does not exist|schema cache/iu.test(error.message ?? '');
}
