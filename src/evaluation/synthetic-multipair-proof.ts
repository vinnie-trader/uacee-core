/** Trusted manifest, receipts and exclusion declarations arrive independently of retained pairs. */
import { createHash } from 'node:crypto';
import {
  reportSyntheticPair,
  runSyntheticPair,
  type ApprovedSyntheticPlan,
  type SyntheticPairRequest,
  type SyntheticRoleConfig,
} from './paired-evaluator.js';

type Binding = { request: SyntheticPairRequest; plan: ApprovedSyntheticPlan };
export type ComparisonManifest = {
  schemaVersion: 'proof-1';
  comparisonId: string;
  fixtureSetId: string;
  fixtureSetRevision: string;
  slots: readonly Binding[];
};
export type SyntheticPairSubmission = { pairId: string; evidence: unknown };
const exclusionReasons = [
  'BLOCKED_IMAGE', 'TIMEOUT', 'UNVERIFIED_INPUT', 'MISSING_RECEIPT', 'AMBIGUOUS_ATTEMPT',
] as const;
export type SyntheticExclusionReason = typeof exclusionReasons[number];
type FailureCode = 'MANIFEST_INVALID' | 'RECEIPT_INVALID' | 'DUPLICATE_PAIR' |
  'UNKNOWN_PAIR' | 'RECEIPT_MISSING' | 'EVIDENCE_INVALID' | 'DIGEST_MISMATCH' |
  'EXCLUSION_INVALID' | 'EXCLUSION_CONFLICT';
type SlotProof = { pairId: string; fixtureId: string; fixtureVersion: string; fixtureDigest: string } & (
  | { state: 'MISSING'; reason: 'MISSING_RECEIPT' | 'MISSING_EVIDENCE' }
  | { state: 'DECLARED_EXCLUSION'; reason: SyntheticExclusionReason }
  | { state: 'VERIFIED_INCOMPLETE'; exclusions: { role: 'FROM' | 'TO'; reason: string }[] }
  | { state: 'MATCHED'; fromPassed: boolean; toPassed: boolean }
);

const maxSlots = 64;
const labels = { origin: 'SYNTHETIC_TEST', replacementReady: false } as const;
const fail = (code: FailureCode) => ({ ...labels, ok: false, code } as const);
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(value);
const isDigest = (value: unknown) => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value);
const isExclusionReason = (value: string): value is SyntheticExclusionReason =>
  exclusionReasons.some(reason => value === reason);

function isSubmission(row: unknown): row is SyntheticPairSubmission {
  if (!row || Array.isArray(row) || typeof row !== 'object') return false;
  return Object.keys(row).length === 2 && Object.hasOwn(row, 'pairId') &&
    typeof (row as { pairId: unknown }).pairId === 'string' && Object.hasOwn(row, 'evidence');
}

/** Pins exact UTF-8 manifest text, including fixture order, requests and plans. Not a signature. */
export function manifestDigest(json: string) {
  return 'sha256:' + createHash('sha256').update(json, 'utf8').digest('hex');
}

function config(config: SyntheticRoleConfig) {
  return [config.role, config.modelId, config.endpoint, config.temperature,
    config.timeoutMs, config.maxOutputTokens];
}

function loadManifest(json: string, pin: string): ComparisonManifest | null {
  if (typeof json !== 'string' || json.length > 512 * 1024 || Buffer.byteLength(json, 'utf8') > 512 * 1024 ||
      !isDigest(pin) || manifestDigest(json) !== pin) return null;
  try {
    const m = JSON.parse(json) as ComparisonManifest;
    if (Object.keys(m).length !== 5 || m.schemaVersion !== 'proof-1' ||
        !identifier(m.comparisonId) || !identifier(m.fixtureSetId) ||
        !identifier(m.fixtureSetRevision) || !Array.isArray(m.slots) || !m.slots.length || m.slots.length > maxSlots) return null;
    const pairIds = new Set<string>(), fixtureIds = new Set<string>(), roleRuns = new Set<string>();
    const baseline = m.slots[0].request;
    const signature = (r: SyntheticPairRequest) => JSON.stringify([r.codeCommit, r.policy, config(r.from), config(r.to)]);
    const comparison = signature(baseline);
    for (const slot of m.slots) {
      const { request, plan } = slot;
      if (Object.keys(slot).length !== 2 || !identifier(request.pairId) || !identifier(request.fixture.fixtureId) ||
          !identifier(request.fixture.fixtureVersion) || signature(request) !== comparison ||
          pairIds.has(request.pairId) || fixtureIds.has(request.fixture.fixtureId) ||
          request.from.runId === request.to.runId || roleRuns.has(request.from.runId) || roleRuns.has(request.to.runId)) return null;
      // Reuse the real request/plan validation even when retained evidence is absent.
      // This deterministic probe makes no adapter call and is never admitted or counted.
      const probe = runSyntheticPair(request, plan, {
        from: { runId: request.from.runId, evidence: { ok: false, status: 'BLOCKED', code: 'REQUEST_TIMEOUT', elapsedMs: 0 } },
        to: { runId: request.to.runId, evidence: { ok: false, status: 'BLOCKED', code: 'REQUEST_TIMEOUT', elapsedMs: 0 } },
        interRoleGate: 'CONTINUE',
      });
      if (probe.status !== 'INCOMPLETE') return null;
      pairIds.add(request.pairId);
      fixtureIds.add(request.fixture.fixtureId);
      roleRuns.add(request.from.runId);
      roleRuns.add(request.to.runId);
    }
    return m;
  } catch {
    return null;
  }
}

/**
 * The caller supplies JSON-decoded pair envelopes and independently retained
 * manifest pin, receipts and exclusion declarations.
 */
export function reportSyntheticMultiPair(manifestJson: string, trustedManifestDigest: string,
  trustedReceipts: ReadonlyMap<string, string>, evidence: unknown,
  trustedExclusions: ReadonlyMap<string, string> = new Map()) {
  const m = loadManifest(manifestJson, trustedManifestDigest);
  if (!m) return fail('MANIFEST_INVALID');
  const known = new Set(m.slots.map(({request}) => request.pairId));
  if (trustedReceipts.size > m.slots.length) return fail('RECEIPT_INVALID');
  for (const [id, digest] of trustedReceipts) {
    if (!known.has(id) || !isDigest(digest)) return fail('RECEIPT_INVALID');
  }
  if (trustedExclusions.size > m.slots.length) return fail('EXCLUSION_INVALID');
  const exclusions = new Map<string, SyntheticExclusionReason>();
  for (const [id, reason] of trustedExclusions) {
    if (!known.has(id) || !isExclusionReason(reason)) return fail('EXCLUSION_INVALID');
    if (trustedReceipts.has(id)) return fail('EXCLUSION_CONFLICT');
    exclusions.set(id, reason);
  }
  if (!Array.isArray(evidence) || evidence.length > maxSlots) return fail('EVIDENCE_INVALID');
  const submitted = new Map<string, unknown>();
  for (const row of evidence) {
    if (!isSubmission(row)) return fail('EVIDENCE_INVALID');
    if (!known.has(row.pairId)) return fail('UNKNOWN_PAIR');
    if (submitted.has(row.pairId)) return fail('DUPLICATE_PAIR');
    submitted.set(row.pairId, row.evidence);
  }
  for (const pairId of submitted.keys()) {
    if (exclusions.has(pairId)) return fail('EXCLUSION_CONFLICT');
    if (!trustedReceipts.has(pairId)) return fail('RECEIPT_MISSING');
  }
  let matched = 0, incomplete = 0, missing = 0, declaredExclusions = 0;
  const outcomes = { bothPass: 0, fromOnlyPass: 0, toOnlyPass: 0, neitherPass: 0 };
  const slots: SlotProof[] = [];
  for (const { request, plan } of m.slots) {
    const { pairId, fixtureDigest, fixture: { fixtureId, fixtureVersion } } = request;
    const info = { pairId, fixtureId, fixtureVersion, fixtureDigest };
    const declaredReason = exclusions.get(pairId);
    if (declaredReason) {
      declaredExclusions++;
      slots.push({ ...info, state: 'DECLARED_EXCLUSION', reason: declaredReason });
      continue;
    }
    if (!submitted.has(pairId)) {
      missing++;
      slots.push({ ...info, state: 'MISSING',
        reason: trustedReceipts.has(pairId) ? 'MISSING_EVIDENCE' : 'MISSING_RECEIPT' });
      continue;
    }
    const result = reportSyntheticPair(submitted.get(pairId), request, plan, trustedReceipts.get(pairId)!,
      { classifyBlockedExclusions: true });
    if (!('planned' in result)) return fail(result.code);
    if (result.matched === 0) {
      incomplete++;
      slots.push({ ...info, state: 'VERIFIED_INCOMPLETE' as const, exclusions: result.exclusions });
      continue;
    }
    if ((result.fromPassPercent !== 0 && result.fromPassPercent !== 100) ||
        (result.toPassPercent !== 0 && result.toPassPercent !== 100)) return fail('EVIDENCE_INVALID');
    matched++;
    const fromPassedPair = result.fromPassPercent === 100;
    const toPassedPair = result.toPassPercent === 100;
    if (fromPassedPair && toPassedPair) outcomes.bothPass++;
    else if (fromPassedPair) outcomes.fromOnlyPass++;
    else if (toPassedPair) outcomes.toOnlyPass++;
    else outcomes.neitherPass++;
    slots.push({ ...info, state: 'MATCHED' as const, fromPassed: fromPassedPair, toPassed: toPassedPair });
  }
  const fromPassed = outcomes.bothPass + outcomes.fromOnlyPass;
  const toPassed = outcomes.bothPass + outcomes.toOnlyPass;
  return {
    ...labels, ok: true as const, comparisonId: m.comparisonId, fixtureSetId: m.fixtureSetId,
    fixtureSetRevision: m.fixtureSetRevision, manifestDigest: trustedManifestDigest,
    planned: m.slots.length, matched, excluded: m.slots.length - matched,
    incomplete, missing, declaredExclusions, completeCoverage: matched === m.slots.length, outcomes,
    matchedOnly: matched === 0 ? null : {
      denominator: matched, fromPassed, toPassed,
      fromPassPercent: fromPassed * 100 / matched, toPassPercent: toPassed * 100 / matched,
      deltaPercentagePoints: (toPassed - fromPassed) * 100 / matched,
    },
    slots,
  };
}
