/** SCRUM-7: deterministic exact-answer evaluation; no GO decision or autonomous execution. */
import { createHash } from 'node:crypto';
import { smokeInference, type InferenceEvidence, type InferenceRequest, type SmokeDependencies } from '../adapters/lmstudio-smoke.js';

export type ExactFixture = {
  schemaVersion: '1.0';
  fixtureId: string;
  fixtureVersion: string;
  taskType: 'exact-text';
  prompt: string;
  expectedText: string;
  oracle: {
    sourceRef: string;
    approvedBy: string;
    approvalRef: string;
  };
};
export type EvaluationVerdict = 'PASS' | 'FAIL' | 'INCONCLUSIVE';
export type EvaluationReason =
  | 'EXACT_MATCH' | 'ANSWER_MISMATCH' | 'FIXTURE_INVALID' | 'ORACLE_UNAPPROVED'
  | 'EXECUTION_BLOCKED' | 'EXECUTION_NOT_VERIFIED' | 'NOT_AUTHORISED';
export type EvaluationRecord = {
  verdict: EvaluationVerdict;
  reason: EvaluationReason;
  fixtureId: string | null;
  fixtureVersion: string | null;
  fixtureDigest: string | null;
  oracleSourceRef: string | null;
  oracleApprovalRef: string | null;
  expectedText: string | null;
  observedText: string | null;
  execution: InferenceEvidence | null;
  /** Always false: this isolated fixture result is never a FROM-to-TO replacement decision. */
  replacementReady: false;
};

const nonempty = (x: unknown): x is string =>
  typeof x === 'string' && x.length > 0 && x.trim().length > 0;
const record = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
function validated(f: unknown): f is ExactFixture {
  if (!record(f) || f.schemaVersion !== '1.0' || f.taskType !== 'exact-text' ||
      !nonempty(f.fixtureId) || !nonempty(f.fixtureVersion) ||
      !nonempty(f.prompt) || Buffer.byteLength(f.prompt, 'utf8') > 2048 ||
      !nonempty(f.expectedText) || Buffer.byteLength(f.expectedText, 'utf8') > 2048 ||
      !record(f.oracle)) return false;
  return nonempty(f.oracle.sourceRef) && nonempty(f.oracle.approvedBy) &&
    nonempty(f.oracle.approvalRef);
}
function base(f: unknown, execution: InferenceEvidence | null): EvaluationRecord {
  const obj = record(f) ? f : {};
  return {
    verdict: 'INCONCLUSIVE', reason: 'FIXTURE_INVALID',
    fixtureId: nonempty(obj.fixtureId) ? obj.fixtureId : null,
    fixtureVersion: nonempty(obj.fixtureVersion) ? obj.fixtureVersion : null,
    fixtureDigest: null,
    oracleSourceRef: null, oracleApprovalRef: null,
    expectedText: null, observedText: null, execution,
    replacementReady: false
  };
}
export function scoreExactFixture(fixture: unknown, execution: InferenceEvidence): EvaluationRecord {
  const result = base(fixture, execution);
  if (!record(fixture) || fixture.schemaVersion !== '1.0' || fixture.taskType !== 'exact-text' ||
      !nonempty(fixture.fixtureId) || !nonempty(fixture.fixtureVersion) ||
      !nonempty(fixture.prompt) || Buffer.byteLength(fixture.prompt, 'utf8') > 2048 ||
      !nonempty(fixture.expectedText) || Buffer.byteLength(fixture.expectedText, 'utf8') > 2048 ||
      !record(fixture.oracle)) return result;
  if (!nonempty(fixture.oracle.sourceRef) || !nonempty(fixture.oracle.approvedBy) ||
      !nonempty(fixture.oracle.approvalRef)) {
    return { ...result, reason: 'ORACLE_UNAPPROVED' };
  }
  if (!validated(fixture)) return result;
  const digest = createHash('sha256').update(JSON.stringify([
    fixture.schemaVersion, fixture.fixtureId, fixture.fixtureVersion,
    fixture.taskType, fixture.prompt, fixture.expectedText,
    fixture.oracle.sourceRef, fixture.oracle.approvedBy, fixture.oracle.approvalRef
  ])).digest('hex');
  const shared: EvaluationRecord = {
    ...result, fixtureDigest: `sha256:${digest}`,
    oracleSourceRef: fixture.oracle.sourceRef, oracleApprovalRef: fixture.oracle.approvalRef,
    expectedText: fixture.expectedText,
    reason: 'EXECUTION_BLOCKED'
  };
  if (!execution.ok) return shared;
  if (execution.status !== 'SMOKE_COMPLETED_NOT_EVALUATED' ||
      execution.finishReason !== 'stop' || !nonempty(execution.text) ||
      execution.modelRequested !== execution.modelReturned) {
    return { ...shared, reason: 'EXECUTION_NOT_VERIFIED' };
  }
  const matches = execution.text === fixture.expectedText; // deliberately no trim or normalisation
  return {
    ...shared, verdict: matches ? 'PASS' : 'FAIL',
    reason: matches ? 'EXACT_MATCH' : 'ANSWER_MISMATCH',
    observedText: execution.text
  };
}
/** Explicit, human-initiated only. Validation/approval are checked before any HTTP request. */
export async function runExactFixture(
  fixture: unknown,
  request: Omit<InferenceRequest, 'prompt' | 'format'> & (
    { format?: 'exact-replay' } | { format: 'native-chat'; system?: string }
  ),
  authorised: boolean,
  dependencies?: SmokeDependencies
): Promise<EvaluationRecord> {
  if (!authorised) return { ...base(fixture, null), reason: 'NOT_AUTHORISED' };
  if (!validated(fixture)) {
    const invalid = base(fixture, null);
    return { ...invalid, reason: record(fixture) && record(fixture.oracle) &&
      (!nonempty(fixture.oracle.sourceRef) || !nonempty(fixture.oracle.approvedBy) ||
        !nonempty(fixture.oracle.approvalRef)) ? 'ORACLE_UNAPPROVED' : 'FIXTURE_INVALID' };
  }
  // Native mode takes its user turn only from the validated fixture; never strip or infer roles from wrappers.
  const evidence = request.format === 'native-chat'
    ? await smokeInference({ ...request, messages: [
        ...(request.system === undefined ? [] : [{ role: 'system', content: request.system }]),
        { role: 'user', content: fixture.prompt }
      ] }, dependencies)
    : await smokeInference({ ...request, prompt: fixture.prompt }, dependencies);
  return scoreExactFixture(fixture, evidence);
}
