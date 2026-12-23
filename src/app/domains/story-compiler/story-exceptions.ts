import {
  StoryException,
  StoryExceptionCondition,
  StoryFinding,
} from './story-compiler.models';

export interface StoryExceptionContext {
  readonly now: string;
  readonly chapterOrderById: ReadonlyMap<string, number>;
}

export function matchingStoryException(
  finding: StoryFinding,
  exceptions: readonly StoryException[],
  context: StoryExceptionContext,
): StoryException | null {
  return exceptions.find(exception => exceptionMatches(exception, finding, context)) ?? null;
}

export function applyStoryExceptions(
  findings: readonly StoryFinding[],
  exceptions: readonly StoryException[],
  context: StoryExceptionContext,
): StoryFinding[] {
  return findings.map(finding => {
    const exception = matchingStoryException(finding, exceptions, context);
    if (!exception) return finding;
    return {
      ...finding,
      status: 'SUPPRESSED',
      metadata: {
        ...finding.metadata,
        suppressedByExceptionId: exception.id,
        exceptionIntent: exception.intent,
        exceptionReason: exception.reason,
      },
    };
  });
}

function exceptionMatches(
  exception: StoryException,
  finding: StoryFinding,
  context: StoryExceptionContext,
): boolean {
  if (!exception.enabled || exception.projectId !== finding.projectId) return false;
  const now = Date.parse(context.now);
  if (exception.activeFrom && validDate(exception.activeFrom) > now) return false;
  if (exception.activeUntil && validDate(exception.activeUntil) < now) return false;
  if (exception.ruleId && exception.ruleId !== finding.ruleId) return false;
  if (exception.fingerprint && exception.fingerprint !== finding.fingerprint) return false;
  if (exception.entityId && !finding.entities.includes(exception.entityId)) return false;
  if (!insideStoryBoundary(exception, finding, context.chapterOrderById)) return false;
  if (exception.condition && !conditionMatches(exception.condition, finding)) return false;

  switch (exception.scope) {
    case 'FINDING': return exception.fingerprint === finding.fingerprint;
    case 'RULE': return exception.ruleId === finding.ruleId;
    case 'ENTITY': return Boolean(exception.entityId && finding.entities.includes(exception.entityId));
    case 'CONDITION': return Boolean(exception.condition);
    case 'PROJECT': return true;
  }
}

function insideStoryBoundary(
  exception: StoryException,
  finding: StoryFinding,
  orderById: ReadonlyMap<string, number>,
): boolean {
  if (!exception.validFrom && !exception.validUntil) return true;
  if (!finding.chapterId) return false;
  const order = orderById.get(finding.chapterId);
  if (order === undefined) return false;
  const from = exception.validFrom?.chapterOrder;
  const until = exception.validUntil?.chapterOrder;
  return (from === null || from === undefined || order >= from)
    && (until === null || until === undefined || order <= until);
}

function conditionMatches(condition: StoryExceptionCondition, finding: StoryFinding): boolean {
  const actual = condition.field === 'entityId'
    ? finding.entities
    : finding[condition.field];
  const expected = Array.isArray(condition.value) ? condition.value : [condition.value];
  if (Array.isArray(actual)) return actual.some(value => expected.includes(value));
  return condition.operator === 'EQUALS'
    ? actual === expected[0]
    : expected.includes(actual ?? '');
}

function validDate(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
}
