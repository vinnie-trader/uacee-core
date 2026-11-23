import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreExactFixture, type ExactFixture } from '../src/evaluation/exact-evaluator.js';
import { createProvenanceRecord, verifyProvenanceDigest, type ProvenanceInput }
  from '../src/evaluation/evidence-provenance.js';
import type { InferenceEvidence } from '../src/adapters/lmstudio-smoke.js';

const fixture: ExactFixture = {
  schemaVersion: '1.0', fixtureId: 'EXACT-002', fixtureVersion: '1',
  taskType: 'exact-text', prompt: 'What is 17 + 25? Reply with only the number.',
  expectedText: '42',
  oracle: { sourceRef: 'independent-arithmetic:17+25=42',
    approvedBy: 'human-reviewer', approvalRef: 'SCRUM-7/comment/10016' }
};
const success: InferenceEvidence = {
  ok: true, status: 'SMOKE_COMPLETED_NOT_EVALUATED',
  modelRequested: 'qwen3.5-4b-mlx', modelReturned: 'qwen3.5-4b-mlx',
  text: '\n\n42', finishReason: 'stop', elapsedMs: 23854,
  usage: { promptTokens: 26, completionTokens: 177, totalTokens: 203 }
};
const standard = (): ProvenanceInput => ({
  role: 'TO', origin: 'SYNTHETIC_TEST', capturedAt: '2026-11-23T21:55:18.000Z',
  codeCommit: 'ad3f6a38e369f6c7aef2fc23cc3ea5c3d11c992b',
  runtime: { adapter: 'lmstudio-smoke-v1', endpoint: 'http://127.0.0.1:1234/',
    modelId: 'qwen3.5-4b-mlx', temperature: 0, timeoutMs: 60000, maxOutputTokens: 256 },
  evaluation: scoreExactFixture(fixture, success)
});
test('packages prior strict FAIL with raw output, model, commit and explicit synthetic origin', () => {
  const input = standard();
  const original = JSON.stringify(input);
  const r = createProvenanceRecord(input);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.record.evaluation.verdict, 'FAIL');
  assert.equal(r.record.evaluation.observedText, '\n\n42');
  assert.equal(r.record.codeCommit, input.codeCommit);
  assert.equal(r.record.origin, 'SYNTHETIC_TEST');
  assert.equal(r.record.role, 'TO');
  assert.equal(r.record.replacementReady, false);
  assert.match(r.record.recordDigest, /^sha256:[0-9a-f]{64}$/);
  assert.equal(verifyProvenanceDigest(r.record), true);
  assert.equal(JSON.stringify(input), original);
});
test('identical inputs are deterministic; changed role, settings and timestamp alter the digest', () => {
  const input = standard();
  const first = createProvenanceRecord(input);
  const repeat = createProvenanceRecord(input);
  assert.equal(first.ok, true); assert.equal(repeat.ok, true);
  if (!first.ok || !repeat.ok) return;
  assert.equal(first.record.recordDigest, repeat.record.recordDigest);
  for (const changed of [
    { ...input, role: 'FROM' as const },
    { ...input, capturedAt: '2026-11-23T21:55:19.000Z' },
    { ...input, runtime: { ...input.runtime, maxOutputTokens: 128 } },
    { ...input, codeCommit: '1c54989b317965b81b1e9aab99e28021807334db' }
  ]) {
    const result = createProvenanceRecord(changed);
    assert.equal(result.ok, true);
    if (result.ok) assert.notEqual(result.record.recordDigest, first.record.recordDigest);
  }
});
test('post-creation mutation is detectable by digest check', () => {
  const result = createProvenanceRecord(standard());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  result.record.evaluation.observedText = '42';
  assert.equal(verifyProvenanceDigest(result.record), false);
});
test('does not accept mismatched model IDs', () => {
  const input = standard();
  const result = createProvenanceRecord({
    ...input, runtime: { ...input.runtime, modelId: 'different-model' }
  });
  assert.deepEqual(result, { ok: false, reason: 'MODEL_ID_MISMATCH' });
});
test('rejects nonlocal endpoints, invalid commit, and noncanonical timestamps', () => {
  const input = standard();
  const invalid: ProvenanceInput[] = [
    { ...input, runtime: { ...input.runtime, endpoint: 'https://example.com/' } },
    { ...input, runtime: { ...input.runtime, endpoint: 'http://127.0.0.1:1234/?token=x' } },
    { ...input, codeCommit: 'ad3f6a3' },
    { ...input, capturedAt: 'yesterday' },
    { ...input, capturedAt: '2026-02-30T21:55:18.000Z' },
    { ...input, runtime: { ...input.runtime, temperature: 1 as 0 } },
    { ...input, runtime: { ...input.runtime, maxOutputTokens: 257 } }
  ];
  invalid.forEach(v => assert.deepEqual(createProvenanceRecord(v),
    { ok: false, reason: 'PROVENANCE_INVALID' }));
});
test('can preserve an inconclusive blocked inference without falsely declaring PASS', () => {
  const input = standard();
  input.evaluation = scoreExactFixture(fixture,
    { ok: false, status: 'BLOCKED', code: 'INCOMPLETE_GENERATION', elapsedMs: 60000 });
  const result = createProvenanceRecord(input);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.record.evaluation.verdict, 'INCONCLUSIVE');
  assert.equal(result.record.evaluation.execution?.ok, false);
  assert.equal(result.record.replacementReady, false);
});
test('invalid fixture cannot be repackaged as trustworthy provenance', () => {
  const input = standard();
  input.evaluation = scoreExactFixture({ ...fixture, oracle: { ...fixture.oracle, approvalRef: '' } }, success);
  assert.deepEqual(createProvenanceRecord(input), { ok: false, reason: 'EVALUATION_INVALID' });
});
test('declared live origin is metadata, not proof of a new live run', () => {
  const input = { ...standard(), origin: 'OPERATOR_REPORTED_LIVE' as const };
  const result = createProvenanceRecord(input);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.record.origin, 'OPERATOR_REPORTED_LIVE');
    assert.equal(result.record.replacementReady, false);
  }
});
