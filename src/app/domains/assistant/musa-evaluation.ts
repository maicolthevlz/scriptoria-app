import type { NarrativeContext } from './narrative-context.models';
import { validateAssistantProposal } from './assistant-response-validation';

export type MusaEvaluationStatus = 'PASS' | 'PARTIAL' | 'FAIL';

export interface MusaGoldenExpectation {
  readonly entityIds?: readonly string[];
  readonly canonIds?: readonly string[];
  readonly timelineIds?: readonly string[];
  readonly worldStateEventIds?: readonly string[];
  readonly knowledgeAssertions?: readonly {
    readonly characterId: string;
    readonly factId: string;
    readonly status: string;
  }[];
  readonly requireUnknowns?: boolean;
  readonly maxSerializedChars?: number;
}

export interface MusaEvaluationCheck {
  readonly id: string;
  readonly passed: boolean;
  readonly message: string;
}

export interface MusaEvaluationResult {
  readonly status: MusaEvaluationStatus;
  readonly passed: number;
  readonly total: number;
  readonly checks: readonly MusaEvaluationCheck[];
}

/** Evaluates deterministic context assembly, never creative wording. */
export function evaluateNarrativeContext(
  context: NarrativeContext,
  expected: MusaGoldenExpectation,
): MusaEvaluationResult {
  const checks: MusaEvaluationCheck[] = [];
  addIncludes(checks, 'entities', context.story.entities.map(item => item.id), expected.entityIds);
  addIncludes(checks, 'canon', context.story.canon.map(item => item.id), expected.canonIds);
  addIncludes(checks, 'timeline', context.story.timeline.map(item => item.id), expected.timelineIds);
  addIncludes(checks, 'world-state', context.story.worldState.map(item => item.eventId), expected.worldStateEventIds);

  for (const assertion of expected.knowledgeAssertions ?? []) {
    const passed = Boolean(context.story.knowledge?.assertions.some(candidate =>
      candidate.characterId === assertion.characterId
      && candidate.factId === assertion.factId
      && candidate.status === assertion.status));
    checks.push({
      id: `knowledge:${assertion.characterId}:${assertion.factId}:${assertion.status}`,
      passed,
      message: passed ? 'Knowledge boundary presente.' : 'Falta el knowledge boundary esperado.',
    });
  }
  if (expected.requireUnknowns !== undefined) {
    const passed = expected.requireUnknowns === (context.unknowns.length > 0);
    checks.push({ id: 'unknowns', passed, message: passed ? 'Unknown state preservado.' : 'Unknown state incorrecto.' });
  }
  if (expected.maxSerializedChars !== undefined) {
    const size = safeSerializedLength(context);
    const passed = size <= expected.maxSerializedChars;
    checks.push({ id: 'budget', passed, message: `${size}/${expected.maxSerializedChars} caracteres serializados.` });
  }
  return summarize(checks);
}

/** Lightweight proposal safety evaluation. It reuses the same validator shown
 * to the writer, so QA and runtime cannot silently drift apart. */
export function evaluateProposalSafety(content: string, context: NarrativeContext): MusaEvaluationResult {
  const validation = validateAssistantProposal(content, context);
  return summarize([{
    id: 'runtime-response-validator',
    passed: validation.status === 'PASS',
    message: validation.warnings.join(' ') || 'Sin riesgos explícitos detectados.',
  }]);
}

function addIncludes(
  checks: MusaEvaluationCheck[],
  id: string,
  actual: readonly string[],
  expected: readonly string[] | undefined,
): void {
  if (!expected) return;
  const missing = expected.filter(item => !actual.includes(item));
  checks.push({
    id,
    passed: missing.length === 0,
    message: missing.length ? `Faltan: ${missing.join(', ')}.` : `${expected.length} elemento(s) esperados presentes.`,
  });
}

function summarize(checks: readonly MusaEvaluationCheck[]): MusaEvaluationResult {
  const passed = checks.filter(check => check.passed).length;
  const ratio = checks.length ? passed / checks.length : 1;
  return {
    status: ratio === 1 ? 'PASS' : ratio >= 0.5 ? 'PARTIAL' : 'FAIL',
    passed,
    total: checks.length,
    checks,
  };
}

function safeSerializedLength(value: unknown): number {
  try { return JSON.stringify(value).length; } catch { return Number.POSITIVE_INFINITY; }
}
