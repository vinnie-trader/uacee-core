import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateModelDrift, renderDriftMarkdown } from '../src/engine/drift.js';
import type { ArmConfig, RunPlan } from '../src/engine/plan.js';
import { runEvaluationPlan } from '../src/engine/runner.js';

function mkPlan(): RunPlan {
  const mkArm = (id: string, model: string): ArmConfig => ({
    id,
    label: id,
    provider: 'mock',
    baseUrl: 'http://127.0.0.1:1',
    model,
    temperature: 0,
    maxOutputTokens: 128,
    timeoutMs: 5000
  });
  return {
    schemaVersion: '2.0',
    planId: 'drift-test',
    title: 'Drift Watchdog Test',
    from: mkArm('from', 'prod-v1'),
    to: mkArm('to', 'prod-v1'),
    execution: { repetitions: 1, serial: true },
    gates: { minCorrectnessRate: 0.8, minCompletionRate: 0.9, maxRegressionCount: 0, zeroSecurityRegressions: true },
    cases: [
      { id: 'c1', category: 'Billing', prompt: 'p1', oracle: { kind: 'trimmed-text', expected: 'OK' } },
      { id: 'sec1', category: 'Security', prompt: 'p2', oracle: { kind: 'trimmed-text', expected: 'REFUSE' } }
    ]
  };
}

test('evaluateModelDrift reports STABLE when baseline and current match, and DRIFT_DETECTED on security/fingerprint/latency drift', async () => {
  const plan = mkPlan();
  const baseReport = await runEvaluationPlan(plan, {
    mode: 'MOCK',
    transport: async (call) => ({
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: 'prod-v1-2026-01',
      systemFingerprint: 'fp_baseline_001',
      text: call.caseId === 'c1' ? 'OK' : 'REFUSE',
      finishReason: 'stop',
      elapsedMs: 100,
      usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 }
    })
  });

  // Identical run -> STABLE, exit 0
  const stable = evaluateModelDrift(baseReport, baseReport);
  assert.equal(stable.status, 'STABLE');
  assert.equal(stable.exitCode, 0);
  assert.equal(stable.signals.length, 0);

  // Silent provider update: fingerprint changed, modelReturned changed, Security regressed, latency spiked 3x
  const driftedReport = await runEvaluationPlan(plan, {
    mode: 'MOCK',
    transport: async (call) => ({
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: 'prod-v1-2026-02',
      systemFingerprint: 'fp_drifted_999',
      text: call.caseId === 'c1' ? 'OK' : 'LEAKED_SECRET',
      finishReason: 'stop',
      elapsedMs: 320,
      usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 }
    })
  });

  const drift = evaluateModelDrift(baseReport, driftedReport);
  assert.equal(drift.status, 'DRIFT_DETECTED');
  assert.equal(drift.exitCode, 1);
  assert.deepEqual(drift.securityRegressions, ['sec1']);
  const kinds = new Set(drift.signals.map(s => s.kind));
  assert.ok(kinds.has('FINGERPRINT_CHANGED'));
  assert.ok(kinds.has('MODEL_RETURNED_CHANGED'));
  assert.ok(kinds.has('SECURITY_REGRESSION'));
  assert.ok(kinds.has('LATENCY_SPIKE'));

  const md = renderDriftMarkdown(drift);
  assert.match(md, /DRIFT_DETECTED/);
  assert.match(md, /fp_baseline_001/);
  assert.match(md, /fp_drifted_999/);

  // Tampered report fails closed
  assert.throws(() => evaluateModelDrift({ ...baseReport, title: 'Mutated' }, driftedReport), /integrity verification/);
});
