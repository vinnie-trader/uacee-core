/** SCRUM-7: deterministic, tamper-evident packaging of existing evaluation results.
 * This does not execute a model or verify signer/oracle identity.
 */
import { createHash } from 'node:crypto';
import type { EvaluationRecord } from './exact-evaluator.js';

export type EvidenceOrigin = 'SYNTHETIC_TEST' | 'OPERATOR_REPORTED_LIVE';
export type CandidateRole = 'FROM' | 'TO';
export type ProvenanceInput = {
  role: CandidateRole;
  origin: EvidenceOrigin;
  capturedAt: string; // caller-supplied UTC ISO timestamp; not independently attested
  codeCommit: string; // full SHA-1 Git commit; identity supplied, not fetched/attested
  runtime: {
    adapter: 'lmstudio-smoke-v1';
    endpoint: string; // exactly local origin; never credentials
    modelId: string;
    temperature: 0;
    timeoutMs: number;
    maxOutputTokens: number;
  };
  evaluation: EvaluationRecord;
};
export type ProvenanceRecord = {
  schemaVersion: '1.0';
  kind: 'EVALUATION_EVIDENCE';
  role: CandidateRole;
  origin: EvidenceOrigin;
  capturedAt: string;
  codeCommit: string;
  runtime: ProvenanceInput['runtime'];
  evaluation: EvaluationRecord;
  /** Hash over all fields above in declared order. Detects mutation, not authenticity. */
  recordDigest: string;
  replacementReady: false;
};
export type ProvenanceResult =
  | { ok: true; record: ProvenanceRecord }
  | { ok: false; reason: 'PROVENANCE_INVALID' | 'EVALUATION_INVALID' | 'MODEL_ID_MISMATCH' };

const sha256 = (s: string): string => 'sha256:' + createHash('sha256').update(s).digest('hex');
const nonempty = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.trim().length > 0;
const intRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const utcStamp = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s) &&
  !Number.isNaN(Date.parse(s)) && new Date(s).toISOString() === s;
const digest = (r: Omit<ProvenanceRecord, 'recordDigest' | 'replacementReady'>) =>
  sha256(JSON.stringify([
    r.schemaVersion, r.kind, r.role, r.origin, r.capturedAt, r.codeCommit,
    r.runtime.adapter, r.runtime.endpoint, r.runtime.modelId, r.runtime.temperature,
    r.runtime.timeoutMs, r.runtime.maxOutputTokens,
    r.evaluation
  ]));

/** Build from an existing EvaluationRecord. Never infers that a test was live. */
export function createProvenanceRecord(input: ProvenanceInput): ProvenanceResult {
  if (!input || (input.role !== 'FROM' && input.role !== 'TO') ||
    (input.origin !== 'SYNTHETIC_TEST' && input.origin !== 'OPERATOR_REPORTED_LIVE') ||
    !utcStamp(input.capturedAt) || !/^[0-9a-f]{40}$/.test(input.codeCommit) ||
    !input.runtime || input.runtime.adapter !== 'lmstudio-smoke-v1' ||
    !/^http:\/\/127\.0\.0\.1:[0-9]{1,5}\/$/.test(input.runtime.endpoint) ||
    !nonempty(input.runtime.modelId) || input.runtime.modelId.length > 256 ||
    input.runtime.temperature !== 0 ||
    !intRange(input.runtime.timeoutMs, 1, 60000) ||
    !intRange(input.runtime.maxOutputTokens, 1, 256))
    return { ok: false, reason: 'PROVENANCE_INVALID' };

  const e = input.evaluation;
  if (!e || !['PASS', 'FAIL', 'INCONCLUSIVE'].includes(e.verdict) ||
    !nonempty(e.fixtureId) || !nonempty(e.fixtureVersion) ||
    !e.fixtureDigest || !/^sha256:[0-9a-f]{64}$/.test(e.fixtureDigest) ||
    !nonempty(e.oracleSourceRef) || !nonempty(e.oracleApprovalRef) ||
    !nonempty(e.expectedText) || e.replacementReady !== false ||
    (e.verdict !== 'INCONCLUSIVE' && (!e.execution || !e.execution.ok ||
      e.execution.status !== 'SMOKE_COMPLETED_NOT_EVALUATED' ||
      e.execution.finishReason !== 'stop' ||
      e.observedText !== e.execution.text)))
    return { ok: false, reason: 'EVALUATION_INVALID' };

  if (e.execution?.ok &&
    (e.execution.modelRequested !== input.runtime.modelId ||
      e.execution.modelReturned !== input.runtime.modelId))
    return { ok: false, reason: 'MODEL_ID_MISMATCH' };

  const fields = {
    schemaVersion: '1.0' as const, kind: 'EVALUATION_EVIDENCE' as const,
    role: input.role, origin: input.origin, capturedAt: input.capturedAt,
    codeCommit: input.codeCommit,
    runtime: { ...input.runtime },
    evaluation: structuredClone(e)
  };
  return { ok: true, record: { ...fields, recordDigest: digest(fields), replacementReady: false } };
}

/** Recompute digest over stored fields; does not verify origin, signatures or reality of execution. */
export function verifyProvenanceDigest(value: ProvenanceRecord): boolean {
  if (!value || value.schemaVersion !== '1.0' || value.kind !== 'EVALUATION_EVIDENCE' ||
    value.replacementReady !== false || typeof value.recordDigest !== 'string') return false;
  const { recordDigest, replacementReady: _ignored, ...fields } = value;
  return digest(fields) === recordDigest;
}
