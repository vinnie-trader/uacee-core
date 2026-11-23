/** SCRUM-7: pure, retrospective rescoring of preserved model evidence.
 * These alternative judgments do not overwrite the original exact-text verdict.
 */
import { scoreExactFixture, type ExactFixture, type EvaluationRecord, type EvaluationVerdict }
  from './exact-evaluator.js';
import type { InferenceEvidence } from '../adapters/lmstudio-smoke.js';

export type ScoringPolicy = 'strict-exact-v1' | 'trim-boundary-whitespace-v1' | 'unsigned-integer-v1';
export type PolicyJudgment = {
  policy: ScoringPolicy;
  verdict: EvaluationVerdict;
  reason: 'EXACT_MATCH' | 'NORMALISED_MATCH' | 'INTEGER_EQUIVALENT' | 'ANSWER_MISMATCH' |
    'EXPECTED_VALUE_INVALID' | 'EXECUTION_INCONCLUSIVE' | 'FIXTURE_INCONCLUSIVE';
};
export type RetrospectiveAssessment = {
  kind: 'RETROSPECTIVE_RESCORE';
  /** Original fixture, response and scorer outcome remain untouched. */
  originalExact: EvaluationRecord;
  judgments: readonly PolicyJudgment[];
  replacementReady: false;
};

const integerPattern = /^(?:0|[1-9][0-9]*)$/;
const declaredPolicies: readonly ScoringPolicy[] = [
  'strict-exact-v1', 'trim-boundary-whitespace-v1', 'unsigned-integer-v1'
];

export function rescoreRecordedExactFixture(
  fixture: ExactFixture,
  execution: InferenceEvidence
): RetrospectiveAssessment {
  const originalExact = scoreExactFixture(fixture, execution);
  const inconclusive = originalExact.verdict === 'INCONCLUSIVE';
  const expected = originalExact.expectedText;
  const observed = originalExact.observedText;
  const judgments: PolicyJudgment[] = declaredPolicies.map(policy => {
    if (inconclusive || expected === null || observed === null) {
      return {
        policy, verdict: 'INCONCLUSIVE',
        reason: expected === null ? 'FIXTURE_INCONCLUSIVE' : 'EXECUTION_INCONCLUSIVE'
      };
    }
    if (policy === 'strict-exact-v1') {
      return { policy, verdict: originalExact.verdict,
        reason: originalExact.verdict === 'PASS' ? 'EXACT_MATCH' : 'ANSWER_MISMATCH' };
    }
    if (policy === 'trim-boundary-whitespace-v1') {
      // Only Unicode boundary whitespace is removed; internal whitespace remains significant.
      const matches = expected.trim() === observed.trim();
      return { policy, verdict: matches ? 'PASS' : 'FAIL',
        reason: matches ? 'NORMALISED_MATCH' : 'ANSWER_MISMATCH' };
    }
    // Narrow numeric policy: accept only canonical unsigned integers after boundary trim.
    // No float, units, natural language, thousands separators or partial parsing.
    const expectedTrimmed = expected.trim();
    const observedTrimmed = observed.trim();
    if (!integerPattern.test(expectedTrimmed)) {
      return { policy, verdict: 'INCONCLUSIVE', reason: 'EXPECTED_VALUE_INVALID' };
    }
    const matches = integerPattern.test(observedTrimmed) &&
      BigInt(expectedTrimmed) === BigInt(observedTrimmed);
    return { policy, verdict: matches ? 'PASS' : 'FAIL',
      reason: matches ? 'INTEGER_EQUIVALENT' : 'ANSWER_MISMATCH' };
  });
  return { kind: 'RETROSPECTIVE_RESCORE', originalExact, judgments, replacementReady: false };
}
