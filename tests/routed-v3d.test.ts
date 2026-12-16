import assert from 'node:assert/strict';
import test from 'node:test';
import type { ArmConfig, RunPlan } from '../src/engine/plan.js';
import { resolveRouteIndex, runRoutedEvaluation, type RouteTarget } from '../src/engine/routed.js';
import { verifyRunReportIntegrity } from '../src/engine/runner.js';

function mkArm(id: string, model: string): ArmConfig {
  return {
    id,
    label: id,
    provider: 'mock',
    baseUrl: 'http://127.0.0.1:1',
    model,
    temperature: 0,
    maxOutputTokens: 128,
    timeoutMs: 5000
  };
}

test('resolveRouteIndex routes deterministically by category prefix with default fallback', () => {
  const routes: RouteTarget[] = [
    { name: 'fast', categoryPrefixes: ['Software testing', 'Agent evaluation'], arm: mkArm('fast', 'coder-7b') },
    { name: 'deep', categoryPrefixes: [], arm: mkArm('deep', 'mlx-4b') }
  ];
  assert.equal(resolveRouteIndex({ category: 'Software testing :: bug-repair' }, routes, 1), 0);
  assert.equal(resolveRouteIndex({ category: 'Agent evaluation :: tool-error-recovery' }, routes, 1), 0);
  assert.equal(resolveRouteIndex({ category: 'Security and operational risk :: secure-code-audit' }, routes, 1), 1);
  assert.equal(resolveRouteIndex({ category: 'Statistics and measurement :: exact-numeric' }, routes, 1), 1);
});

test('runRoutedEvaluation executes routes strictly serially and seals valid report with route telemetry', async () => {
  const fastArm = mkArm('fast', 'coder-7b');
  const deepArm = mkArm('deep', 'mlx-4b');
  const plan: RunPlan = {
    schemaVersion: '2.0',
    planId: 'routed-unit',
    title: 'Routed Unit Test',
    from: deepArm,
    to: fastArm,
    execution: { repetitions: 1, serial: true },
    gates: { minCorrectnessRate: 0.8, minCompletionRate: 0.9, maxRegressionCount: 0, zeroSecurityRegressions: true },
    cases: [
      { id: 'st-1', category: 'Software testing :: unit', prompt: 'p1', oracle: { kind: 'trimmed-text', expected: 'FAST' } },
      { id: 'sec-1', category: 'Security and operational risk :: audit', prompt: 'p2', oracle: { kind: 'trimmed-text', expected: 'DEEP' } },
      { id: 'st-2', category: 'Agent evaluation :: schema', prompt: 'p3', oracle: { kind: 'trimmed-text', expected: 'FAST' } }
    ]
  };

  const lifecycleEvents: string[] = [];
  const { report, routeTelemetry } = await runRoutedEvaluation(plan, {
    routes: [
      { name: 'fast', categoryPrefixes: ['Software testing', 'Agent evaluation'], arm: fastArm },
      { name: 'deep', categoryPrefixes: [], arm: deepArm }
    ],
    defaultRouteIndex: 1,
    mode: 'MOCK',
    onRouteStart: (r) => { lifecycleEvents.push(`start:${r.name}`); },
    onRouteEnd: (r) => { lifecycleEvents.push(`end:${r.name}`); },
    transport: async (call) => ({
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: call.arm.model,
      text: call.arm.model === 'coder-7b' ? 'FAST' : 'DEEP',
      finishReason: 'stop',
      elapsedMs: call.arm.model === 'coder-7b' ? 10 : 50,
      usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 }
    })
  });

  // Strict serial execution: fast finishes and unloads before deep starts
  assert.deepEqual(lifecycleEvents, ['start:fast', 'end:fast', 'start:deep', 'end:deep']);
  assert.equal(verifyRunReportIntegrity(report), true);
  assert.equal(report.summary.to.passed, 3);
  assert.equal(report.summary.decision, 'GO');
  assert.equal(routeTelemetry.length, 2);
  assert.equal(routeTelemetry[0].casesAssigned, 2);
  assert.equal(routeTelemetry[0].passed, 2);
  assert.equal(routeTelemetry[1].casesAssigned, 1);
  assert.equal(routeTelemetry[1].passed, 1);
});
