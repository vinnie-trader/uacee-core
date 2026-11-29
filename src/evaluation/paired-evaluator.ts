import { createHash } from 'node:crypto';
import { types } from 'node:util';
import {
  scoreExactFixture,
  type ExactFixture,
  type EvaluationRecord,
  type EvaluationVerdict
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

type DeterminateVerdict = Exclude<EvaluationVerdict, 'INCONCLUSIVE'>;

export type SyntheticPairComparisonReadback = {
  origin: 'SYNTHETIC_TEST';
  replacementReady: false;
} & (
  | { ok: true; pairDigest: string; fromVerdict: DeterminateVerdict; toVerdict: DeterminateVerdict }
  | { ok: false; reason: 'EVIDENCE_INVALID' | 'PAIR_INCOMPLETE' }
);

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

class BoundaryFailure extends Error {
  constructor(readonly code: string) { super('bounded plain data required'); }
}
type Budget = { active: WeakSet<object>; nodes: number; bytes: number; maxNodes: number; maxBytes: number; maxDepth: number };
const inputBudget = (): Budget => ({ active: new WeakSet(), nodes: 0, bytes: 4, maxNodes: 256, maxBytes: 614400, maxDepth: 12 });
const addBytes = (budget: Budget, count: number): void => {
  budget.bytes += count;
  if (budget.bytes > budget.maxBytes) throw new BoundaryFailure('INPUT_TOO_LARGE');
};

/** Descriptor-only copy: never executes getters, proxy traps or toJSON. Counts JSON occurrences,
 * including repeated acyclic references, rather than unique object identities. */
function snapshot(value: unknown, budget: Budget, depth = 0): unknown {
  if (depth > budget.maxDepth) throw new BoundaryFailure('INPUT_DEPTH_EXCEEDED');
  if (++budget.nodes > budget.maxNodes) throw new BoundaryFailure('INPUT_NODE_LIMIT');
  if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new BoundaryFailure('INPUT_NUMBER_INVALID');
    // Reject huge strings before allocating their escaped representation.
    if (typeof value === 'string' && bytes(value) > budget.maxBytes - budget.bytes) throw new BoundaryFailure('INPUT_TOO_LARGE');
    addBytes(budget, bytes(JSON.stringify(value)));
    return value;
  }
  if (typeof value !== 'object') throw new BoundaryFailure('INPUT_TYPE_INVALID');
  if (types.isProxy(value)) throw new BoundaryFailure('INPUT_PROXY_INVALID');
  if (budget.active.has(value)) throw new BoundaryFailure('INPUT_CYCLE');
  const array = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) throw new BoundaryFailure('INPUT_PROTOTYPE_INVALID');
  budget.active.add(value);
  try {
    const keys = Reflect.ownKeys(value);
    if (keys.length > budget.maxNodes + 1) throw new BoundaryFailure('INPUT_NODE_LIMIT');
    const output: Record<string, unknown> | unknown[] = array ? [] : Object.create(null) as Record<string, unknown>;
    const length = array ? Object.getOwnPropertyDescriptor(value, 'length')!.value as number : 0;
    if (array && length > budget.maxNodes) throw new BoundaryFailure('INPUT_NODE_LIMIT');
    addBytes(budget, 2);
    let entries = 0;
    for (const key of keys) {
      if (array && key === 'length') continue;
      if (typeof key !== 'string') throw new BoundaryFailure('INPUT_KEY_INVALID');
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !('value' in descriptor)) throw new BoundaryFailure('INPUT_ACCESSOR');
      if (!descriptor.enumerable) throw new BoundaryFailure('INPUT_PROPERTY_INVALID');
      if (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length)) throw new BoundaryFailure('INPUT_PROPERTY_INVALID');
      if (entries++) addBytes(budget, 1);
      if (!array) {
        if (bytes(key) > budget.maxBytes - budget.bytes) throw new BoundaryFailure('INPUT_TOO_LARGE');
        addBytes(budget, bytes(JSON.stringify(key)) + 1);
      }
      Object.defineProperty(output, key, { value: snapshot(descriptor.value, budget, depth + 1), enumerable: true, writable: true, configurable: true });
    }
    if (array && entries !== length) throw new BoundaryFailure('INPUT_SPARSE_ARRAY');
    return output;
  } finally { budget.active.delete(value); }
}

const canonical = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value as Record<string, unknown>).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
};
const digestOf = (value: unknown): string => sha256(canonical(value));
const allowed = (value: Record<string, unknown>, keys: readonly string[], path: string): PairFinding | null => {
  const allowedKeys = new Set(keys);
  const unknown = Object.keys(value).find(key => !allowedKeys.has(key));
  return unknown !== undefined ? { code: 'UNKNOWN_FIELD', path, message: 'unexpected field' } : null;
};

const blockedEvidence = (): InferenceEvidence => ({ ok: false, status: 'BLOCKED', code: 'REQUEST_UNAVAILABLE', elapsedMs: 0 });
const fixtureDigest = (fixture: ExactFixture): string | null => scoreExactFixture(fixture, blockedEvidence()).fixtureDigest;
const emptyRole = (role: CandidateRole): PairedRoleResult => ({
  role, status: 'NOT_RUN', runId: null, evaluation: null, provenance: null, scriptedEvidence: null, findings: []
});

function rejection(finding: PairFinding): PairedEvidence {
  const result: Omit<PairedEvidence, 'pairDigest'> = {
    schemaVersion: '1.0', kind: 'SYNTHETIC_PAIRED_EVIDENCE', pairId: null, status: 'REJECTED',
    requestDigest: null, asOf: null, origin: 'SYNTHETIC_TEST', from: emptyRole('FROM'), to: emptyRole('TO'),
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
  if (!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/$/.test(role.endpoint)) return { code: 'ENDPOINT_INVALID', path: `${path}.endpoint`, message: 'canonical loopback endpoint required' };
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
  const evidence = (e: InferenceEvidence | null): unknown => e?.ok ? { ...e, usage: {
    promptTokens: e.usage?.promptTokens ?? null, completionTokens: e.usage?.completionTokens ?? null, totalTokens: e.usage?.totalTokens ?? null
  } } : e;
  const evaluation = (e: EvaluationRecord | null): unknown => e ? { ...e, execution: evidence(e.execution) } : null;
  const role = (r: PairedRoleResult): unknown => ({ ...r, evaluation: evaluation(r.evaluation),
    provenance: r.provenance ? { ...r.provenance, evaluation: evaluation(r.provenance.evaluation) } : null,
    scriptedEvidence: evidence(r.scriptedEvidence) });
  return {
    schemaVersion: value.schemaVersion, kind: value.kind, pairId: value.pairId,
    status: value.status, requestDigest: value.requestDigest, asOf: value.asOf,
    origin: value.origin, from: role(value.from), to: role(value.to), interRoleGate: value.interRoleGate,
    findings: value.findings, trace: value.trace, replacementReady: false
  };
}
function withDigest(value: Omit<PairedEvidence, 'pairDigest'>): PairedEvidence {
  return { ...value, pairDigest: digestOf(pairDigestInput(value)) };
}

/** Deterministic digest of the request fields covered by the approval plan. */
export function createSyntheticRequestDigest(request: SyntheticPairRequest): string {
  // This helper also avoids caller getters; invalid data has a fixed non-authorising digest.
  let r: SyntheticPairRequest;
  try { r = snapshot(request, inputBudget()) as SyntheticPairRequest; }
  catch { return digestOf(null); }
  if (!isObject(r)) return digestOf(null);
  return digestOf({
    schemaVersion: r.schemaVersion ?? null, pairId: r.pairId ?? null, codeCommit: r.codeCommit ?? null,
    fixture: r.fixture ?? null, fixtureDigest: r.fixtureDigest ?? null, policy: r.policy ?? null,
    asOf: r.asOf ?? null, from: r.from ?? null, to: r.to ?? null
  });
}

/** Fixed evidence order preserves the existing provenance algorithm while removing caller
 * insertion order. The adapter contract represents absent usage counts by omitted keys. */
function normalizedEvidence(e: InferenceEvidence): InferenceEvidence {
  if (!e.ok) return { ok: false, status: 'BLOCKED', code: e.code, elapsedMs: e.elapsedMs };
  const usage: Extract<InferenceEvidence, { ok: true }>['usage'] = {};
  for (const key of ['promptTokens', 'completionTokens', 'totalTokens'] as const) {
    if (e.usage?.[key] !== undefined) usage[key] = e.usage[key];
  }
  return { ok: true, status: e.status, modelRequested: e.modelRequested, modelReturned: e.modelReturned,
    text: e.text, finishReason: e.finishReason, elapsedMs: e.elapsedMs, usage };
}

function recordRole(request: SyntheticPairRequest, config: SyntheticRoleConfig, script: unknown): PairedRoleResult {
  const finding = scriptFinding(script, `$.scriptedEvidence.${config.role === 'FROM' ? 'from' : 'to'}`, config);
  if (finding) return { ...emptyRole(config.role), status: 'REJECTED', runId: config.runId, findings: [finding] };
  const evidence = normalizedEvidence((script as SyntheticRoleScript).evidence);
  const evaluation = scoreExactFixture(request.fixture, evidence);
  const base = { role: config.role, runId: config.runId, evaluation, scriptedEvidence: structuredClone(evidence) };
  try {
    const result = createProvenanceRecord({ role: config.role, origin: 'SYNTHETIC_TEST', capturedAt: request.asOf,
      codeCommit: request.codeCommit, runtime: { adapter: 'lmstudio-smoke-v1', endpoint: config.endpoint,
        modelId: config.modelId, temperature: 0, timeoutMs: config.timeoutMs, maxOutputTokens: config.maxOutputTokens }, evaluation });
    if (result.ok && verifyProvenanceDigest(result.record) &&
        canonical(result.record.evaluation) === canonical(scoreExactFixture(request.fixture, evidence))) {
      return { ...base, status: 'RECORDED', provenance: result.record, findings: [] };
    }
    return { ...base, status: 'REJECTED', provenance: null,
      findings: [{ code: result.ok ? 'PROVENANCE_INVALID' : result.reason, path: `$.${config.role === 'FROM' ? 'from' : 'to'}`, message: 'provenance could not be packaged' }] };
  } catch {
    return { ...base, status: 'REJECTED', provenance: null,
      findings: [{ code: 'PROVENANCE_INVALID', path: `$.${config.role === 'FROM' ? 'from' : 'to'}`, message: 'provenance could not be packaged' }] };
  }
}

function evaluateSnapshot(request: SyntheticPairRequest, approvedSyntheticPlan: ApprovedSyntheticPlan, scriptedEvidence: SyntheticScriptedEvidence): PairedEvidence {
  const requestError = requestFinding(request);
  if (requestError) return rejection(requestError);
  const requestDigest = createSyntheticRequestDigest(request);
  const planError = planFinding(approvedSyntheticPlan, request, requestDigest);
  if (planError) return rejection(planError);
  if (!isObject(scriptedEvidence)) return rejection({ code: 'SCRIPT_INVALID', path: '$.scriptedEvidence', message: 'script envelope must be an object' });
  const scriptUnknown = allowed(scriptedEvidence, ['from', 'to', 'interRoleGate'], '$.scriptedEvidence');
  if (scriptUnknown) return rejection(scriptUnknown);
  if (!Object.hasOwn(scriptedEvidence, 'from') || !Object.hasOwn(scriptedEvidence, 'to')) return rejection({ code: 'SCRIPT_INVALID', path: '$.scriptedEvidence', message: 'both role outcomes required' });
  if (!['CONTINUE', 'INTEGRITY_STOP', 'AUTHORITY_STOP'].includes(scriptedEvidence.interRoleGate as string)) return rejection({ code: 'GATE_INVALID', path: '$.scriptedEvidence.interRoleGate', message: 'invalid inter-role gate' });
  const gate = scriptedEvidence.interRoleGate as InterRoleGate;
  const from = recordRole(request, request.from, scriptedEvidence.from);
  const trace: PairTrace[] = ['RECEIVED', 'ADMITTED'];
  if (from.evaluation) trace.push('FROM_RECORDED');
  let to = emptyRole('TO');
  let status: PairStatus = 'INCOMPLETE';
  const findings: PairFinding[] = [];
  if (from.status === 'REJECTED') {
    trace.push('STOPPED');
  } else if (gate !== 'CONTINUE') {
    trace.push('STOPPED');
    findings.push({ code: gate, path: '$.scriptedEvidence.interRoleGate', message: 'inter-role gate stopped TO consumption' });
  } else {
    to = recordRole(request, request.to, scriptedEvidence.to);
    if (to.evaluation) trace.push('TO_RECORDED');
    if (to.status === 'REJECTED') trace.push('STOPPED');
    else if (from.evaluation!.verdict !== 'INCONCLUSIVE' && to.evaluation!.verdict !== 'INCONCLUSIVE') status = 'COMPLETE';
  }
  const result: Omit<PairedEvidence, 'pairDigest'> = { schemaVersion: '1.0', kind: 'SYNTHETIC_PAIRED_EVIDENCE', pairId: request.pairId, status, requestDigest, asOf: request.asOf, origin: 'SYNTHETIC_TEST', from, to, interRoleGate: gate, findings: [...findings, ...from.findings, ...to.findings], trace, replacementReady: false };
  return withDigest(result);
}

export function runSyntheticPair(request: SyntheticPairRequest, approvedSyntheticPlan: ApprovedSyntheticPlan, scriptedEvidence: SyntheticScriptedEvidence): PairedEvidence {
  try {
    const budget = inputBudget(); // Four bytes account for [,,] around the three arguments.
    const r = snapshot(request, budget) as SyntheticPairRequest;
    const p = snapshot(approvedSyntheticPlan, budget) as ApprovedSyntheticPlan;
    const s = snapshot(scriptedEvidence, budget) as SyntheticScriptedEvidence;
    return evaluateSnapshot(r, p, s);
  } catch (error) {
    return rejection({ code: error instanceof BoundaryFailure ? error.code : 'INPUT_INVALID', path: '$', message: 'bounded plain data required' });
  }
}

function readChecksummedPair(value: unknown): PairedEvidence | null {
  try {
    // Output repeats validated evidence in evaluation/provenance; its bound is deliberately
    // separate from the 600 KiB aggregate admission limit.
    const v = snapshot(value, { ...inputBudget(), bytes: 0, maxBytes: 4 * 1024 * 1024, maxNodes: 2048, maxDepth: 16 }) as PairedEvidence;
    if (!v || v.schemaVersion !== '1.0' || v.kind !== 'SYNTHETIC_PAIRED_EVIDENCE' || v.origin !== 'SYNTHETIC_TEST' || v.replacementReady !== false || !['COMPLETE', 'INCOMPLETE', 'REJECTED'].includes(v.status)) return null;
    if (allowed(v as unknown as Record<string, unknown>, ['schemaVersion', 'kind', 'pairId', 'status', 'requestDigest', 'pairDigest', 'asOf', 'origin', 'from', 'to', 'interRoleGate', 'findings', 'trace', 'replacementReady'], '$')) return null;
    for (const [role, expected] of [[v.from, 'FROM'], [v.to, 'TO']] as const) {
      if (!role || role.role !== expected || !['NOT_RUN', 'REJECTED', 'RECORDED'].includes(role.status)) return null;
      if (allowed(role as unknown as Record<string, unknown>, ['role', 'status', 'runId', 'evaluation', 'provenance', 'scriptedEvidence', 'findings'], '$')) return null;
      if (role.status === 'NOT_RUN' && (role.runId !== null || role.evaluation !== null || role.provenance !== null || role.scriptedEvidence !== null)) return null;
      if (role.status === 'RECORDED' && (!role.provenance || !role.evaluation || !role.scriptedEvidence)) return null;
      if (role.provenance && (!verifyProvenanceDigest(role.provenance) || role.provenance.role !== expected || role.provenance.origin !== 'SYNTHETIC_TEST' || canonical(role.provenance.evaluation) !== canonical(role.evaluation))) return null;
      if (role.evaluation) {
        const e = role.evaluation;
        if (allowed(e as unknown as Record<string, unknown>, ['verdict', 'reason', 'fixtureId', 'fixtureVersion', 'fixtureDigest', 'oracleSourceRef', 'oracleApprovalRef', 'expectedText', 'observedText', 'execution', 'replacementReady'], '$')) return null;
        if (e.replacementReady !== false || canonical(e.execution) !== canonical(role.scriptedEvidence)) return null;
        const verdict = !e.execution?.ok ? 'INCONCLUSIVE' : e.execution.text === e.expectedText ? 'PASS' : 'FAIL';
        if (e.verdict !== verdict) return null;
        if (e.observedText !== (e.execution?.ok ? e.execution.text : null)) return null;
        if (e.reason !== (verdict === 'INCONCLUSIVE' ? 'EXECUTION_BLOCKED' : verdict === 'PASS' ? 'EXACT_MATCH' : 'ANSWER_MISMATCH')) return null;
      }
    }
    const { pairDigest, ...rest } = v;
    return pairDigest === digestOf(pairDigestInput(rest)) ? v : null;
  } catch { return null; }
}

/** Check the envelope and nested checksums. This alone cannot authenticate the fixture or plan. */
export function verifyPairedEvidenceDigest(value: unknown): boolean {
  return readChecksummedPair(value) !== null;
}

function readVerifiedSyntheticPair(
  value: unknown, request: SyntheticPairRequest, approvedSyntheticPlan: ApprovedSyntheticPlan
): PairedEvidence | null {
  try {
    const v = readChecksummedPair(value);
    if (!v) return null;
    const budget = inputBudget();
    const r = snapshot(request, budget) as SyntheticPairRequest;
    const p = snapshot(approvedSyntheticPlan, budget) as ApprovedSyntheticPlan;
    if (requestFinding(r) || planFinding(p, r, createSyntheticRequestDigest(r)) || v.status === 'REJECTED') return null;
    if (!['CONTINUE', 'INTEGRITY_STOP', 'AUTHORITY_STOP'].includes(v.interRoleGate!)) return null;
    if (v.requestDigest !== createSyntheticRequestDigest(r) || v.pairId !== r.pairId || v.asOf !== r.asOf) return null;
    for (const [role, config] of [[v.from, r.from], [v.to, r.to]] as const) {
      if (role.status !== 'NOT_RUN' && role.runId !== config.runId) return null;
      if (!Array.isArray(role.findings)) return null;
      if (role.status === 'REJECTED') {
        if (role.provenance !== null || role.findings.length !== 1) return null;
        // Malformed raw evidence is deliberately absent. Only schema-defined diagnostics
        // can be checked on readback; this does not attest the discarded payload.
        const key = config.role === 'FROM' ? 'from' : 'to';
        const path = `$.scriptedEvidence.${key}`;
        const errors: PairFinding[] = [
          { code: 'SCRIPT_INVALID', path, message: 'role script must be an object' },
          { code: 'UNKNOWN_FIELD', path, message: 'unexpected field' },
          { code: 'UNKNOWN_FIELD', path: `${path}.evidence`, message: 'unexpected field' },
          { code: 'ROLE_BINDING_MISMATCH', path, message: 'script is not bound to configured run' },
          { code: 'EVIDENCE_INVALID', path: `${path}.evidence`, message: 'successful scripted evidence is invalid' },
          { code: 'EVIDENCE_INVALID', path: `${path}.evidence`, message: 'blocked scripted evidence is invalid' },
          { code: 'EVIDENCE_INVALID', path: `${path}.evidence.usage`, message: 'usage is invalid' }
        ];
        if (role.evaluation) {
          errors.length = 0;
          for (const code of ['PROVENANCE_INVALID', 'EVALUATION_INVALID', 'MODEL_ID_MISMATCH']) errors.push({ code, path: `$.${key}`, message: 'provenance could not be packaged' });
        } else if (role.scriptedEvidence !== null) return null;
        if (!errors.some(error => canonical(error) === canonical(role.findings[0]))) return null;
      } else if (role.findings.length !== 0) return null;
      if (role.evaluation) {
        if (scriptFinding({ runId: role.runId, evidence: role.scriptedEvidence }, '$', config)) return null;
        if (canonical(role.evaluation) !== canonical(scoreExactFixture(r.fixture, normalizedEvidence(role.scriptedEvidence!)))) return null;
      }
      if (role.provenance) {
        const expected = createProvenanceRecord({ role: config.role, origin: 'SYNTHETIC_TEST', capturedAt: r.asOf, codeCommit: r.codeCommit,
          runtime: { adapter: 'lmstudio-smoke-v1', endpoint: config.endpoint, modelId: config.modelId, temperature: 0, timeoutMs: config.timeoutMs, maxOutputTokens: config.maxOutputTokens }, evaluation: role.evaluation! });
        if (!expected.ok || canonical(expected.record) !== canonical(role.provenance)) return null;
      }
    }
    const complete = v.from.status === 'RECORDED' && v.to.status === 'RECORDED' && v.from.evaluation!.verdict !== 'INCONCLUSIVE' && v.to.evaluation!.verdict !== 'INCONCLUSIVE';
    if (v.status !== (complete ? 'COMPLETE' : 'INCOMPLETE')) return null;
    if (v.interRoleGate !== 'CONTINUE' && v.to.status !== 'NOT_RUN') return null;
    if (v.from.status === 'REJECTED' && v.to.status !== 'NOT_RUN') return null;
    if (v.from.status === 'NOT_RUN' || (v.interRoleGate === 'CONTINUE' && v.from.status === 'RECORDED' && v.to.status === 'NOT_RUN')) return null;
    const findings: PairFinding[] = [];
    if (v.from.status !== 'REJECTED' && v.interRoleGate !== 'CONTINUE') findings.push({ code: v.interRoleGate!, path: '$.scriptedEvidence.interRoleGate', message: 'inter-role gate stopped TO consumption' });
    if (canonical(v.findings) !== canonical([...findings, ...v.from.findings, ...v.to.findings])) return null;
    const trace: PairTrace[] = ['RECEIVED', 'ADMITTED'];
    if (v.from.evaluation) trace.push('FROM_RECORDED');
    if (v.to.evaluation) trace.push('TO_RECORDED');
    if (v.from.status === 'REJECTED' || v.to.status === 'REJECTED' || v.interRoleGate !== 'CONTINUE') trace.push('STOPPED');
    return canonical(v.trace) === canonical(trace) ? v : null;
  } catch { return null; }
}

/** Verify stored evidence against caller-pinned inputs and scores recomputed from the pinned fixture. */
export function verifySyntheticPairEvidence(
  value: unknown, request: SyntheticPairRequest, approvedSyntheticPlan: ApprovedSyntheticPlan
): boolean {
  return readVerifiedSyntheticPair(value, request, approvedSyntheticPlan) !== null;
}

/** Return determinate synthetic outcomes only after verifying the stored evidence. */
export function readSyntheticPairForComparison(
  value: unknown, pinnedRequest: SyntheticPairRequest, pinnedPlan: ApprovedSyntheticPlan
): SyntheticPairComparisonReadback {
  const labels = { origin: 'SYNTHETIC_TEST', replacementReady: false } as const;
  const pair = readVerifiedSyntheticPair(value, pinnedRequest, pinnedPlan);
  if (!pair) return { ...labels, ok: false, reason: 'EVIDENCE_INVALID' };

  const fromVerdict = pair.from.evaluation?.verdict;
  const toVerdict = pair.to.evaluation?.verdict;
  if (pair.status !== 'COMPLETE' || !fromVerdict || !toVerdict ||
      fromVerdict === 'INCONCLUSIVE' || toVerdict === 'INCONCLUSIVE') {
    return { ...labels, ok: false, reason: 'PAIR_INCOMPLETE' };
  }

  return { ...labels, ok: true, pairDigest: pair.pairDigest, fromVerdict, toVerdict };
}

/** Describe one planned pair only after checking the external digest and bindings. */
export function reportSyntheticPair(value: unknown, request: SyntheticPairRequest,
  plan: ApprovedSyntheticPlan, trustedDigest: string, options?: { classifyBlockedExclusions: boolean }) {
  const pair = readVerifiedSyntheticPair(value, request, plan);
  if (!pair) return { ok: false, code: 'EVIDENCE_INVALID' } as const;
  if (pair.pairDigest !== trustedDigest) return { ok: false, code: 'DIGEST_MISMATCH' } as const;

  const exclusions = [pair.from, pair.to].flatMap(role => {
    if (role.status !== 'RECORDED') return [{ role: role.role, reason: String(role.status) }];
    if (role.evaluation?.verdict === 'INCONCLUSIVE') {
      let reason = 'INCONCLUSIVE';
      const execution = role.evaluation.execution;
      if (options?.classifyBlockedExclusions && execution?.ok === false) {
        if (execution.code === 'REQUEST_TIMEOUT') reason = 'TIMEOUT';
        if (execution.code === 'IMAGE_BLOCKED') reason = 'BLOCKED_IMAGE';
      }
      return [{ role: role.role, reason }];
    }
    return [];
  });
  const matched = pair.status === 'COMPLETE';
  const from = matched ? Number(pair.from.evaluation?.verdict === 'PASS') * 100 : null;
  const to = matched ? Number(pair.to.evaluation?.verdict === 'PASS') * 100 : null;
  return { ok: matched, ...(matched ? {} : { code: 'PAIR_INCOMPLETE' as const }),
    planned: 1, matched: Number(matched), exclusions,
    fromPassPercent: from, toPassPercent: to,
    deltaPercentagePoints: from === null || to === null ? null : to - from } as const;
}
