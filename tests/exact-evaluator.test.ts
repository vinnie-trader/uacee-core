import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { runExactFixture, scoreExactFixture, type ExactFixture } from '../src/evaluation/exact-evaluator.js';
import type { InferenceEvidence } from '../src/adapters/lmstudio-smoke.js';

const fixture: ExactFixture = {
  schemaVersion: '1.0', fixtureId: 'EXACT-001', fixtureVersion: '1',
  taskType: 'exact-text', prompt: 'Reply with exactly OK', expectedText: 'OK',
  oracle: { sourceRef: 'human-authored-fixture:EXACT-001/v1',
    approvedBy: 'test-reviewer', approvalRef: 'test-approval-001' }
};
const finished = (text: string): InferenceEvidence => ({
  ok: true, status: 'SMOKE_COMPLETED_NOT_EVALUATED',
  modelRequested: 'qwen-local', modelReturned: 'qwen-local',
  finishReason: 'stop', text, elapsedMs: 42, usage: { totalTokens: 12 }
});
const blocked: InferenceEvidence = {
  ok: false, status: 'BLOCKED', code: 'REQUEST_TIMEOUT', elapsedMs: 55
};

test('independently declared exact answer passes and retains provenance', () => {
  const r = scoreExactFixture(fixture, finished('OK'));
  assert.equal(r.verdict, 'PASS');
  assert.equal(r.reason, 'EXACT_MATCH');
  assert.equal(r.replacementReady, false);
  assert.match(r.fixtureDigest!, /^sha256:[a-f0-9]{64}$/);
  assert.equal(r.oracleApprovalRef, 'test-approval-001');
  assert.equal(r.execution?.ok, true);
});
test('wrong or padded final answer fails, without implicit normalisation', () => {
  for (const observed of ['43', '\n\nOK', ' OK']) {
    const r = scoreExactFixture(fixture, finished(observed));
    assert.equal(r.verdict, 'FAIL');
    assert.equal(r.reason, 'ANSWER_MISMATCH');
    assert.equal(r.observedText, observed);
  }
});
test('blocked inference stays inconclusive, never a wrong-answer verdict', () => {
  const r = scoreExactFixture(fixture, blocked);
  assert.equal(r.verdict, 'INCONCLUSIVE');
  assert.equal(r.reason, 'EXECUTION_BLOCKED');
  assert.equal(r.observedText, null);
  assert.deepEqual(r.execution, blocked);
});
test('mismatched model and unverified execution cannot be scored as PASS', () => {
  const mismatch = { ...finished('OK'), modelReturned: 'different-model' };
  const result = scoreExactFixture(fixture, mismatch);
  assert.equal(result.verdict, 'INCONCLUSIVE');
  assert.equal(result.reason, 'EXECUTION_NOT_VERIFIED');
});
test('unapproved oracle or malformed fixture fails closed', () => {
  const noApproval = { ...fixture, oracle: { ...fixture.oracle, approvalRef: '' } };
  const a = scoreExactFixture(noApproval, finished('OK'));
  assert.equal(a.verdict, 'INCONCLUSIVE');
  assert.equal(a.reason, 'ORACLE_UNAPPROVED');
  assert.equal(a.fixtureDigest, null);
  const wrong = scoreExactFixture({ ...fixture, schemaVersion: '2.0' }, finished('OK'));
  assert.equal(wrong.verdict, 'INCONCLUSIVE');
  assert.equal(wrong.reason, 'FIXTURE_INVALID');
});
test('fixture digest changes if the expected answer or approval reference changes', () => {
  const a = scoreExactFixture(fixture, finished('OK'));
  const b = scoreExactFixture({ ...fixture, expectedText: 'YES' }, finished('OK'));
  const c = scoreExactFixture({ ...fixture, oracle: { ...fixture.oracle, approvalRef: 'another' } }, finished('OK'));
  assert.notEqual(a.fixtureDigest, b.fixtureDigest);
  assert.notEqual(a.fixtureDigest, c.fixtureDigest);
});
test('run is opt-in and rejects missing oracle approval before network', async () => {
  const request = { baseUrl: 'http://127.0.0.1:1', modelId: 'qwen-local' };
  const denied = await runExactFixture(fixture, request, false);
  assert.equal(denied.reason, 'NOT_AUTHORISED');
  assert.equal(denied.execution, null);
  const unapproved = await runExactFixture({ ...fixture, oracle: { ...fixture.oracle, approvedBy: '' } }, request, true);
  assert.equal(unapproved.reason, 'ORACLE_UNAPPROVED');
  assert.equal(unapproved.execution, null);
});
test('opt-in evaluator uses bounded localhost adapter and records actual response separately', async () => {
  const server = createServer(async (req, res) => {
    assert.equal(req.method, 'POST');
    assert.equal(req.url, '/v1/chat/completions');
    let body = '';
    for await (const c of req) body += c.toString();
    const value = JSON.parse(body);
    assert.equal(value.messages[0].content, fixture.prompt);
    assert.equal(value.tools, undefined);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({
      model: 'qwen-local',
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'OK' } }],
      usage: { prompt_tokens: 6, completion_tokens: 1, total_tokens: 7 }
    }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Expected TCP address');
    const r = await runExactFixture(fixture, {
      baseUrl: `http://127.0.0.1:${address.port}`,
      modelId: 'qwen-local', maxOutputTokens: 256, timeoutMs: 60000
    }, true);
    assert.equal(r.verdict, 'PASS', JSON.stringify(r));
    assert.equal(r.execution?.ok, true);
    assert.equal(r.replacementReady, false);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
