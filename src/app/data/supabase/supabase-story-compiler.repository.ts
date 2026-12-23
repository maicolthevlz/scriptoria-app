import {mapFinding,mapException,type FindingRow,type ExceptionRow} from './story-compiler.rows';
import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import {
  StoryException,
  StoryExceptionBoundary,
  StoryExceptionCondition,
  StoryFinding,
  StorySourceLocation,
  StoryEvidence,
  StoryCompilerManifest,
  StoryCompilerMetrics,
  StoryCompilerRunRecord,
  StoryCompilerSummary,
} from '../../domains/story-compiler/story-compiler.models';
import {
  CreateStoryExceptionInput,
  StoryCompilerPersistenceResult,
  StoryCompilerRepository,
} from '../repositories/story-compiler.repository';

interface RunRow extends Partial<StoryCompilerManifest> {
  id: string;
  project_id: string;
  request_revision: number | null;
  summary_json: unknown;
  metrics_json: unknown;
  created_at: string;
}

const FINDING_PAGE_SIZE = 1_000;

// History comparison uses fingerprints/rule versions, never the reusable
// planner index. Project JSON fields in PostgREST so that index is not sent
// five times on every build. getLatestManifest still fetches the complete one.
const HISTORY_MANIFEST_FIELDS = [
  'storyCompilerVersion', 'projectId', 'builtAt', 'snapshotFingerprint',
  'ruleVersions', 'requestedMode', 'executionMode', 'executedRuleIds',
  'coveredRuleIds', 'partiallyCoveredRuleIds', 'nodeFingerprints',
] as const satisfies readonly (keyof StoryCompilerManifest)[];
const HISTORY_COLUMNS = [
  'id', 'project_id', 'request_revision', 'summary_json', 'metrics_json', 'created_at',
  ...HISTORY_MANIFEST_FIELDS.map(field => `${field}:manifest_json->${field}`),
].join(',');

@Injectable()
export class SupabaseStoryCompilerRepository extends StoryCompilerRepository {
  override async beginBuild(projectId: string): Promise<number> {
    const { data, error } = await supabase.rpc('begin_story_compiler_build', {
      target_project_id: projectId,
    });
    if (error) throw error;
    const revision = Number(data);
    if (!Number.isSafeInteger(revision) || revision < 1)
      throw new Error('Story Compiler did not receive a valid build ticket.');
    return revision;
  }

  override async cancelBuild(projectId: string, requestRevision: number): Promise<void> {
    const { error } = await supabase.rpc('cancel_story_compiler_build', {
      target_project_id: projectId,
      build_request_revision: requestRevision,
    });
    if (error) throw error;
  }

  override async getLatestManifest(projectId: string): Promise<StoryCompilerManifest | null> {
    const { data: state, error: stateError } = await supabase
      .from('story_compiler_project_state')
      .select('current_run_id')
      .eq('project_id', projectId)
      .maybeSingle();
    if (stateError) throw stateError;
    const currentRunId = typeof state?.current_run_id === 'string'
      ? state.current_run_id
      : null;
    if (currentRunId) {
      const { data, error } = await supabase
        .from('story_compiler_runs')
        .select('manifest_json')
        .eq('project_id', projectId)
        .eq('id', currentRunId)
        .maybeSingle();
      if (error) throw error;
      const manifest = record(data?.manifest_json);
      return isManifest(manifest) ? manifest as unknown as StoryCompilerManifest : null;
    }
    // Compatibility before the first ticketed run: legacy history has no
    // project-state pointer and remains readable.
    const { data, error } = await supabase
      .from('story_compiler_runs')
      .select('manifest_json')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    const manifest = record(data?.manifest_json);
    return isManifest(manifest) ? manifest as unknown as StoryCompilerManifest : null;
  }

  override async listRecentBuilds(projectId: string, limit = 10): Promise<StoryCompilerRunRecord[]> {
    const { data, error } = await supabase
      .from('story_compiler_runs')
      .select(HISTORY_COLUMNS)
      .eq('project_id', projectId)
      .order('request_revision', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(Math.max(1, Math.min(25, Math.floor(limit))));
    if (error) throw error;
    return ((data ?? []) as unknown as RunRow[]).map(mapRun).filter(present);
  }

  override async listCurrentFindings(projectId: string): Promise<StoryFinding[]> {
    const findings: StoryFinding[] = [];
    for (let from = 0; ; from += FINDING_PAGE_SIZE) {
      const { data, error } = await supabase
        .from('story_compiler_findings')
        .select('*')
        .eq('project_id', projectId)
        .neq('status', 'RESOLVED')
        .order('last_detected_at', { ascending: false })
        .order('fingerprint', { ascending: true })
        .range(from, from + FINDING_PAGE_SIZE - 1);
      if (error) throw error;
      const page = (data ?? []) as FindingRow[];
      findings.push(...page.map(mapFinding));
      if (page.length < FINDING_PAGE_SIZE) return findings;
    }
  }

  override async listExceptions(projectId: string): Promise<StoryException[]> {
    const { data, error } = await supabase
      .from('story_compiler_exceptions')
      .select('*')
      .eq('project_id', projectId)
      .eq('enabled', true)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return ((data ?? []) as ExceptionRow[]).map(mapException);
  }

  override async persistBuild(
    build: Parameters<StoryCompilerRepository['persistBuild']>[0],
    requestRevision: number,
  ): Promise<StoryCompilerPersistenceResult> {
    const { data, error } = await supabase.rpc('persist_story_compiler_build_v2', {
      target_project_id: build.manifest.projectId,
      build_request_revision: requestRevision,
      build_manifest: build.manifest,
      build_summary: build.summary,
      build_metrics: build.metrics,
      build_findings: [...build.findings, ...build.resolvedFindings],
    });
    if (error) throw error;
    const result = record(data);
    const runId = typeof result['runId'] === 'string' ? result['runId'] : null;
    const authoritativeRevision = Number(result['authoritativeRevision']);
    if (typeof result['stale'] !== 'boolean'
      || typeof result['duplicate'] !== 'boolean'
      || !Number.isSafeInteger(authoritativeRevision)
      || (!result['stale'] && !runId)) {
      throw new Error('Story Compiler build persistence returned an invalid acknowledgement.');
    }
    return {
      runId,
      stale: result['stale'],
      duplicate: result['duplicate'],
      authoritativeRevision,
    };
  }

  override async createException(input: CreateStoryExceptionInput): Promise<StoryException> {
    const value = input.exception;
    const { data, error } = await supabase.from('story_compiler_exceptions').insert({
      project_id: value.projectId,
      scope: value.scope,
      intent: value.intent,
      rule_id: value.ruleId,
      fingerprint: value.fingerprint,
      entity_id: value.entityId,
      condition_json: value.condition,
      valid_from_json: value.validFrom,
      valid_until_json: value.validUntil,
      active_from: value.activeFrom,
      active_until: value.activeUntil,
      reason: value.reason,
      enabled: value.enabled,
    }).select('*').single();
    if (error) throw error;
    return mapException(data as ExceptionRow);
  }

  override async disableException(projectId: string, exceptionId: string): Promise<void> {
    const { data, error } = await supabase
      .from('story_compiler_exceptions')
      .update({ enabled: false })
      .eq('project_id', projectId)
      .eq('id', exceptionId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Story Compiler exception was not found.');
  }
}

function mapRun(row: RunRow): StoryCompilerRunRecord | null {
  const manifest = Object.fromEntries(HISTORY_MANIFEST_FIELDS.map(field => [field, row[field]]));
  const summary = record(row.summary_json);
  const metrics = record(row.metrics_json);
  if (!isManifest(manifest) || !isSummary(summary) || !Object.keys(metrics).length) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    requestRevision: row.request_revision,
    createdAt: row.created_at,
    manifest: manifest as unknown as StoryCompilerManifest,
    summary: {
      ...(summary as unknown as StoryCompilerSummary),
      coverage: isCoverage(summary['coverage']) ? summary['coverage'] : 'PARTIAL',
    },
    metrics: metrics as unknown as StoryCompilerMetrics,
  };
}

function array(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function stringArray(value: unknown): string[] { return array(value).filter(item => typeof item === 'string') as string[]; }
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function nullableObject<T>(value: unknown): T | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as T : null;
}
function isLocation(value: unknown): value is StorySourceLocation {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
function isEvidence(value: unknown): value is StoryEvidence {
  const item = record(value);
  return typeof item['id'] === 'string' && typeof item['kind'] === 'string' && isLocation(item['location']);
}

function isManifest(value: Record<string, unknown>): boolean {
  return typeof value['storyCompilerVersion'] === 'string'
    && typeof value['projectId'] === 'string'
    && typeof value['snapshotFingerprint'] === 'string'
    && Array.isArray(value['nodeFingerprints']);
}

function isSummary(value: Record<string, unknown>): boolean {
  return ['PASS', 'WARNING', 'FAIL'].includes(String(value['state']))
    && typeof value['errors'] === 'number'
    && typeof value['warnings'] === 'number'
    && typeof value['risks'] === 'number'
    && typeof value['information'] === 'number';
}

function isCoverage(value: unknown): value is StoryCompilerSummary['coverage'] {
  return ['ANALYZED', 'PARTIAL', 'NOT_ANALYZED'].includes(String(value));
}

function present<T>(value: T | null): value is T { return value !== null; }
