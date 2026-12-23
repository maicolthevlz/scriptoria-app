import { LensCandidate } from '../project-context/lens-arbiter';
import { StoryCompilerExecution } from './story-compiler.service';
import { stableHash } from './story-fingerprint';

/**
 * Selects a single post-save continuity notice from newly introduced,
 * document-relevant findings. Author decisions are an absolute boundary:
 * accepted, ignored and suppressed findings cannot become interruptions.
 */
export function discreetContinuityCandidate(
  execution: StoryCompilerExecution,
  documentId: string,
): LensCandidate | null {
  const findings = execution.build.newFindings
    .filter(finding => finding.status === 'ACTIVE' && finding.regression === 'NEW')
    .filter(finding => finding.severity === 'ERROR' || finding.severity === 'WARNING')
    .filter(finding => finding.chapterId === documentId
      || finding.sceneId === documentId
      || finding.sourceLocations.some(source => source.documentId === documentId || source.sceneId === documentId))
    .sort((left, right) => severityRank(right.severity) - severityRank(left.severity)
      || right.confidence - left.confidence
      || left.fingerprint.localeCompare(right.fingerprint));
  if (!findings.length) return null;

  const first = findings[0]!;
  const remainder = findings.length - 1;
  return {
    kind: 'CONTINUITY',
    id: `continuity:${stableHash(findings.map(finding => finding.fingerprint).sort())}`,
    message: remainder
      ? `${first.title}. Hay ${remainder} ${remainder === 1 ? 'hallazgo nuevo relacionado' : 'hallazgos nuevos relacionados'} para revisar.`
      : `${first.title}. Hay un hallazgo nuevo de continuidad para revisar.`,
  };
}

function severityRank(value: string): number {
  return value === 'ERROR' ? 2 : value === 'WARNING' ? 1 : 0;
}
