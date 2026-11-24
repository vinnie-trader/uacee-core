import { createHash } from 'node:crypto';
import {
  scoreExactFixture,
  type ExactFixture,
  type EvaluationRecord
} from './exact-evaluator.js';
import {
  createProvenanceRecord,
  verifyProvenanceDigest,
  type CandidateRole,
  type ProvenanceRecord
} from './evidence-provenance.js';
import type { InferenceEvidence } from '../adapters/lmstudio-smoke.js';

export type SyntheticRoleConfig = {
  role: CandidateRole;
  runId: string;
  modelId: string;
  endpoint: string;
  temperature: 0;
  timeoutMs: number;
  maxOutputTokens: number;
};

export type SyntheticPairRequest = {
  schemaVersion: '1.0';
  pairId: string;
  codeCommit: string;
  fixture: ExactFixture;
  fixtureDigest: string;
  policy: 'strict-exact-v1';
  asOf: string;
  from: SyntheticRoleConfig;
  to: SyntheticRoleConfig;
};

export type SyntheticRolePermission = {
  role: CandidateRole;
  permission: 'RUN_SYNTHETIC';
  requestDigest: string;
};

export type ApprovedSyntheticPlan = {
  schemaVersion: '1.0';
  requestDigest: string;
  origin: 'SYNTHETIC_TEST';
  fixtureApprovalRef: string;
  oracleApprovalRef: string;
  reviewer: string;
  validFrom: string;
  expiresAt: string;
  from: SyntheticRolePermission;
  to: SyntheticRolePermission;
};

export type SyntheticRoleScript = {
  runId: string;
  evidence: InferenceEvidence;
};

export type InterRoleGate = 'CONTINUE' | 'INTEGRITY_STOP' | 'AUTHORITY_STOP';

export type SyntheticScriptedEvidence = {
  from: SyntheticRoleScript;
  to: SyntheticRoleScript;
  interRoleGate: InterRoleGate;
};

export type PairStatus = 'COMPLETE' | 'INCOMPLETE' | 'REJECTED';
export type RoleStatus = 'NOT_RUN' | 'RECORDED' | 'REJECTED';
export type PairTrace = 'RECEIVED' | 'ADMITTED' | 'FROM_RECORDED' | 'TO_RECORDED' | 'STOPPED';

export type PairFinding = { code: string; path: string; message: string };
export type PairedRoleResult = {
  role: CandidateRole;
  status: RoleStatus;
  runId: string | null;
  evaluation: EvaluationRecord | null;
  provenance: ProvenanceRecord | null;
  scriptedEvidence: InferenceEvidence | null;
  findings: PairFinding[];
};

export type PairedEvidence = {
  schemaVersion: '1.0';
  kind: 'SYNTHETIC_PAIRED_EVIDENCE';
  pairId: string | null;
  status: PairStatus;
  requestDigest: string | null;
  pairDigest: string;
  asOf: string | null;
  origin: 'SYNTHETIC_TEST';
  from: PairedRoleResult;
  to: PairedRoleResult;
  interRoleGate: InterRoleGate | null;
  findings: PairFinding[];
  trace: PairTrace[];
  replacementReady: false;
};

export type SyntheticPairResult = PairedEvidence;

const sha256 = (value: string): string => `sha256:${createHash('sha256').update(value, 'utf8').digest('hex')}`;
const bytes = (value: string): number => Buffer.byteLength(value, 'utf8');
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isNonempty = (value: unknown, limit = 256): value is string =>
  typeof value === 'string' && value.length > 0 && value.trim().length > 0 && bytes(value) <= limit;
const isCommit = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const isStamp = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
const isInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;

type Seen = { objects: WeakSet<object>; nodes: number; bytes: number };
const plainData = (value: unknown, path: string, seen: Seen, depth: number): PairFinding | null => {
  if (depth > 12) return { code: 'INPUT_DEPTH_EXCEEDED', path, message: 'input nesting exceeds depth 12' };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    if (typeof value === 'string') {
      seen.bytes += bytes(value);
      if (seen.bytes > 614400) return { code: 'INPUT_TOO_LARGE', path, message: 'serialized input exceeds 600 KiB budget' };
    }
    return null;
  }
  if (typeof value === 'number') return Number.isFinite(value) && Number.isSafeInteger(value) ? null :
    { code: 'INPUT_NUMBER_INVALID', path, message: 'only finite safe integers are allowed' };
  if (typeof value !== 'object') return { code: 'INPUT_TYPE_INVALID', path, message: 'only bounded JSON-compatible data is allowed' };
  if (seen.objects.has(value)) return { code: 'INPUT_CYCLE', path, message: 'cyclic input is not allowed' };
  seen.objects.add(value);
  seen.nodes += 1;
  if (seen.nodes > 256) return { code: 'INPUT_NODE_LIMIT', path, message: 'input exceeds 256 nodes' };
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(value, i)) return { code: 'INPUT_SPARSE_ARRAY', path: `${path}[${i}]`, message: 'sparse arrays are not allowed' };
      const finding = plainData(value[i], `${path}[${i}]`, seen, depth + 1);
      if (finding) return finding;
    }
    return null;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    return { code: 'INPUT_PROTOTYPE_INVALID', path, message: 'plain objects only' };
  }
  for (const key of Object.keys(value)) {
    seen.bytes += bytes(key);
    if (seen.bytes > 614400) return { code: 'INPUT_TOO_LARGE', path, message: 'serialized input exceeds 600 KiB budget' };
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor)) return { code: 'INPUT_ACCESSOR', path: `${path}.${key}`, message: 'accessors are not allowed' };
    const finding = plainData(descriptor.value, `${path}.${key}`, seen, depth + 1);
    if (finding) return finding;
  }
  return null;
};

const canonical = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value as Record<string, unknown>).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
};
const digestOf = (value: unknown): string => sha256(canonical(value));
const allowed = (value: Record<string, unknown>, keys: readonly string[], path: string): PairFinding | null => {
  const allowedKeys = new Set(keys);
  const unknown = Object.keys(value).find(key => !allowedKeys.has(key));
  return unknown ? { code: 'UNKNOWN_FIELD', path: `${path}.${unknown}`, message: 'unexpected field' } : null;
};

const blockedEvidence = (): InferenceEvidence => ({ ok: false, status: 'BLOCKED', code: 'REQUEST_UNAVAILABLE', elapsedMs: 0 });
const fixtureDigest = (fixture: ExactFixture): string | null => scoreExactFixture(fixture, blockedEvidence()).fixtureDigest;
const emptyRole = (role: CandidateRole): PairedRoleResult => ({
  role, status: 'NOT_RUN', runId: null, evaluation: null, provenance: null, scriptedEvidence: null, findings: []
});

function rejection(finding: PairFinding, input: unknown): PairedEvidence {
  const value = isObject(input) ? input : {};
  const pairId = isNonempty(value.pairId) ? value.pairId : null;
  const asOf = isStamp(value.asOf) ? value.asOf : null;
  const result: Omit<PairedEvidence, 'pairDigest'> = {
    schemaVersion: '1.0', kind: 'SYNTHETIC_PAIRED_EVIDENCE', pairId, status: 'REJECTED',
    requestDigest: null, asOf, origin: 'SYNTHETIC_TEST', from: emptyRole('FROM'), to: emptyRole('TO'),
    interRoleGate: null, findings: [finding], trace: ['RECEIVED'], replacementReady: false
  };
  return { ...result, pairDigest: digestOf(result) };
}

function requestFinding(request: unknown): PairFinding | null {
  if (!isObject(request)) return { code: 'REQUEST_INVALID', path: '$', message: 'request must be a plain object' };
  const unknown = allowed(request, ['schemaVersion', 'pairId', 'codeCommit', 'fixture', 'fixtureDigest', 'policy', 'asOf', 'from', 'to'], '$');
  if (unknown) return unknown;
  if (request.schemaVersion !== '1.0') return { code: 'SCHEMA_VERSION_UNSUPPORTED', path: '$.schemaVersion', message: 'unsupported schema version' };
  if (!isNonempty(request.pairId) || !isNonempty(request.codeCommit) || !isCommit(request.codeCommit)) return { code: 'REQUEST_FIELD_INVALID', path: '$.codeCommit', message: 'full lowercase SHA-1 commit required' };
  if (!isStamp(request.asOf)) return { code: 'TIMESTAMP_INVALID', path: '$.asOf', message: 'canonical UTC timestamp required' };
  if (request.policy !== 'strict-exact-v1') return { code: 'POLICY_INVALID', path: '$.policy', message: 'strict-exact-v1 required' };
  if (!isNonempty(request.fixtureDigest) || !/^sha256:[0-9a-f]{64}$/.test(request.fixtureDigest)) return { code: 'DIGEST_INVALID', path: '$.fixtureDigest', message: 'fixture digest required' };
  if (!isObject(request.fixture) || !isObject(request.from) || !isObject(request.to)) return { code: 'REQUEST_FIELD_INVALID', path: '$', message: 'fixture and both role configurations are required' };
  const fixtureError = fixtureFinding(request.fixture, '$.fixture');
  if (fixtureError) return fixtureError;
  const fd = fixtureDigest(request.fixture as unknown as ExactFixture);
  if (!fd || fd !== request.fixtureDigest) return { code: 'FIXTURE_DIGEST_MISMATCH', path: '$.fixtureDigest', message: 'fixture digest does not match fixture' };
  for (const [key, role, expected] of [['from', request.from, 'FROM'], ['to', request.to, 'TO']] as const) {
    const finding = roleFinding(role, `$.${key}`, expected);
    if (finding) return finding;
  }
  if ((request.from as Record<string, unknown>).runId === (request.to as Record<string, unknown>).runId) return { code: 'DUPLICATE_RUN_ID', path: '$.to.runId', message: 'role run IDs must be distinct' };
  return null;
}

function fixtureFinding(fixture: Record<string, unknown>, path: string): PairFinding | null {
  const unknown = allowed(fixture, ['schemaVersion', 'fixtureId', 'fixtureVersion', 'taskType', 'prompt', 'expectedText', 'oracle'], path);
  if (unknown) return unknown;
  if (fixture.schemaVersion !== '1.0' || fixture.taskType !== 'exact-text' || !isNonempty(fixture.fixtureId) || !isNonempty(fixture.fixtureVersion) || !isNonempty(fixture.prompt, 2048) || !isNonempty(fixture.expectedText, 2048) || !isObject(fixture.oracle)) return { code: 'FIXTURE_INVALID', path, message: 'exact-text fixture is invalid' };
  const oracleUnknown = allowed(fixture.oracle, ['sourceRef', 'approvedBy', 'approvalRef'], `${path}.oracle`);
  if (oracleUnknown) return oracleUnknown;
  if (!isNonempty(fixture.oracle.sourceRef) || !isNonempty(fixture.oracle.approvedBy) || !isNonempty(fixture.oracle.approvalRef)) return { code: 'ORACLE_UNAPPROVED', path: `${path}.oracle`, message: 'fixture oracle approval is required' };
  return null;
}

function roleFinding(role: Record<string, unknown>, path: string, expected: CandidateRole): PairFinding | null {
  const unknown = allowed(role, ['role', 'runId', 'modelId', 'endpoint', 'temperature', 'timeoutMs', 'maxOutputTokens'], path);
  if (unknown) return unknown;
  if (role.role !== expected) return { code: 'ROLE_INVALID', path: `${path}.role`, message: `role must be ${expected}` };
  if (!isNonempty(role.runId) || !isNonempty(role.modelId) || !isNonempty(role.endpoint)) return { code: 'ROLE_FIELD_INVALID', path, message: 'role identity fields are required' };
  if (role.temperature !== 0 || !isInt(role.timeoutMs, 1, 60000) || !isInt(role.maxOutputTokens, 1, 256)) return { code: 'ROLE_LIMIT_INVALID', path, message: 'synthetic runtime limits are invalid' };
  if (!/^http:\/\/127\.0\.0\.1:[0-9]{1,5}\/$/.test(role.endpoint)) return { code: 'ENDPOINT_INVALID', path: `${path}.endpoint`, message: 'canonical loopback endpoint required' };
  const port = Number(role.endpoint.slice('http://127.0.0.1:'.length, -1));
  if (!isInt(port, 1, 65535)) return { code: 'ENDPOINT_INVALID', path: `${path}.endpoint`, message: 'loopback port is invalid' };
  return null;
}

function planFinding(plan: unknown, request: SyntheticPairRequest, requestDigest: string): PairFinding | null {
  if (!isObject(plan)) return { code: 'PLAN_INVALID', path: '$.approvedSyntheticPlan', message: 'approval plan must be an object' };
  const unknown = allowed(plan, ['schemaVersion', 'requestDigest', 'origin', 'fixtureApprovalRef', 'oracleApprovalRef', 'reviewer', 'validFrom', 'expiresAt', 'from', 'to'], '$.approvedSyntheticPlan');
  if (unknown) return unknown;
  if (plan.schemaVersion !== '1.0' || plan.origin !== 'SYNTHETIC_TEST') return { code: 'PLAN_INVALID', path: '$.approvedSyntheticPlan', message: 'synthetic plan schema or origin invalid' };
  if (plan.requestDigest !== requestDigest) return { code: 'REQUEST_DIGEST_MISMATCH', path: '$.approvedSyntheticPlan.requestDigest', message: 'plan is not bound to request' };
  if (!isNonempty(plan.fixtureApprovalRef) || !isNonempty(plan.oracleApprovalRef) || !isNonempty(plan.reviewer) || !isStamp(plan.validFrom) || !isStamp(plan.expiresAt)) return { code: 'PLAN_FIELD_INVALID', path: '$.approvedSyntheticPlan', message: 'approval metadata is invalid' };
  if (plan.validFrom >= plan.expiresAt || !(plan.validFrom <= request.asOf && request.asOf < plan.expiresAt)) return { code: 'PLAN_EXPIRED_OR_NOT_YET_VALID', path: '$.approvedSyntheticPlan', message: 'approval window does not contain asOf' };
  for (const [key, expected] of [['from', 'FROM'], ['to', 'TO']] as const) {
    const role = plan[key];
    if (!isObject(role)) return { code: 'PERMISSION_INVALID', path: `$.approvedSyntheticPlan.${key}`, message: 'role permission is required' };
    const roleUnknown = allowed(role, ['role', 'permission', 'requestDigest'], `$.approvedSyntheticPlan.${key}`);
    if (roleUnknown) return roleUnknown;
    if (role.role !== expected || role.permission !== 'RUN_SYNTHETIC' || role.requestDigest !== requestDigest) return { code: 'PERMISSION_INVALID', path: `$.approvedSyntheticPlan.${key}`, message: 'role permission is not bound to request' };
  }
  if (plan.oracleApprovalRef !== request.fixture.oracle.approvalRef) return { code: 'APPROVAL_REF_MISMATCH', path: '$.approvedSyntheticPlan.oracleApprovalRef', message: 'oracle approval reference does not match fixture' };
  return null;
}

function scriptFinding(script: unknown, path: string, config: SyntheticRoleConfig): PairFinding | null {
  if (!isObject(script)) return { code: 'SCRIPT_INVALID', path, message: 'role script must be an object' };
  const unknown = allowed(script, ['runId', 'evidence'], path);
  if (unknown) return unknown;
  if (script.runId !== config.runId || !isObject(script.evidence)) return { code: 'ROLE_BINDING_MISMATCH', path, message: 'script is not bound to configured run' };
  const evidence = script.evidence as Record<string, unknown>;
  const evidenceKeys = evidence.ok === true ? ['ok', 'status', 'modelRequested', 'modelReturned', 'finishReason', 'text', 'elapsedMs', 'usage'] : ['ok', 'status', 'code', 'elapsedMs'];
  const evidenceUnknown = allowed(evidence, evidenceKeys, `${path}.evidence`);
  if (evidenceUnknown) return evidenceUnknown;
  if (evidence.ok === true) {
    if (evidence.status !== 'SMOKE_COMPLETED_NOT_EVALUATED' || evidence.modelRequested !== config.modelId || evidence.modelReturned !== config.modelId || evidence.finishReason !== 'stop' || !isNonempty(evidence.text, 262144) || !isInt(evidence.elapsedMs, 0, 60000)) return { code: 'EVIDENCE_INVALID', path: `${path}.evidence`, message: 'successful scripted evidence is invalid' };
    if (evidence.usage !== undefined && (!isObject(evidence.usage) || Object.keys(evidence.usage).some(key => !['promptTokens', 'completionTokens', 'totalTokens'].includes(key)) || Object.values(evidence.usage).some(value => !isInt(value, 0, 1000000)))) return { code: 'EVIDENCE_INVALID', path: `${path}.evidence.usage`, message: 'usage is invalid' };
  } else if (evidence.ok !== false || evidence.status !== 'BLOCKED' || !isNonempty(evidence.code) || !/^[A-Z][A-Z0-9_]{0,63}$/.test(evidence.code) || !isInt(evidence.elapsedMs, 0, 60000)) return { code: 'EVIDENCE_INVALID', path: `${path}.evidence`, message: 'blocked scripted evidence is invalid' };
  return null;
}

function pairDigestInput(value: Omit<PairedEvidence, 'pairDigest'>): unknown {
  return {
    schemaVersion: value.schemaVersion, kind: value.kind, pairId: value.pairId,
    status: value.status, requestDigest: value.requestDigest, asOf: value.asOf,
    origin: value.origin, from: value.from, to: value.to, interRoleGate: value.interRoleGate,
    findings: value.findings, trace: value.trace, replacementReady: false
  };
}
function withDigest(value: Omit<PairedEvidence, 'pairDigest'>): PairedEvidence {
  return { ...value, pairDigest: digestOf(pairDigestInput(value)) };
}

/** Deterministic digest of the request fields covered by the approval plan. */
export function createSyntheticRequestDigest(request: SyntheticPairRequest): string {
  return digestOf({
    schemaVersion: request.schemaVersion, pairId: request.pairId, codeCommit: request.codeCommit,
    fixture: request.fixture, fixtureDigest: request.fixtureDigest, policy: request.policy,
    asOf: request.asOf, from: request.from, to: request.to
  });
}

export function verifyPairedEvidenceDigest(value: PairedEvidence): boolean {
  if (!value || value.schemaVersion !== '1.0' || value.kind !== 'SYNTHETIC_PAIRED_EVIDENCE' || value.replacementReady !== false) return false;
  const { pairDigest, ...rest } = value;
  return pairDigest === digestOf(pairDigestInput(rest));
}

export function runSyntheticPair(
  request: SyntheticPairRequest,
  approvedSyntheticPlan: ApprovedSyntheticPlan,
  scriptedEvidence: SyntheticScriptedEvidence
): PairedEvidence {
  const inputFinding = plainData(request, '$.request', { objects: new WeakSet(), nodes: 0, bytes: 0 }, 0) ||
    plainData(approvedSyntheticPlan, '$.approvedSyntheticPlan', { objects: new WeakSet(), nodes: 0, bytes: 0 }, 0) ||
    plainData(scriptedEvidence, '$.scriptedEvidence', { objects: new WeakSet(), nodes: 0, bytes: 0 }, 0);
  if (inputFinding) return rejection(inputFinding, request);
  const requestError = requestFinding(request);
  if (requestError) return rejection(requestError, request);
  const typedRequest = request as SyntheticPairRequest;
  const requestDigest = createSyntheticRequestDigest(typedRequest);
  const planError = planFinding(approvedSyntheticPlan, typedRequest, requestDigest);
  if (planError) return rejection(planError, request);
  if (!isObject(scriptedEvidence)) return rejection({ code: 'SCRIPT_INVALID', path: '$.scriptedEvidence', message: 'script envelope must be an object' }, request);
  const scriptUnknown = allowed(scriptedEvidence, ['from', 'to', 'interRoleGate'], '$.scriptedEvidence');
  if (scriptUnknown) return rejection(scriptUnknown, request);
  if (!['CONTINUE', 'INTEGRITY_STOP', 'AUTHORITY_STOP'].includes(scriptedEvidence.interRoleGate as string)) return rejection({ code: 'GATE_INVALID', path: '$.scriptedEvidence.interRoleGate', message: 'invalid inter-role gate' }, request);
  const scriptError = scriptFinding(scriptedEvidence.from, '$.scriptedEvidence.from', typedRequest.from) || scriptFinding(scriptedEvidence.to, '$.scriptedEvidence.to', typedRequest.to);
  if (scriptError) return rejection(scriptError, request);
  const fromScript = scriptedEvidence.from as SyntheticRoleScript;
  const toScript = scriptedEvidence.to as SyntheticRoleScript;
  const gate = scriptedEvidence.interRoleGate as InterRoleGate;
  const fromEvaluation = scoreExactFixture(typedRequest.fixture, structuredClone(fromScript.evidence));
  const fromProv = createProvenanceRecord({ role: 'FROM', origin: 'SYNTHETIC_TEST', capturedAt: typedRequest.asOf, codeCommit: typedRequest.codeCommit, runtime: { adapter: 'lmstudio-smoke-v1', endpoint: typedRequest.from.endpoint, modelId: typedRequest.from.modelId, temperature: 0, timeoutMs: typedRequest.from.timeoutMs, maxOutputTokens: typedRequest.from.maxOutputTokens }, evaluation: fromEvaluation });
  const from = { role: 'FROM' as const, status: fromProv.ok ? 'RECORDED' as const : 'REJECTED' as const, runId: typedRequest.from.runId, evaluation: fromEvaluation, provenance: fromProv.ok ? fromProv.record : null, scriptedEvidence: structuredClone(fromScript.evidence), findings: fromProv.ok ? [] : [{ code: fromProv.reason, path: '$.from', message: 'FROM provenance could not be packaged' }] };
  const trace: PairTrace[] = ['RECEIVED', 'ADMITTED', 'FROM_RECORDED'];
  let to = emptyRole('TO');
  let status: PairStatus = 'INCOMPLETE';
  const findings: PairFinding[] = [];
  if (gate !== 'CONTINUE') {
    trace.push('STOPPED');
    findings.push({ code: gate, path: '$.scriptedEvidence.interRoleGate', message: 'inter-role gate stopped TO consumption' });
  } else if (!fromProv.ok) {
    trace.push('STOPPED');
    findings.push({ code: 'PROVENANCE_INVALID', path: '$.from', message: 'FROM provenance failure stopped pair' });
  } else {
    const toEvaluation = scoreExactFixture(typedRequest.fixture, structuredClone(toScript.evidence));
    const toProv = createProvenanceRecord({ role: 'TO', origin: 'SYNTHETIC_TEST', capturedAt: typedRequest.asOf, codeCommit: typedRequest.codeCommit, runtime: { adapter: 'lmstudio-smoke-v1', endpoint: typedRequest.to.endpoint, modelId: typedRequest.to.modelId, temperature: 0, timeoutMs: typedRequest.to.timeoutMs, maxOutputTokens: typedRequest.to.maxOutputTokens }, evaluation: toEvaluation });
    to = { role: 'TO', status: toProv.ok ? 'RECORDED' : 'REJECTED', runId: typedRequest.to.runId, evaluation: toEvaluation, provenance: toProv.ok ? toProv.record : null, scriptedEvidence: structuredClone(toScript.evidence), findings: toProv.ok ? [] : [{ code: toProv.reason, path: '$.to', message: 'TO provenance could not be packaged' }] };
    trace.push('TO_RECORDED');
    if (!toProv.ok) findings.push({ code: 'PROVENANCE_INVALID', path: '$.to', message: 'TO provenance failure prevents comparison' });
    else status = fromEvaluation.verdict !== 'INCONCLUSIVE' && toEvaluation.verdict !== 'INCONCLUSIVE' ? 'COMPLETE' : 'INCOMPLETE';
  }
  const result: Omit<PairedEvidence, 'pairDigest'> = { schemaVersion: '1.0', kind: 'SYNTHETIC_PAIRED_EVIDENCE', pairId: typedRequest.pairId, status, requestDigest, asOf: typedRequest.asOf, origin: 'SYNTHETIC_TEST', from, to, interRoleGate: gate, findings: [...findings, ...from.findings, ...to.findings], trace, replacementReady: false };
  return withDigest(result);
}
