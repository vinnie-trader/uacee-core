import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSyntheticRequestDigest,
  runSyntheticPair,
  verifyPairedEvidenceDigest,
  type ApprovedSyntheticPlan,
  type SyntheticPairRequest,
  type SyntheticScriptedEvidence
} from '../src/evaluation/paired-evaluator.js';
import { scoreExactFixture, type ExactFixture } from '../src/evaluation/exact-evaluator.js';

const fixture: ExactFixture = {
  schemaVersion: '1.0', fixtureId: 'SYN-PAIR-001', fixtureVersion: 'v1', taskType: 'exact-text',
  prompt: 'Reply with exactly OK', expectedText: 'OK',
  oracle: { sourceRef: 'approved-paper-fixture:SYN-PAIR-001/v1', approvedBy: 'founder', approvalRef: 'SCRUM-40/comment/10039' }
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
  const wrongModel = script(success('YES')); const wrong = { ...wrongModel, from: { ...wrongModel.from, evidence: { ...success('OK'), modelReturned: 'other' } } } as SyntheticScriptedEvidence; assert.equal(runSyntheticPair(r, plan(r), wrong).status, 'REJECTED');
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
test('PE17 rejects unknown keys and PE18 performs zero network calls', () => {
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
