import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  createSyntheticRequestDigest,
  readSyntheticPairForComparison,
  runSyntheticPair,
  verifyPairedEvidenceDigest,
  verifySyntheticPairEvidence,
  type PairedEvidence,
  type ApprovedSyntheticPlan,
  type SyntheticPairRequest,
  type SyntheticScriptedEvidence
} from '../src/evaluation/paired-evaluator.js';
import { scoreExactFixture, type ExactFixture } from '../src/evaluation/exact-evaluator.js';
import { createProvenanceRecord, verifyProvenanceDigest } from '../src/evaluation/evidence-provenance.js';

const fixture: ExactFixture = {
  schemaVersion: '1.0', fixtureId: 'SYN-PAIR-001', fixtureVersion: 'v1', taskType: 'exact-text',
  prompt: 'Reply with exactly OK', expectedText: 'OK',
  oracle: { sourceRef: 'synthetic-fixture:SYN-PAIR-001/v1', approvedBy: 'founder', approvalRef: 'SCRUM-40/comment/10039' }
};
const blocked = { ok: false as const, status: 'BLOCKED' as const, code: 'REQUEST_UNAVAILABLE', elapsedMs: 0 };
const success = (text: string) => ({ ok: true as const, status: 'SMOKE_COMPLETED_NOT_EVALUATED' as const,
  modelRequested: 'synthetic-model', modelReturned: 'synthetic-model', finishReason: 'stop' as const,
  text, elapsedMs: 12, usage: { promptTokens: 4, completionTokens: 1, totalTokens: 5 } });
const digest = scoreExactFixture(fixture, blocked).fixtureDigest!;
const request = (): SyntheticPairRequest => ({
  schemaVersion: '1.0', pairId: 'pair-001', codeCommit: '82cc8c9417270d38ff23a1b850528ac3f60d0f44',
  fixture, fixtureDigest: digest, policy: 'strict-exact-v1', asOf: '2026-11-24T12:00:00.000Z',
  from: { role: 'FROM', runId: 'from-run-001', modelId: 'synthetic-model', endpoint: 'http://127.0.0.1:1234/', temperature: 0, timeoutMs: 60000, maxOutputTokens: 256 },
  to: { role: 'TO', runId: 'to-run-001', modelId: 'synthetic-model', endpoint: 'http://127.0.0.1:1234/', temperature: 0, timeoutMs: 60000, maxOutputTokens: 256 }
});
const plan = (r: SyntheticPairRequest): ApprovedSyntheticPlan => {
  const requestDigest = createSyntheticRequestDigest(r);
  return { schemaVersion: '1.0', requestDigest, origin: 'SYNTHETIC_TEST',
    fixtureApprovalRef: fixture.oracle.approvalRef, oracleApprovalRef: fixture.oracle.approvalRef,
    reviewer: 'founder', validFrom: '2026-11-24T00:00:00.000Z', expiresAt: '2026-11-25T00:00:00.000Z',
    from: { role: 'FROM', permission: 'RUN_SYNTHETIC', requestDigest },
    to: { role: 'TO', permission: 'RUN_SYNTHETIC', requestDigest } };
};
const script = (from: ReturnType<typeof success> | typeof blocked = success('OK'), to: ReturnType<typeof success> | typeof blocked = success('OK'), interRoleGate: SyntheticScriptedEvidence['interRoleGate'] = 'CONTINUE'): SyntheticScriptedEvidence => ({
  from: { runId: 'from-run-001', evidence: from }, to: { runId: 'to-run-001', evidence: to }, interRoleGate
});
const run = (r = request(), s = script()) => runSyntheticPair(r, plan(r), s);

test('PE01 valid pair records PASS/PASS and never replacement-ready', () => {
  const r = run();
  assert.equal(r.status, 'COMPLETE'); assert.equal(r.from.evaluation?.verdict, 'PASS'); assert.equal(r.to.evaluation?.verdict, 'PASS');
  assert.equal(r.replacementReady, false); assert.equal(r.origin, 'SYNTHETIC_TEST'); assert.ok(verifyPairedEvidenceDigest(r));
});
test('PE02–PE04 preserve strict answers and blocked outcomes', () => {
  for (const [text, verdict] of [['ok', 'FAIL'], [' OK', 'FAIL'], ['NO', 'FAIL']] as const) {
    const r = run(request(), script(success('OK'), success(text))); assert.equal(r.status, 'COMPLETE'); assert.equal(r.to.evaluation?.verdict, verdict); assert.equal(r.to.evaluation?.observedText, text);
  }
  const timeout = run(request(), script(success('OK'), { ...blocked, code: 'REQUEST_TIMEOUT' }));
  assert.equal(timeout.status, 'INCOMPLETE'); assert.equal(timeout.to.evaluation?.verdict, 'INCONCLUSIVE'); assert.equal(timeout.to.evaluation?.execution?.ok, false);
});
test('PE05–PE10 reject authority, integrity, identity and malformed runtime input before consumption', () => {
  const r = request();
  const missingPermission = plan(r); missingPermission.to = { ...missingPermission.to, permission: 'RUN_SYNTHETIC', requestDigest: 'sha256:' + '0'.repeat(64) };
  const denied = runSyntheticPair(r, missingPermission, script()); assert.equal(denied.status, 'REJECTED'); assert.deepEqual(denied.trace, ['RECEIVED']);
  const altered = { ...r, fixture: { ...fixture, expectedText: 'YES' } } as SyntheticPairRequest;
  assert.equal(runSyntheticPair(altered, plan(altered), script()).status, 'REJECTED');
  const duplicate = { ...r, to: { ...r.to, runId: r.from.runId } } as SyntheticPairRequest;
  assert.equal(runSyntheticPair(duplicate, plan(duplicate), script()).status, 'REJECTED');
  const expired = plan(r); expired.expiresAt = '2026-11-24T12:00:00.000Z'; assert.equal(runSyntheticPair(r, expired, script()).status, 'REJECTED');
  const malformed = { ...r, from: { ...r.from, endpoint: 'https://example.com/' } } as SyntheticPairRequest; assert.equal(runSyntheticPair(malformed, plan(malformed), script()).status, 'REJECTED');
  const wrongModel = script(success('YES')); const wrong = { ...wrongModel, from: { ...wrongModel.from, evidence: { ...success('OK'), modelReturned: 'other' } } } as SyntheticScriptedEvidence;
  const mismatch = runSyntheticPair(r, plan(r), wrong);
  assert.equal(mismatch.status, 'INCOMPLETE'); assert.equal(mismatch.from.status, 'REJECTED'); assert.equal(mismatch.to.status, 'NOT_RUN');
  assert.equal(mismatch.from.evaluation, null); assert.equal(mismatch.to.provenance, null);
});
test('PE11 recomputes and verifies pair integrity; PE12 does not mutate caller data', () => {
  const r = request(); const s = script(); const result = runSyntheticPair(r, plan(r), s); assert.equal(verifyPairedEvidenceDigest(result), true);
  result.to.evaluation!.observedText = 'tampered'; assert.equal(verifyPairedEvidenceDigest(result), false);
  assert.equal(s.to.evidence.ok, true); if (s.to.evidence.ok) assert.equal(s.to.evidence.text, 'OK');
});
test('PE13 deterministic identical inputs produce identical pair digests', () => {
  const a = run(); const b = run(); assert.equal(a.pairDigest, b.pairDigest);
  const changed = request(); changed.to = { ...changed.to, maxOutputTokens: 128 }; assert.notEqual(a.pairDigest, run(changed).pairDigest);
});
test('PE14 invalid provenance is retained as a bounded rejection, not a false result', () => {
  const r = request(); const invalid = { ...r, fixture: { ...fixture, oracle: { ...fixture.oracle, approvalRef: '' } }, fixtureDigest: 'sha256:' + '0'.repeat(64) } as SyntheticPairRequest;
  const result = runSyntheticPair(invalid, plan(invalid), script()); assert.equal(result.status, 'REJECTED'); assert.equal(result.from.provenance, null);
});
test('PE15 all stop gates preserve FROM and do not consume TO', () => {
  for (const gate of ['INTEGRITY_STOP', 'AUTHORITY_STOP'] as const) {
    const r = run(request(), script(success('OK'), success('OK'), gate)); assert.equal(r.status, 'INCOMPLETE'); assert.equal(r.from.status, 'RECORDED'); assert.equal(r.to.status, 'NOT_RUN'); assert.deepEqual(r.trace, ['RECEIVED', 'ADMITTED', 'FROM_RECORDED', 'STOPPED']);
  }
});
test('PE16 synthetic elapsed/token metadata is retained without comparative claims', () => {
  const r = run(); assert.equal(r.from.provenance?.origin, 'SYNTHETIC_TEST'); assert.equal(r.from.provenance?.runtime.maxOutputTokens, 256); assert.equal(r.replacementReady, false);
});
test('PE17 rejects unknown keys, cycles, object accessors and oversized strings', () => {
  const r = request(); const malformed = { ...r, unexpected: true } as SyntheticPairRequest; const result = runSyntheticPair(malformed, plan(malformed), script()); assert.equal(result.status, 'REJECTED');
  const fixtureKey = { ...r, fixture: { ...fixture, unexpected: true } } as SyntheticPairRequest;
  assert.equal(runSyntheticPair(fixtureKey, plan(r), script()).status, 'REJECTED');
  const cyclic = request() as SyntheticPairRequest & { cycle?: unknown }; cyclic.cycle = cyclic;
  assert.equal(runSyntheticPair(cyclic, plan(r), script()).status, 'REJECTED');
  const accessor = request() as SyntheticPairRequest;
  Object.defineProperty(accessor, 'accessor', { get: () => true, enumerable: true });
  assert.equal(runSyntheticPair(accessor, plan(r), script()).status, 'REJECTED');
  const oversized = { ...r, fixture: { ...fixture, prompt: 'x'.repeat(614401) } } as SyntheticPairRequest;
  assert.equal(runSyntheticPair(oversized, plan(r), script()).status, 'REJECTED');
});
test('approved fixture maps the required truth-table values', () => {
  assert.equal(run(request(), script(success('OK'), success('OK'))).to.evaluation?.verdict, 'PASS');
  for (const value of ['ok', ' OK', 'NO']) assert.equal(run(request(), script(success('OK'), success(value))).to.evaluation?.verdict, 'FAIL');
  assert.equal(run(request(), script(success('OK'), { ...blocked, code: 'REQUEST_TIMEOUT' })).to.evaluation?.verdict, 'INCONCLUSIVE');
  assert.equal(run(request(), script(success('OK'), { ...blocked, code: 'REQUEST_UNAVAILABLE' })).to.evaluation?.verdict, 'INCONCLUSIVE');
});

test('IA-01 rejects throwing identity accessors without executing them', () => {
  const r = request(); const p = plan(r); let calls = 0;
  Object.defineProperty(r, 'pairId', { enumerable: true, get() { calls++; throw new Error('PRIVATE'); } });
  const result = runSyntheticPair(r, p, script());
  assert.equal(result.status, 'REJECTED'); assert.equal(calls, 0);
});
test('IA-01 rejects array and hidden accessors without executing them', () => {
  let calls = 0; const array: unknown[] = [];
  Object.defineProperty(array, '0', { enumerable: true, get() { calls++; return true; } });
  const r = request();
  runSyntheticPair({ ...r, extra: array } as SyntheticPairRequest, plan(r), script());
  assert.equal(calls, 0);
  Object.defineProperty(r, 'pairId', { enumerable: false, get() { calls++; return 'hidden'; } });
  assert.equal(runSyntheticPair(r, plan(request()), script()).status, 'REJECTED');
  assert.equal(calls, 0);
});
test('IA-02 malformed TO preserves FROM and is ignored by either stop gate', () => {
  for (const gate of ['CONTINUE', 'INTEGRITY_STOP', 'AUTHORITY_STOP'] as const) {
    const r = request(); const s = script(); s.interRoleGate = gate;
    if (s.to.evidence.ok) s.to.evidence.modelReturned = 'wrong';
    const result = runSyntheticPair(r, plan(r), s);
    assert.equal(result.status, 'INCOMPLETE'); assert.equal(result.from.status, 'RECORDED');
    assert.equal(result.from.evaluation?.verdict, 'PASS');
    assert.equal(result.to.status, gate === 'CONTINUE' ? 'REJECTED' : 'NOT_RUN');
    assert.equal(result.to.evaluation, null); assert.equal(result.to.provenance, null);
    assert.deepEqual(result.trace, ['RECEIVED', 'ADMITTED', 'FROM_RECORDED', 'STOPPED']);
  }
});
const reverseKeys = (value: unknown): unknown => value === null || typeof value !== 'object' ? value :
  Array.isArray(value) ? value.map(reverseKeys) : Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reverseKeys(v)]));
test('IA-03 canonical digests ignore insertion order through nested evidence and usage', () => {
  const r = request(); const s = script(); const a = runSyntheticPair(r, plan(r), s);
  const b = runSyntheticPair(reverseKeys(r) as SyntheticPairRequest, reverseKeys(plan(r)) as ApprovedSyntheticPlan, reverseKeys(s) as SyntheticScriptedEvidence);
  assert.equal(a.requestDigest, b.requestDigest);
  assert.equal(a.from.provenance?.recordDigest, b.from.provenance?.recordDigest);
  assert.equal(a.pairDigest, b.pairDigest);
});
test('IA-04 enforces escaped serialized bytes and aggregate input budget', () => {
  const r = request(); const s = script(success('\u0001'.repeat(110000)));
  assert.ok(Buffer.byteLength(JSON.stringify([r, plan(r), s])) > 614400);
  const result = runSyntheticPair(r, plan(r), s);
  assert.equal(result.status, 'REJECTED'); assert.equal(result.findings[0].code, 'INPUT_TOO_LARGE');
});
test('IA-05 diagnostics never reflect unknown keys or malformed identity', () => {
  const r = request();
  const result = runSyntheticPair({ ...r, pairId: 'PRIVATE_SENTINEL', PRIVATE_SENTINEL: true } as SyntheticPairRequest, plan(r), script());
  assert.equal(result.status, 'REJECTED'); assert.equal(JSON.stringify(result).includes('PRIVATE_SENTINEL'), false);
});
const canonicalTest = (v: unknown): string => v === null || typeof v !== 'object' ? JSON.stringify(v) :
  Array.isArray(v) ? `[${v.map(canonicalTest).join(',')}]` : `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonicalTest((v as Record<string, unknown>)[k])}`).join(',')}}`;
// Independent implementation of the approved projection, including optional usage nulls.
const rehash = (v: PairedEvidence): void => {
  const { pairDigest: ignored, ...rest } = v;
  const json = JSON.parse(JSON.stringify(rest, (key, value: unknown) => key === 'usage' ? {
    promptTokens: (value as Record<string, unknown>)?.promptTokens ?? null,
    completionTokens: (value as Record<string, unknown>)?.completionTokens ?? null,
    totalTokens: (value as Record<string, unknown>)?.totalTokens ?? null
  } : value)) as unknown;
  v.pairDigest = 'sha256:' + createHash('sha256').update(canonicalTest(json)).digest('hex');
};
test('IA-06 outer checksum cannot admit an invalid nested provenance digest', () => {
  const result = run(); result.from.provenance!.recordDigest = 'sha256:' + '0'.repeat(64);
  rehash(result);
  assert.equal(verifyPairedEvidenceDigest(result), false);
});
test('IA-07 shared acyclic evidence is accepted while actual cycles reject', () => {
  const s = script(); s.to.evidence = s.from.evidence;
  assert.equal(run(request(), s).status, 'COMPLETE');
  const r = request(); const cyclic = { ...r } as SyntheticPairRequest & { cycle?: unknown }; cyclic.cycle = cyclic;
  assert.equal(runSyntheticPair(cyclic, plan(r), script()).status, 'REJECTED');
});

test('PE03/04/08 ordinary FROM blocked outcomes retain codes and continue TO', () => {
  for (const code of ['REQUEST_TIMEOUT', 'REQUEST_UNAVAILABLE', 'INCOMPLETE_GENERATION', 'COMPLETION_INVALID']) {
    const result = run(request(), script({ ...blocked, code }));
    assert.equal(result.status, 'INCOMPLETE'); assert.equal(result.from.evaluation?.verdict, 'INCONCLUSIVE');
    assert.deepEqual(result.from.evaluation?.execution, { ...blocked, code });
    assert.equal(result.to.evaluation?.verdict, 'PASS'); assert.equal(result.replacementReady, false);
  }
});
test('PE02 approved exact truth table includes newline and unnormalised whitespace', () => {
  for (const text of [' OK', 'OK ', 'OK\n', 'ok', 'NO']) {
    const v = run(request(), script(success('OK'), success(text)));
    assert.equal(v.to.evaluation?.verdict, 'FAIL'); assert.equal(v.to.evaluation?.observedText, text);
  }
});
test('PE05 both permissions and every authority time boundary are enforced before consumption', () => {
  const r = request();
  for (const key of ['from', 'to'] as const) {
    const p = plan(r); delete (p as Partial<ApprovedSyntheticPlan>)[key];
    const v = runSyntheticPair(r, p, script()); assert.equal(v.status, 'REJECTED'); assert.deepEqual(v.trace, ['RECEIVED']);
  }
  for (const [start, end, expected] of [
    [r.asOf, '2026-11-25T00:00:00.000Z', 'COMPLETE'],
    ['2026-11-24T12:00:00.001Z', '2026-11-25T00:00:00.000Z', 'REJECTED'],
    ['2026-11-24T00:00:00.000Z', r.asOf, 'REJECTED'],
    [r.asOf, r.asOf, 'REJECTED'],
    ['2026-11-25T00:00:00.000Z', r.asOf, 'REJECTED']
  ]) {
    const p = plan(r); p.validFrom = start; p.expiresAt = end;
    assert.equal(runSyntheticPair(r, p, script()).status, expected);
  }
});
test('PE06 stale oracle/fixture and PE10 non-synthetic origins reject admission', () => {
  for (const change of ['expectedText', 'approvalRef'] as const) {
    const r = structuredClone(request());
    if (change === 'expectedText') r.fixture.expectedText = 'NO'; else r.fixture.oracle.approvalRef = 'other';
    const v = runSyntheticPair(r, plan(r), script()); assert.equal(v.status, 'REJECTED'); assert.equal(v.findings[0].code, 'FIXTURE_DIGEST_MISMATCH');
  }
  for (const origin of ['OPERATOR_REPORTED_LIVE', 'UNKNOWN']) {
    const r = request(); const p = { ...plan(r), origin } as ApprovedSyntheticPlan;
    assert.equal(runSyntheticPair(r, p, script()).status, 'REJECTED');
  }
});
test('PE09 invalid role identities, commit, time, ports and runtime limits reject', () => {
  const variants: SyntheticPairRequest[] = [];
  for (const codeCommit of ['short', 'A'.repeat(40)]) variants.push({ ...request(), codeCommit });
  for (const asOf of ['2026-11-24T12:00:00Z', '2026-02-30T12:00:00.000Z']) variants.push({ ...request(), asOf });
  for (const endpoint of ['http://127.0.0.1:0/', 'http://127.0.0.1:65536/', 'http://127.0.0.1:01234/']) {
    const r = request(); r.from = { ...r.from, endpoint }; variants.push(r);
  }
  for (const timeoutMs of [0, 60001, 1.5]) { const r = request(); r.to = { ...r.to, timeoutMs }; variants.push(r); }
  for (const maxOutputTokens of [0, 257]) { const r = request(); r.to = { ...r.to, maxOutputTokens }; variants.push(r); }
  const duplicateRole = request(); duplicateRole.to = { ...duplicateRole.to, role: 'FROM' }; variants.push(duplicateRole);
  for (const r of variants) assert.equal(runSyntheticPair(r, plan(r), script()).status, 'REJECTED');
});
test('PE12 caller mutations cannot change any retained original evidence', () => {
  const r = structuredClone(request()); const p = plan(r); const s = script();
  const v = runSyntheticPair(r, p, s); const original = structuredClone(v);
  r.fixture.expectedText = 'CHANGED'; r.from.modelId = 'CHANGED'; p.reviewer = 'CHANGED';
  if (s.from.evidence.ok) { s.from.evidence.text = 'CHANGED'; s.from.evidence.usage.totalTokens = 999; }
  assert.deepEqual(v, original); assert.ok(verifyPairedEvidenceDigest(v));
  v.from.provenance!.runtime.modelId = 'CHANGED'; assert.equal(verifyPairedEvidenceDigest(v), false);
});
test('PE11 pinned readback rejects checksum-consistent fixture, score, role and trace tampering', () => {
  const r = request(); const p = plan(r); const original = runSyntheticPair(r, p, script());
  assert.ok(verifySyntheticPairEvidence(original, r, p));
  const forged = structuredClone(original);
  forged.from.evaluation!.expectedText = 'NO'; forged.from.evaluation!.verdict = 'FAIL'; forged.from.evaluation!.reason = 'ANSWER_MISMATCH';
  const previous = forged.from.provenance!;
  const packaged = createProvenanceRecord({ ...previous, evaluation: forged.from.evaluation! });
  assert.equal(packaged.ok, true); if (!packaged.ok) return;
  forged.from.provenance = packaged.record; rehash(forged);
  assert.ok(verifyPairedEvidenceDigest(forged)); // Checksum consistency cannot establish the approved oracle.
  assert.equal(verifySyntheticPairEvidence(forged, r, p), false);
  for (const mutate of [
    (v: PairedEvidence) => { v.trace.reverse(); },
    (v: PairedEvidence) => { v.to.runId = v.from.runId; },
    (v: PairedEvidence) => { v.interRoleGate = 'AUTHORITY_STOP'; },
    (v: PairedEvidence) => { v.status = 'INCOMPLETE'; },
    (v: PairedEvidence) => { v.findings.push({ code: 'PRIVATE', path: '$', message: 'PRIVATE' }); }
  ]) { const v = structuredClone(original); mutate(v); rehash(v); assert.equal(verifySyntheticPairEvidence(v, r, p), false); }
  const different = structuredClone(r); different.fixture.expectedText = 'NO';
  different.fixtureDigest = scoreExactFixture(different.fixture, blocked).fixtureDigest!;
  assert.equal(verifySyntheticPairEvidence(original, different, plan(different)), false);
});
test('PE11 semantic readback validates blocked, stopped and role-rejected records without admitting a comparison', () => {
  const r = request(); const p = plan(r);
  const malformed = script(); if (malformed.to.evidence.ok) malformed.to.evidence.modelReturned = 'other';
  for (const v of [run(r, script(blocked)), run(r, script(success('OK'), success('OK'), 'AUTHORITY_STOP')), run(r, malformed)]) {
    assert.equal(v.status, 'INCOMPLETE'); assert.ok(verifySyntheticPairEvidence(v, r, p)); assert.equal(v.replacementReady, false);
  }
});
test('PE11 tamper checks cover COMPLETE, INCOMPLETE and REJECTED', () => {
  const r = request();
  for (const v of [run(), run(r, script(blocked)), runSyntheticPair(r, { ...plan(r), expiresAt: r.asOf }, script())]) {
    assert.ok(verifyPairedEvidenceDigest(v)); v.trace.push('STOPPED'); assert.equal(verifyPairedEvidenceDigest(v), false);
  }
});
test('PE13 provenance hashing remains the existing fixed tuple algorithm', () => {
  const p = run().from.provenance!;
  const tuple = [p.schemaVersion, p.kind, p.role, p.origin, p.capturedAt, p.codeCommit, p.runtime.adapter,
    p.runtime.endpoint, p.runtime.modelId, p.runtime.temperature, p.runtime.timeoutMs, p.runtime.maxOutputTokens, p.evaluation];
  assert.equal(p.recordDigest, 'sha256:' + createHash('sha256').update(JSON.stringify(tuple)).digest('hex'));
  assert.ok(verifyProvenanceDigest(p));
});
test('PE17 rejects exotic values, proxies, hidden properties and sparse arrays without traps', () => {
  const r = request(); let traps = 0;
  const proxy = new Proxy({}, { ownKeys() { traps++; throw Error('PRIVATE'); }, getPrototypeOf() { traps++; throw Error('PRIVATE'); } });
  const { proxy: revoked, revoke } = Proxy.revocable({}, {}); revoke();
  for (const value of [undefined, () => true, 1n, NaN, Infinity, new Date(), new Map(), proxy, revoked, Array(2)]) {
    const v = runSyntheticPair({ ...r, extra: value } as SyntheticPairRequest, plan(r), script());
    assert.equal(v.status, 'REJECTED'); assert.equal(JSON.stringify(v).includes('PRIVATE'), false);
  }
  assert.equal(traps, 0);
  const hidden = { ...r }; Object.defineProperty(hidden, 'secret', { value: true });
  assert.equal(runSyntheticPair(hidden, plan(r), script()).status, 'REJECTED');
  assert.equal(verifyPairedEvidenceDigest(proxy), false); assert.equal(traps, 0);
});
test('PE17 aggregate exact serialized byte boundary includes escaping, keys and punctuation', () => {
  const r = request(); const p = plan(r); const s = script(success('\u0001'.repeat(50000)), success('\u0001'.repeat(50000)));
  assert.ok(s.from.evidence.ok); if (!s.from.evidence.ok) return;
  const remaining = 614400 - Buffer.byteLength(JSON.stringify([r, p, s]));
  s.from.evidence.text += 'x'.repeat(remaining);
  assert.equal(Buffer.byteLength(JSON.stringify([r, p, s])), 614400);
  assert.equal(runSyntheticPair(r, p, s).status, 'COMPLETE');
  s.from.evidence.text += 'x';
  assert.equal(runSyntheticPair(r, p, s).findings[0].code, 'INPUT_TOO_LARGE');
});
test('PE17 depth and node limits bound primitive arrays and shared-reference expansion', () => {
  const r = request(); const p = plan(r);
  let deep: unknown = true; for (let i = 0; i < 14; i++) deep = { next: deep };
  assert.equal(runSyntheticPair({ ...r, extra: deep } as SyntheticPairRequest, p, script()).findings[0].code, 'INPUT_DEPTH_EXCEEDED');
  for (const extra of [Array(257).fill(true), Array(100).fill({ a: true, b: true, c: true })]) {
    assert.equal(runSyntheticPair({ ...r, extra } as SyntheticPairRequest, p, script()).findings[0].code, 'INPUT_NODE_LIMIT');
  }
});
test('PE17 malformed TO usage and completion reject only TO, retaining valid FROM', () => {
  for (const changes of [{ usage: { totalTokens: -1 } }, { usage: { completionTokens: 1000001 } }, { elapsedMs: 60001 }, { finishReason: 'length' }, { text: 'x'.repeat(262145) }]) {
    const s = script(); s.to.evidence = { ...success('OK'), ...changes } as SyntheticScriptedEvidence['to']['evidence'];
    const v = run(request(), s); assert.equal(v.status, 'INCOMPLETE'); assert.equal(v.from.evaluation?.verdict, 'PASS');
    assert.equal(v.to.status, 'REJECTED'); assert.equal(v.to.scriptedEvidence, null);
  }
});
test('PE17 unknown role payload keys are redacted without discarding the other role', () => {
  const r = request(); const s = script();
  s.to.evidence = { ...success('OK'), PRIVATE_SENTINEL: 'PRIVATE_SENTINEL' } as SyntheticScriptedEvidence['to']['evidence'];
  const v = run(r, s);
  assert.equal(v.from.status, 'RECORDED'); assert.equal(v.to.status, 'REJECTED');
  assert.equal(JSON.stringify(v).includes('PRIVATE_SENTINEL'), false);
  assert.ok(verifySyntheticPairEvidence(v, r, plan(r)));
});
test('PE09/17 valid numeric endpoints and evidence bounds remain accepted', () => {
  for (const port of [1, 65535]) for (const timeoutMs of [1, 60000]) for (const maxOutputTokens of [1, 256]) {
    const r = request(); r.to = { ...r.to, endpoint: `http://127.0.0.1:${port}/`, timeoutMs, maxOutputTokens };
    const s = script(); if (s.to.evidence.ok) { s.to.evidence.elapsedMs = 60000; s.to.evidence.usage = { promptTokens: 0, completionTokens: 1000000, totalTokens: 1000000 }; }
    assert.equal(run(r, s).status, 'COMPLETE');
  }
});

const child = (code: string, extraArgs: string[] = []): unknown => {
  const result = spawnSync(process.execPath, [...extraArgs, '--import', 'tsx', '--input-type=module', '-e', code], { cwd: process.cwd(), encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return JSON.parse(result.stdout) as unknown;
};
test('PE14 provenance packaging rejection and exception preserve original FROM/TO evaluations', () => {
  const r = request(); const p = plan(r); const s = script();
  const result = child(`
    import { mock } from 'node:test';
    const original = await import('./src/evaluation/evidence-provenance.ts');
    let failRole = 'FROM'; let throws = false;
    mock.module(new URL('./src/evaluation/evidence-provenance.ts', import.meta.url), { namedExports: {
      ...original, createProvenanceRecord(input) {
        if (input.role === failRole) { if (throws) throw Error('PRIVATE'); return {ok:false, reason:'PROVENANCE_INVALID'}; }
        return original.createProvenanceRecord(input);
      }
    }});
    const {runSyntheticPair} = await import('./src/evaluation/paired-evaluator.ts');
    const rows=[];
    for (const role of ['FROM','TO']) for (const throwing of [false,true]) {
      failRole=role; throws=throwing;
      rows.push(runSyntheticPair(${JSON.stringify(r)},${JSON.stringify(p)},${JSON.stringify(s)}));
    }
    console.log(JSON.stringify(rows));
  `, ['--experimental-test-module-mocks']) as PairedEvidence[];
  assert.equal(result.length, 4);
  for (const [i, v] of result.entries()) {
    const failed = i < 2 ? v.from : v.to;
    assert.equal(v.status, 'INCOMPLETE'); assert.equal(failed.status, 'REJECTED'); assert.equal(failed.provenance, null);
    assert.equal(failed.evaluation?.verdict, 'PASS'); assert.deepEqual(failed.evaluation?.execution, success('OK'));
    assert.ok(failed.findings.some(f => f.code === 'PROVENANCE_INVALID'));
    assert.equal(v.to.status, i < 2 ? 'NOT_RUN' : 'REJECTED'); assert.equal(v.replacementReady, false);
    assert.equal(JSON.stringify(v).includes('PRIVATE'), false);
    assert.ok(verifyPairedEvidenceDigest(v)); assert.ok(verifySyntheticPairEvidence(v, r, p));
  }
});
test('synthetic comparison readback returns deterministic strict verdicts for complete stored pairs', () => {
  const r = request();
  const p = plan(r);
  for (const [answer, toVerdict] of [['OK', 'PASS'], ['OK\n', 'FAIL']] as const) {
    const evidence = run(r, script(success('OK'), success(answer)));
    const stored = JSON.stringify(evidence);
    const expected = {
      ok: true, origin: 'SYNTHETIC_TEST', replacementReady: false,
      pairDigest: evidence.pairDigest, fromVerdict: 'PASS', toVerdict
    };
    assert.deepEqual(readSyntheticPairForComparison(JSON.parse(stored), r, p), expected);
    assert.deepEqual(readSyntheticPairForComparison(JSON.parse(stored), r, p), expected);
  }
});

const invalidReadback = {
  ok: false, reason: 'EVIDENCE_INVALID', origin: 'SYNTHETIC_TEST', replacementReady: false
};
const incompleteReadback = {
  ...invalidReadback, reason: 'PAIR_INCOMPLETE'
};

test('synthetic comparison readback withholds both verdicts for verified incomplete pairs', () => {
  const r = request();
  const p = plan(r);
  const mismatched = script();
  if (mismatched.to.evidence.ok) mismatched.to.evidence.modelReturned = 'other-model';
  const inputs = [
    script({ ...blocked, code: 'REQUEST_TIMEOUT' }),
    script(success('OK'), success('OK'), 'AUTHORITY_STOP'),
    script(success('OK'), success('OK'), 'INTEGRITY_STOP'),
    mismatched
  ];
  for (const input of inputs) {
    const evidence = runSyntheticPair(r, p, input);
    assert.equal(evidence.status, 'INCOMPLETE');
    assert.equal(verifySyntheticPairEvidence(evidence, r, p), true);
    assert.deepEqual(readSyntheticPairForComparison(evidence, r, p), incompleteReadback);
  }
});

test('synthetic comparison readback rejects a different request, a plan for another request, and expiry', () => {
  const r = request();
  const p = plan(r);
  const evidence = run(r);
  const otherRequest = { ...r, pairId: 'other-pair' };
  const otherPlan = plan(otherRequest);
  const expiredPlan = { ...p, expiresAt: r.asOf };
  const rejected = runSyntheticPair(r, expiredPlan, script());
  assert.equal(rejected.status, 'REJECTED');

  assert.deepEqual(readSyntheticPairForComparison(evidence, otherRequest, otherPlan), invalidReadback);
  assert.deepEqual(readSyntheticPairForComparison(evidence, r, otherPlan), invalidReadback);
  assert.deepEqual(readSyntheticPairForComparison(evidence, r, expiredPlan), invalidReadback);
  assert.deepEqual(readSyntheticPairForComparison(rejected, r, expiredPlan), invalidReadback);
});

test('synthetic comparison readback accepts two valid plans for the same request', () => {
  const r = request();
  const original = plan(r);
  const alternate = {
    ...original,
    reviewer: 'alternate-synthetic-reviewer',
    expiresAt: '2026-11-26T00:00:00.000Z'
  };
  const evidence = runSyntheticPair(r, original, script());
  const expected = {
    ok: true, origin: 'SYNTHETIC_TEST', replacementReady: false,
    pairDigest: evidence.pairDigest, fromVerdict: 'PASS', toVerdict: 'PASS'
  };

  for (const suppliedPlan of [original, alternate]) {
    assert.equal(verifySyntheticPairEvidence(evidence, r, suppliedPlan), true);
    assert.deepEqual(readSyntheticPairForComparison(evidence, r, suppliedPlan), expected);
  }
});

test('synthetic comparison readback rejects a reversed trace even after checksum recomputation', () => {
  const r = request();
  const p = plan(r);
  const evidence = run(r);
  evidence.trace.reverse();
  assert.equal(verifyPairedEvidenceDigest(evidence), false);
  assert.deepEqual(readSyntheticPairForComparison(evidence, r, p), invalidReadback);
  rehash(evidence);
  assert.equal(verifyPairedEvidenceDigest(evidence), true);
  assert.deepEqual(readSyntheticPairForComparison(evidence, r, p), invalidReadback);
});

test('synthetic comparison readback rejects unknown fields and avoids executing accessors', () => {
  const r = request();
  const p = plan(r);
  const evidence = run(r);
  assert.deepEqual(readSyntheticPairForComparison({ ...evidence, '': true, unexpected: true }, r, p), invalidReadback);

  let reads = 0;
  const withAccessor = Object.defineProperty(evidence, 'status', {
    get() { reads++; return 'COMPLETE'; }
  });
  assert.deepEqual(readSyntheticPairForComparison(withAccessor, r, p), invalidReadback);
  assert.equal(reads, 0);
});

test('PE18 synthetic comparison readback and evaluator make zero instrumented network calls', () => {
  const r = request(); const p = plan(r); const s = script();
  const result = child(`
    import {createRequire,syncBuiltinESMExports} from 'node:module';
    const require=createRequire(import.meta.url); let calls=0;
    const deny=()=>{calls++;throw Error('NETWORK_ATTEMPT')}; globalThis.fetch=deny;
    for(const [name,keys] of [['node:http',['get','request']],['node:https',['get','request']],['node:net',['connect','createConnection']],['node:dns',['lookup','resolve']],['node:dgram',['createSocket']]]) {
      for(const key of keys) require(name)[key]=deny;
    }
    require('node:net').Socket.prototype.connect=deny; syncBuiltinESMExports();
    const {readSyntheticPairForComparison,runSyntheticPair}=await import('./src/evaluation/paired-evaluator.ts');
    const r=${JSON.stringify(r)},p=${JSON.stringify(p)},s=${JSON.stringify(s)};
    const rows=[];
    for(const gate of ['CONTINUE','INTEGRITY_STOP','AUTHORITY_STOP']) rows.push(runSyntheticPair(r,p,{...s,interRoleGate:gate}));
    rows.push(runSyntheticPair(r,{...p,origin:'OPERATOR_REPORTED_LIVE'},s));
    rows.push(runSyntheticPair(r,p,{...s,from:{...s.from,evidence:{ok:false,status:'BLOCKED',code:'REQUEST_TIMEOUT',elapsedMs:1}}}));
    rows.push(runSyntheticPair(r,p,{...s,to:{...s.to,evidence:{...s.to.evidence,modelReturned:'wrong'}}}));
    const readbacks=rows.map(row=>readSyntheticPairForComparison(row,r,p));
    console.log(JSON.stringify({calls,rows,readbacks}));
  `) as { calls: number; rows: PairedEvidence[]; readbacks: unknown[] };
  assert.equal(result.calls, 0);
  assert.deepEqual(result.rows.map(v => v.status), ['COMPLETE', 'INCOMPLETE', 'INCOMPLETE', 'REJECTED', 'INCOMPLETE', 'INCOMPLETE']);
  for (const v of result.rows) assert.equal(v.replacementReady, false);
  assert.deepEqual(result.readbacks, [
    { ok: true, origin: 'SYNTHETIC_TEST', replacementReady: false,
      pairDigest: result.rows[0].pairDigest, fromVerdict: 'PASS', toVerdict: 'PASS' },
    incompleteReadback, incompleteReadback, invalidReadback, incompleteReadback, incompleteReadback
  ]);
});
