import type { StoryFinding } from './story-compiler.models';

export type StoryValidationExpectation =
  | 'FINDING'
  | 'NO_FINDING'
  | 'INDETERMINATE'
  | 'OUT_OF_COVERAGE';

export interface StoryValidationLabel {
  readonly ruleId: string;
  readonly expectation: StoryValidationExpectation;
  /** Why this label belongs in the measured truth set. */
  readonly rationale: string;
}

export interface StoryValidationCase {
  readonly id: string;
  readonly labels: readonly StoryValidationLabel[];
  readonly findings: readonly Pick<StoryFinding, 'ruleId'>[];
}

export interface StoryValidationMetrics {
  readonly truePositives: number;
  readonly falsePositives: number;
  readonly falseNegatives: number;
  readonly trueNegatives: number;
  readonly indeterminate: number;
  readonly outOfCoverage: number;
  /** Null means there was no scored positive prediction. */
  readonly precision: number | null;
  /** Null means the truth set contained no expected finding. */
  readonly recall: number | null;
}

/**
 * Scores only labels declared before execution. Unlabelled findings are not
 * silently counted as false positives: they require human adjudication first.
 * Confidence values are intentionally absent because compiler confidence is
 * evidence strength, not a calibrated probability.
 */
export function evaluateStoryValidation(
  cases: readonly StoryValidationCase[],
): StoryValidationMetrics {
  let truePositives = 0;
  let falsePositives = 0;
  let falseNegatives = 0;
  let trueNegatives = 0;
  let indeterminate = 0;
  let outOfCoverage = 0;

  for (const validationCase of cases) {
    const observed = new Set(validationCase.findings.map(finding => finding.ruleId));
    for (const label of validationCase.labels) {
      if (label.expectation === 'INDETERMINATE') {
        indeterminate += 1;
        continue;
      }
      if (label.expectation === 'OUT_OF_COVERAGE') {
        outOfCoverage += 1;
        continue;
      }
      const found = observed.has(label.ruleId);
      if (label.expectation === 'FINDING') {
        if (found) truePositives += 1;
        else falseNegatives += 1;
      } else if (found) falsePositives += 1;
      else trueNegatives += 1;
    }
  }

  const predictedPositive = truePositives + falsePositives;
  const actualPositive = truePositives + falseNegatives;
  return {
    truePositives,
    falsePositives,
    falseNegatives,
    trueNegatives,
    indeterminate,
    outOfCoverage,
    precision: predictedPositive ? truePositives / predictedPositive : null,
    recall: actualPositive ? truePositives / actualPositive : null,
  };
}

