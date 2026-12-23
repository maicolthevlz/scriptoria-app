import { Injectable, inject, signal } from '@angular/core';

import { environment } from '../../../environments/environment';
import { SessionService, humanError } from '../../core/services';
import {
  NarrativeReviewFinding,
  NarrativeReviewFindingDraft,
  NarrativeReviewRequest,
  NarrativeReviewResponse,
  NarrativeReviewRunSummary,
  NarrativeReviewSource,
  NarrativeReviewStatus,
} from './narrative-review.models';
import { analyzeNarrativeLocally } from './narrative-review.analyzer';
import { WritingLanguageResolverService } from '../writing-engine/writing-language-resolver.service';
import type { FindingCoverageReport } from '../findings/unified-findings.models';
import {
  NarrativeReviewListQuery,
  NarrativeReviewRepository,
  SyncNarrativeReviewFindingsInput,
  UpdateNarrativeReviewFindingInput,
} from '../../data/repositories/narrative-review.repository';

@Injectable({ providedIn: 'root' })
export class NarrativeReviewService {
  private readonly sessions = inject(SessionService);
  private readonly repository = inject(NarrativeReviewRepository);
  private readonly languageResolver = inject(WritingLanguageResolverService);

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly lastSource = signal<NarrativeReviewSource>('LOCAL');
  readonly lastCoverage = signal<FindingCoverageReport | null>(null);

  async analyzeAndStore(input: NarrativeReviewRequest): Promise<NarrativeReviewFinding[]> {
    const userId = this.sessions.user()?.id;
    if (!userId) {
      this.lastCoverage.set(reviewCoverage(input, 'NOT_ANALYZED', null, 'No hay una sesión autenticada.'));
      return [];
    }

    this.loading.set(true);
    this.error.set(null);
    try {
      const analysis = await this.analyze(input);
      this.lastSource.set(analysis.source);
      if (!isAuthoritativeReviewResponse(analysis)) {
        this.lastCoverage.set(reviewCoverage(input, 'NOT_ANALYZED', analysis.analyzedAt, analysis.unavailableReason));
        return [];
      }
      const state = analysis.findings.length ? 'ANALYZED_WITH_FINDINGS' : 'ANALYZED_EMPTY';
      this.lastCoverage.set(reviewCoverage(input, state, analysis.analyzedAt, analysis.fallbackReason));
      return await this.repository.persistAnalysis(
        {
          userId,
          projectId: input.projectId,
          documentId: input.documentId,
          documentVersion: input.documentVersion,
          source: analysis.source,
          findings: analysis.findings,
        },
        analysis,
      );
    } catch (error) {
      this.error.set(humanError(error));
      this.lastCoverage.set(reviewCoverage(input, 'FAILED', null, this.error() ?? 'La revisión falló.'));
      return [];
    } finally {
      this.loading.set(false);
    }
  }

  async analyze(input: NarrativeReviewRequest): Promise<NarrativeReviewResponse> {
    const endpoint = environment.reviewEngineUrl?.trim();
    const language = this.languageResolver.resolve(input.writingLocale);
    const local = (): NarrativeReviewResponse => {
      if (!language.localAnalyzerAvailable) return {
        source: 'LOCAL',
        analyzedAt: new Date().toISOString(),
        findings: [],
        unavailableReason: language.reason ?? 'No hay un analizador local disponible para este idioma.',
      };
      return analyzeNarrativeLocally(input);
    };
    const response = await analyzeNarrativeWithFallback(
      endpoint ? () => this.analyzeWithPython(endpoint, input) : null,
      local,
    );
    this.lastSource.set(response.source);
    return response;
  }

  async listDocumentFindings(
    projectId: string,
    query: NarrativeReviewListQuery = {},
  ): Promise<NarrativeReviewFinding[]> {
    return this.repository.listFindings(projectId, query);
  }

  async listRecentRuns(projectId: string, limit = 1_000): Promise<NarrativeReviewRunSummary[]> {
    return this.repository.listRecentRuns(projectId, limit);
  }

  async listOpenDocumentFindings(
    projectId: string,
    documentId: string,
    documentVersion: number,
  ): Promise<NarrativeReviewFinding[]> {
    return this.repository.listFindings(projectId, {
      documentId,
      documentVersion,
      status: 'OPEN',
      limit: 50,
    });
  }

  async listProjectOpenFindings(projectId: string, limit = 50): Promise<NarrativeReviewFinding[]> {
    return this.repository.listFindings(projectId, {
      status: 'OPEN',
      limit,
    });
  }

  async listProjectHistory(projectId: string, limit = 50): Promise<NarrativeReviewFinding[]> {
    return this.repository.listFindings(projectId, {
      status: 'ALL',
      limit,
    });
  }

  async updateFinding(input: UpdateNarrativeReviewFindingInput): Promise<NarrativeReviewFinding> {
    return this.repository.updateFinding(input);
  }

  /**
   * Aparta una sugerencia sin cerrarla. No modifica el manuscrito ni da el
   * hallazgo por resuelto: solo lo saca de la lista de pendientes hasta que
   * el escritor decida volver.
   */
  async markLater(
    projectId: string,
    findingId: string,
  ): Promise<NarrativeReviewFinding> {
    return this.repository.updateFinding({
      projectId,
      findingId,
      status: 'LATER',
    });
  }

  async markAccepted(
    projectId: string,
    findingId: string,
  ): Promise<NarrativeReviewFinding> {
    return this.repository.updateFinding({
      projectId,
      findingId,
      status: 'ACCEPTED',
    });
  }

  async markEdited(
    projectId: string,
    findingId: string,
    afterText: string,
    suggestion: string,
    explanation?: string,
  ): Promise<NarrativeReviewFinding> {
    return this.repository.updateFinding({
      projectId,
      findingId,
      status: 'EDITED',
      afterText,
      suggestion,
      explanation,
    });
  }

  async markDismissed(
    projectId: string,
    findingId: string,
  ): Promise<NarrativeReviewFinding> {
    return this.repository.updateFinding({
      projectId,
      findingId,
      status: 'DISMISSED',
    });
  }

  async deleteFinding(projectId: string, findingId: string): Promise<void> {
    await this.repository.deleteFinding(projectId, findingId);
  }

  async clearDocumentFindings(projectId: string, documentId: string): Promise<void> {
    await this.repository.clearDocumentFindings(projectId, documentId);
  }

  private async analyzeWithPython(endpoint: string, input: NarrativeReviewRequest): Promise<NarrativeReviewResponse> {
    const response = await fetch(`${endpoint.replace(/\/+$/u, '')}/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(input),
    });

    if (!response.ok) {
      throw new Error(`El motor Python respondió con ${response.status}.`);
    }

    const json = await response.json();
    if (!isResponse(json)) {
      throw new Error('El motor Python devolvió una respuesta inválida.');
    }
    return {
      source: json.source,
      analyzedAt: json.analyzedAt,
      findings: json.findings.map(normalizeDraft),
    };
  }
}

export function markLocalReviewFallback(
  response: NarrativeReviewResponse,
  reason: string,
): NarrativeReviewResponse {
  return { ...response, source: 'LOCAL', fallbackReason: reason.trim() };
}

export async function analyzeNarrativeWithFallback(
  remote: (() => Promise<NarrativeReviewResponse>) | null,
  local: () => NarrativeReviewResponse,
): Promise<NarrativeReviewResponse> {
  if (remote) {
    try {
      return await remote();
    } catch (error) {
      console.warn('[narrative-review] Python engine unavailable, using local analyzer.', error);
      return markLocalReviewFallback(local(), 'El analizador Python no estuvo disponible; se usó la revisión local.');
    }
  }
  return local();
}

/** Empty findings are authoritative only when the analyzer actually ran. */
export function isAuthoritativeReviewResponse(analysis: NarrativeReviewResponse): boolean {
  return typeof analysis.unavailableReason !== 'string' || !analysis.unavailableReason.trim();
}

function reviewCoverage(
  input: NarrativeReviewRequest,
  state: FindingCoverageReport['state'],
  analyzedAt: string | null,
  limitation?: string | null,
): FindingCoverageReport {
  const sourceId = `document:${input.documentId}:v${input.documentVersion}`;
  const covered = state === 'ANALYZED_EMPTY' || state === 'ANALYZED_WITH_FINDINGS';
  return {
    projectId: input.projectId,
    documentId: input.documentId,
    engine: 'NARRATIVE_REVIEW',
    state,
    analyzedAt,
    sourceRevision: input.documentVersion,
    coveredUnits: covered ? [sourceId] : [],
    uncoveredUnits: covered ? [] : [sourceId],
    limitations: limitation ? [limitation] : [],
  };
}

function isResponse(value: unknown): value is {
  source: NarrativeReviewSource;
  analyzedAt: string;
  findings: unknown[];
} {
  return Boolean(value)
    && typeof value === 'object'
    && (value as Record<string, unknown>)['source'] !== undefined
    && typeof (value as Record<string, unknown>)['analyzedAt'] === 'string'
    && Array.isArray((value as Record<string, unknown>)['findings']);
}

function normalizeDraft(value: unknown): NarrativeReviewFindingDraft {
  const record = isRecord(value) ? value : {};
  return {
    findingKey: stringValue(record, 'findingKey') ?? buildDraftKey(),
    source: stringValue(record, 'source') === 'PYTHON' ? 'PYTHON' : 'LOCAL',
    findingType: stringValue(record, 'findingType') as NarrativeReviewFindingDraft['findingType'] ?? 'STYLE',
    severity: stringValue(record, 'severity') as NarrativeReviewFindingDraft['severity'] ?? 'LOW',
    title: stringValue(record, 'title') ?? 'Hallazgo narrativo',
    explanation: stringValue(record, 'explanation') ?? '',
    fragment: stringValue(record, 'fragment') ?? '',
    suggestion: stringValue(record, 'suggestion') ?? '',
    beforeText: stringValue(record, 'beforeText') ?? '',
    afterText: stringValue(record, 'afterText') ?? '',
    selection: selectionValue(record['selection']),
    analysis: isRecord(record['analysis']) ? record['analysis'] : {},
  };
}

function selectionValue(
  value: unknown,
): { from: number; to: number; quotedText: string } | null {
  if (!isRecord(value)) return null;
  if (typeof value['from'] !== 'number' || typeof value['to'] !== 'number' || typeof value['quotedText'] !== 'string') {
    return null;
  }
  return {
    from: value['from'],
    to: value['to'],
    quotedText: value['quotedText'],
  };
}

function stringValue(source: Record<string, unknown>, key: string): string | null {
  const value = source[key];
  return typeof value === 'string' ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function buildDraftKey(): string {
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
