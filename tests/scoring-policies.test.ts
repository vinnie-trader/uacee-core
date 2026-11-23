import test from 'node:test';
import assert from 'node:assert/strict';
import { rescoreRecordedExactFixture } from '../src/evaluation/scoring-policies.js';
import type { ExactFixture } from '../src/evaluation/exact-evaluator.js';
import type { InferenceEvidence } from '../src/adapters/lmstudio-smoke.js';

const fixture: ExactFixture = {
  schemaVersion: '1.0', fixtureId: 'EXACT-002', fixtureVersion: '1',
  taskType: 'exact-text', prompt: 'What is 17 + 25? Reply with only the number.',
  expectedText: '42',
  oracle: { sourceRef: 'independent-arithmetic:17+25=42',
    approvedBy: 'UACEE-founder', approvalRef: 'SCRUM-7/comment/10016' }
};
const completed = (text: string): InferenceEvidence => ({
  ok: true, status: 'SMOKE_COMPLETED_NOT_EVALUATED',
  modelRequested: 'qwen3.5-4b-mlx', modelReturned: 'qwen3.5-4b-mlx',
  finishReason: 'stop', text, elapsedMs: 23854,
  usage: { promptTokens: 26, completionTokens: 177, totalTokens: 203 }
});
const judgment = (r: ReturnType<typeof rescoreRecordedExactFixture>, policy: string) =>
  r.judgments.find(x => x.policy === policy);

test('EXACT-002 historical FAIL is retained; retrospective policies independently PASS', () => {
  const evidence = completed('\n\n42');
  const snapshot = JSON.stringify(evidence);
  const r = rescoreRecordedExactFixture(fixture, evidence);
  assert.equal(r.kind, 'RETROSPECTIVE_RESCORE');
  assert.equal(r.originalExact.verdict, 'FAIL');
  assert.equal(r.originalExact.reason, 'ANSWER_MISMATCH');
  assert.equal(r.originalExact.observedText, '\n\n42');
  assert.equal(judgment(r, 'strict-exact-v1')?.verdict, 'FAIL');
  assert.equal(judgment(r, 'trim-boundary-whitespace-v1')?.verdict, 'PASS');
  assert.equal(judgment(r, 'unsigned-integer-v1')?.verdict, 'PASS');
  assert.equal(r.replacementReady, false);
  assert.equal(JSON.stringify(evidence), snapshot);
});
test('all three policies fail a completed wrong answer', () => {
  const r = rescoreRecordedExactFixture(fixture, completed('43'));
  assert.deepEqual(r.judgments.map(j => j.verdict), ['FAIL', 'FAIL', 'FAIL']);
});
test('boundary trim cannot mask internal whitespace or explanatory text', () => {
  for (const text of ['4 2', 'The answer is 42', '42 units']) {
    const r = rescoreRecordedExactFixture(fixture, completed(text));
    assert.equal(judgment(r, 'trim-boundary-whitespace-v1')?.verdict, 'FAIL');
    assert.equal(judgment(r, 'unsigned-integer-v1')?.verdict, 'FAIL');
  }
});
test('blocked execution never becomes a retrospective PASS', () => {
  const r = rescoreRecordedExactFixture(fixture, {
    ok: false, status: 'BLOCKED', code: 'INCOMPLETE_GENERATION', elapsedMs: 60000
  });
  assert.equal(r.originalExact.verdict, 'INCONCLUSIVE');
  assert.ok(r.judgments.every(j => j.verdict === 'INCONCLUSIVE'));
});
test('unapproved fixture never becomes a PASS even if content matches', () => {
  const r = rescoreRecordedExactFixture(
    { ...fixture, oracle: { ...fixture.oracle, approvalRef: '' } }, completed('42')
  );
  assert.equal(r.originalExact.reason, 'ORACLE_UNAPPROVED');
  assert.ok(r.judgments.every(j => j.verdict === 'INCONCLUSIVE'));
});
test('integer scoring refuses noninteger expected text without corrupting other policies', () => {
  const r = rescoreRecordedExactFixture({ ...fixture, expectedText: 'forty two' }, completed('forty two'));
  assert.equal(judgment(r, 'strict-exact-v1')?.verdict, 'PASS');
  assert.equal(judgment(r, 'trim-boundary-whitespace-v1')?.verdict, 'PASS');
  assert.equal(judgment(r, 'unsigned-integer-v1')?.verdict, 'INCONCLUSIVE');
  assert.equal(judgment(r, 'unsigned-integer-v1')?.reason, 'EXPECTED_VALUE_INVALID');
});
test('numeric policy does not silently accept negative, decimal, or unit-bearing output', () => {
  for (const text of ['-42', '42.0', '42 kg', '0042']) {
    const r = rescoreRecordedExactFixture(fixture, completed(text));
    assert.equal(judgment(r, 'unsigned-integer-v1')?.verdict, 'FAIL');
  }
});
