import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import {
  NarrativeReviewFinding,
  NarrativeReviewFindingDraft,
  NarrativeReviewResponse,
  NarrativeReviewSelection,
  NarrativeReviewStatus,
  NarrativeReviewSource,
  NarrativeReviewRunSummary,
  isNarrativeReviewResolved,
} from '../../domains/revision/narrative-review.models';
import {
  NarrativeReviewListQuery,
  NarrativeReviewRepository,
  SyncNarrativeReviewFindingsInput,
  UpdateNarrativeReviewFindingInput,
} from '../repositories/narrative-review.repository';
import { ProjectReadInvalidationService } from '../project-read-invalidation.service';

interface ReviewFindingRow {
  id: string;
  project_id: string;
  document_id: string;
  document_version: number;
  created_by: string | null;
  source: NarrativeReviewSource;
  finding_key: string;
  finding_type: NarrativeReviewFinding['findingType'];
  severity: NarrativeReviewFinding['severity'];
  title: string;
  explanation: string;
  fragment: string;
  suggestion: string;
  before_text: string;
  after_text: string;
  selection_json: Record<string, unknown> | null;
  analysis_json: Record<string, unknown> | null;
  status: NarrativeReviewStatus;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ReviewRunRow {
  project_id: string;
  document_id: string;
  document_version: number;
  source: NarrativeReviewSource;
  finding_count: number;
  created_at: string;
}

function mapSelection(value: Record<string, unknown> | null): NarrativeReviewSelection | null {
  if (
    !value ||
    typeof value['from'] !== 'number' ||
    typeof value['to'] !== 'number' ||
    typeof value['quotedText'] !== 'string'
  ) {
    return null;
  }
  return {
    from: value['from'],
    to: value['to'],
    quotedText: value['quotedText'],
  };
}

function mapFinding(row: ReviewFindingRow): NarrativeReviewFinding {
  return {
    id: row.id,
    projectId: row.project_id,
    documentId: row.document_id,
    documentVersion: row.document_version,
    createdBy: row.created_by,
    source: row.source,
    findingKey: row.finding_key,
    findingType: row.finding_type,
    severity: row.severity,
    title: row.title,
    explanation: row.explanation,
    fragment: row.fragment,
    suggestion: row.suggestion,
    beforeText: row.before_text,
    afterText: row.after_text,
    selection: mapSelection(row.selection_json),
    analysis: isRecord(row.analysis_json) ? row.analysis_json : {},
    status: row.status,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null,
  };
}

@Injectable({ providedIn: 'root' })
export class SupabaseNarrativeReviewRepository extends NarrativeReviewRepository {
  constructor(private readonly invalidation: ProjectReadInvalidationService) { super(); }

  override async listFindings(
    projectId: string,
    query: NarrativeReviewListQuery = {},
  ): Promise<NarrativeReviewFinding[]> {
    let request = supabase
      .from('document_review_findings')
      .select('*')
      .eq('project_id', projectId);

    if (query.documentId) {
      request = request.eq('document_id', query.documentId);
    }

    if (typeof query.documentVersion === 'number') {
      request = request.eq('document_version', query.documentVersion);
    }

    if (query.status && query.status !== 'ALL') {
      request = request.eq('status', query.status);
    }

    const limit = Math.min(100, Math.max(1, query.limit ?? 50));
    const { data, error } = await request
      .order('status', { ascending: true })
      .order('severity', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as ReviewFindingRow[]).map(mapFinding);
  }

  override async listRecentRuns(projectId: string, limit = 1_000): Promise<NarrativeReviewRunSummary[]> {
    const { data, error } = await supabase
      .from('narrative_review_runs')
      .select('project_id, document_id, document_version, source, finding_count, created_at')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(Math.min(1_000, Math.max(1, Math.floor(limit))));
    if (error) throw error;
    return ((data ?? []) as ReviewRunRow[]).flatMap(row => {
      const analyzedAt = new Date(row.created_at);
      if (!Number.isFinite(analyzedAt.getTime()) || !Number.isFinite(row.document_version)) return [];
      return [{
        projectId: row.project_id,
        documentId: row.document_id,
        documentVersion: row.document_version,
        source: row.source,
        findingCount: Math.max(0, row.finding_count),
        analyzedAt,
      }];
    });
  }

  override async syncFindings(
    input: SyncNarrativeReviewFindingsInput,
  ): Promise<NarrativeReviewFinding[]> {
    const synced = await supabase.rpc('sync_narrative_review_findings', {
      target_project_id: input.projectId,
      target_document_id: input.documentId,
      target_document_version: input.documentVersion,
      analysis_source: input.source,
      analysis_findings: input.findings,
      analysis_metadata: { client: 'scriptoria-web' },
    });
    if (!synced.error) {
      this.invalidation.projectChanged(input.projectId);
      return ((synced.data ?? []) as ReviewFindingRow[]).map(mapFinding);
    }
    if (!isMissingFunction(synced.error)) throw synced.error;

    // Compatibility for clients deployed just before the additive migration.
    // Full zero-result reconciliation starts as soon as the RPC is present.
    const { data: existing, error: existingError } = await supabase
      .from('document_review_findings')
      .select('*')
      .eq('project_id', input.projectId)
      .eq('document_id', input.documentId)
      .eq('document_version', input.documentVersion)
      .eq('source', input.source);
    if (existingError) throw existingError;

    const existingByKey = new Map(
      ((existing ?? []) as ReviewFindingRow[]).map(row => [row.finding_key, row] as const),
    );

    const payload = input.findings.map(finding => {
      const current = existingByKey.get(finding.findingKey);
      return {
        project_id: input.projectId,
        document_id: input.documentId,
        document_version: input.documentVersion,
        created_by: input.userId,
        source: input.source,
        finding_key: finding.findingKey,
        finding_type: finding.findingType,
        severity: finding.severity,
        title: finding.title,
        explanation: finding.explanation,
        fragment: finding.fragment,
        suggestion: finding.suggestion,
        before_text: finding.beforeText,
        after_text: finding.afterText,
        selection_json: finding.selection,
        analysis_json: finding.analysis,
        status: current?.status ?? 'OPEN',
        resolved_at: current?.resolved_at ?? null,
      };
    });

    if (payload.length === 0) {
      this.invalidation.projectChanged(input.projectId);
      return [];
    }

    const { data, error } = await supabase
      .from('document_review_findings')
      .upsert(payload, {
        onConflict: 'project_id,document_id,document_version,source,finding_key',
      })
      .select('*');
    if (error) throw error;
    this.invalidation.projectChanged(input.projectId);
    return ((data ?? []) as ReviewFindingRow[]).map(mapFinding);
  }

  override async persistAnalysis(
    input: SyncNarrativeReviewFindingsInput,
    analysis: NarrativeReviewResponse,
  ): Promise<NarrativeReviewFinding[]> {
    const source = analysis.source ?? input.source;
    return this.syncFindings({
      ...input,
      source,
      findings: analysis.findings,
    });
  }

  override async updateFinding(
    input: UpdateNarrativeReviewFindingInput,
  ): Promise<NarrativeReviewFinding> {
    const mutation: Record<string, unknown> = {};
    if (input.status !== undefined) {
      mutation['status'] = input.status;
      // Apartar para después no es resolver: LATER conserva `resolved_at` a
      // null igual que OPEN. Comprobarlo contra el predicado compartido evita
      // que un estado nuevo vuelva a fecharse por descuido.
      mutation['resolved_at'] = isNarrativeReviewResolved(input.status)
        ? new Date().toISOString()
        : null;
    }
    if (input.suggestion !== undefined) mutation['suggestion'] = input.suggestion;
    if (input.explanation !== undefined) mutation['explanation'] = input.explanation;
    if (input.fragment !== undefined) mutation['fragment'] = input.fragment;
    if (input.beforeText !== undefined) mutation['before_text'] = input.beforeText;
    if (input.afterText !== undefined) mutation['after_text'] = input.afterText;
    if (input.analysis !== undefined) mutation['analysis_json'] = input.analysis;

    const { data, error } = await supabase
      .from('document_review_findings')
      .update(mutation)
      .eq('project_id', input.projectId)
      .eq('id', input.findingId)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('No se pudo actualizar el hallazgo de revisión.');
    this.invalidation.projectChanged(input.projectId);
    return mapFinding(data as ReviewFindingRow);
  }

  override async deleteFinding(projectId: string, findingId: string): Promise<void> {
    const { error } = await supabase
      .from('document_review_findings')
      .delete()
      .eq('project_id', projectId)
      .eq('id', findingId);
    if (error) throw error;
    this.invalidation.projectChanged(projectId);
  }

  override async clearDocumentFindings(projectId: string, documentId: string): Promise<void> {
    const { error } = await supabase
      .from('document_review_findings')
      .delete()
      .eq('project_id', projectId)
      .eq('document_id', documentId);
    if (error) throw error;
    this.invalidation.projectChanged(projectId);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isMissingFunction(error: { code?: string; message?: string }): boolean {
  return error.code === 'PGRST202'
    || error.code === '42883'
    || /could not find the function|does not exist|schema cache/iu.test(error.message ?? '');
}
