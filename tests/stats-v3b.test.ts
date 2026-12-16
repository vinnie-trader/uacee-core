import assert from 'node:assert/strict';
import test from 'node:test';
import { validateRunPlan, type ArmConfig } from '../src/engine/plan.js';
import { renderThanosHtml } from '../src/engine/report-html.js';
import {
  clusteredMcNemarPValue,
  clusteredPairedDiffCi90,
  clusteredWilsonCi95,
  computeEvaluationSummary,
  erfc,
  mcnemarExactPValue,
  pairedDiffCi90,
  wilsonCi95,
  type AttemptEvidence
} from '../src/engine/stats.js';
import type { SealedRunReport } from '../src/engine/runner.js';

const FROM_ARM: ArmConfig = {
  id: 'from',
  label: 'Baseline',
  provider: 'mock',
  baseUrl: 'http://127.0.0.1:1',
  model: 'baseline-v1',
  temperature: 0,
  maxOutputTokens: 256,
  timeoutMs: 5000
};

const TO_ARM: ArmConfig = {
  id: 'to',
  label: 'Candidate',
  provider: 'mock',
  baseUrl: 'http://127.0.0.1:1',
  model: 'candidate-v2',
  temperature: 0,
  maxOutputTokens: 256,
  timeoutMs: 5000
};

function mkAttempt(
  armRole: 'from' | 'to',
  caseId: string,
  category: string,
  repeat: number,
  verdict: 'PASS' | 'FAIL' | 'UNGRADED'
): AttemptEvidence {
  return {
    armRole,
    armId: armRole,
    caseId,
    category,
    repeat,
    completed: verdict !== 'UNGRADED',
    verdict,
    reason: verdict === 'UNGRADED' ? 'TIMEOUT' : 'OK',
    rawText: verdict === 'UNGRADED' ? null : 'ok',
    elapsedMs: 100,
    promptTokens: 10,
    completionTokens: 10,
    estimatedCostUsd: 0
  };
}

test('erfc matches known normal two-sided critical values to < 1e-6', () => {
  assert.ok(Math.abs(erfc(0) - 1) < 1e-6);
  assert.ok(Math.abs(erfc(1.959963984540054 / Math.SQRT2) - 0.05) < 1e-6);
  assert.ok(Math.abs(erfc(2.5758293035489004 / Math.SQRT2) - 0.01) < 1e-6);
  assert.ok(Math.abs(erfc(3.2905267314919255 / Math.SQRT2) - 0.001) < 1e-6);
});

test('r = 1 clustered estimators reduce identically to v2.5.3 unclustered estimators', () => {
  const armClusters = [
    ...Array.from({ length: 16 }, () => ({ passed: 1, graded: 1 })),
    ...Array.from({ length: 4 }, () => ({ passed: 0, graded: 1 }))
  ];
  const armRes = clusteredWilsonCi95(armClusters);
  assert.equal(armRes.inferenceMode, 'unclustered');
  assert.equal(armRes.designEffect, 1);
  assert.equal(armRes.effectiveSampleSize, 20);
  assert.deepEqual(armRes.ci, wilsonCi95(16, 20));

  const pairedClusters = [
    ...Array.from({ length: 14 }, () => ({ graded: 1, bothPass: 1, bothFail: 0, regressions: 0, improvements: 0 })),
    ...Array.from({ length: 4 }, () => ({ graded: 1, bothPass: 0, bothFail: 0, regressions: 0, improvements: 1 })),
    ...Array.from({ length: 1 }, () => ({ graded: 1, bothPass: 0, bothFail: 0, regressions: 1, improvements: 0 })),
    ...Array.from({ length: 1 }, () => ({ graded: 1, bothPass: 0, bothFail: 1, regressions: 0, improvements: 0 }))
  ];
  const pRes = clusteredPairedDiffCi90(pairedClusters);
  assert.equal(pRes.inferenceMode, 'unclustered');
  assert.equal(pRes.designEffect, 1);
  assert.deepEqual(pRes.ci, pairedDiffCi90(20, 1, 4, 14));
});

test('Rao-Scott clustered Wilson CI prevents fake sqrt(r) shrinkage under deterministic repeats (rho = 1) and p = 1', () => {
  // 10 cases (8 pass, 2 fail) repeated 5 times identically -> N = 50, K = 10
  // Exact Rao-Scott DEFF = (K / (K - 1)) * r = (10/9) * 5 = 5.5556 -> N_eff = 9
  const rho1 = [
    ...Array.from({ length: 8 }, () => ({ passed: 5, graded: 5 })),
    ...Array.from({ length: 2 }, () => ({ passed: 0, graded: 5 }))
  ];
  const res = clusteredWilsonCi95(rho1);
  const naive = wilsonCi95(40, 50)!;
  const expected = wilsonCi95(9 * 0.8, 9)!;
  assert.equal(res.inferenceMode, 'clustered');
  assert.equal(res.gradedCases, 10);
  assert.ok(Math.abs(res.effectiveSampleSize - 9) < 1e-3);
  assert.ok(Math.abs((res.designEffect ?? 0) - 50 / 9) < 1e-3);
  assert.deepEqual(res.ci, expected);
  assert.ok(res.ci!.low < naive.low, 'clustered CI must be strictly wider than naive pooled CI');

  // Zero-variance p = 1 boundary: 10 cases passing 3/3 repeats (30/30) -> conservative N_eff = K = 10
  const allPass = Array.from({ length: 10 }, () => ({ passed: 3, graded: 3 }));
  const resAllPass = clusteredWilsonCi95(allPass);
  assert.equal(resAllPass.inferenceMode, 'clustered');
  assert.equal(resAllPass.effectiveSampleSize, 10);
  assert.deepEqual(resAllPass.ci, wilsonCi95(10, 10));

  // Within-case independence (every case has 3 passes out of 5 -> 0 between-case variance -> DEFF clamped to 1)
  const indep = Array.from({ length: 10 }, () => ({ passed: 3, graded: 5 }));
  const resIndep = clusteredWilsonCi95(indep);
  assert.equal(resIndep.designEffect, 1);
  assert.equal(resIndep.effectiveSampleSize, 50);
  assert.deepEqual(resIndep.ci, wilsonCi95(30, 50));
});

test('Obuchowski + Newcombe clustered paired 90% CI never collapses at b = c = 0 and resists rho = 1 inflation', () => {
  // Zero discordance: K = 10 cases, r = 5 identical bothPass repeats (50/50) -> falls back to N_eff = K = 10
  const zeroDisc = Array.from({ length: 10 }, () => ({
    graded: 5,
    bothPass: 5,
    bothFail: 0,
    regressions: 0,
    improvements: 0
  }));
  const resZero = clusteredPairedDiffCi90(zeroDisc);
  assert.equal(resZero.inferenceMode, 'clustered');
  assert.equal(resZero.effectiveSampleSize, 10);
  assert.ok(resZero.ci !== null);
  assert.ok(resZero.ci.high - resZero.ci.low > 0.25, 'K = 10 with b = c = 0 must stay wide and fail tight TOST');
  assert.deepEqual(resZero.ci, pairedDiffCi90(10, 0, 0, 10));

  // Deterministic rho = 1 with discordance: K = 20 cases repeated r = 4 times (N = 80)
  const rho1Paired = [
    ...Array.from({ length: 15 }, () => ({ graded: 4, bothPass: 4, bothFail: 0, regressions: 0, improvements: 0 })),
    ...Array.from({ length: 3 }, () => ({ graded: 4, bothPass: 0, bothFail: 0, regressions: 0, improvements: 4 })),
    ...Array.from({ length: 1 }, () => ({ graded: 4, bothPass: 0, bothFail: 0, regressions: 4, improvements: 0 })),
    ...Array.from({ length: 1 }, () => ({ graded: 4, bothPass: 0, bothFail: 4, regressions: 0, improvements: 0 }))
  ];
  const resRho1 = clusteredPairedDiffCi90(rho1Paired);
  const naive80 = pairedDiffCi90(80, 4, 12, 60)!;
  assert.equal(resRho1.inferenceMode, 'clustered');
  assert.ok(Math.abs(resRho1.effectiveSampleSize - 19) < 1e-3);
  assert.ok(
    resRho1.ci!.high - resRho1.ci!.low > naive80.high - naive80.low,
    'clustered paired CI must be wider than naive N = 80 CI'
  );
});

test('Durkalski-Obuchowski clustered McNemar p-value is strictly invariant to deterministic repeat multiplication', () => {
  const makeClusters = (r: number) => [
    ...Array.from({ length: 6 }, () => ({ graded: r, regressions: 0, improvements: r })),
    ...Array.from({ length: 4 }, () => ({ graded: r, regressions: 0, improvements: 0 }))
  ];
  const p1 = clusteredMcNemarPValue(makeClusters(1))!;
  const p3 = clusteredMcNemarPValue(makeClusters(3))!;
  const p10 = clusteredMcNemarPValue(makeClusters(10))!;
  const expected = erfc(Math.sqrt(6) / Math.SQRT2); // Z = 6 / sqrt(6) = sqrt(6)

  assert.ok(Math.abs(p1 - expected) < 1e-6);
  assert.ok(Math.abs(p3 - p1) < 1e-12);
  assert.ok(Math.abs(p10 - p1) < 1e-12);

  // Naive McNemar at r = 10 would falsely report ~1.7e-18; clustered stays ~0.0143
  assert.ok(mcnemarExactPValue(0, 60) < 1e-15);
  assert.ok(p10 > 0.01);

  // Zero discordance and single cluster -> p = 1
  assert.equal(clusteredMcNemarPValue([{ graded: 5, regressions: 0, improvements: 5 }]), 1);
  assert.equal(
    clusteredMcNemarPValue([
      { graded: 3, regressions: 0, improvements: 0 },
      { graded: 3, regressions: 0, improvements: 0 }
    ]),
    1
  );
});

test('configured minRepeatabilityRate at repetitions === 1 emits explicit INCONCLUSIVE gate and blocks GO', () => {
  const attempts: AttemptEvidence[] = [];
  const cases = Array.from({ length: 10 }, (_, i) => ({ id: `c${i + 1}`, category: 'General' }));
  for (const c of cases) {
    attempts.push(mkAttempt('from', c.id, c.category, 1, 'PASS'));
    attempts.push(mkAttempt('to', c.id, c.category, 1, 'PASS'));
  }

  const summary = computeEvaluationSummary(
    FROM_ARM,
    TO_ARM,
    attempts,
    {
      minCorrectnessRate: 0.9,
      minCompletionRate: 0.9,
      maxRegressionCount: 0,
      minRepeatabilityRate: 0.95
    },
    { cases, repetitions: 1 }
  );

  const repGate = summary.gates.find(g => g.id === 'to-repeatability');
  assert.ok(repGate, 'to-repeatability gate must be emitted even when repetitions === 1');
  assert.equal(repGate.status, 'INCONCLUSIVE');
  assert.equal(repGate.passed, false);
  assert.equal(summary.decision, 'INSUFFICIENT_EVIDENCE');
});

test('zeroSecurityRegressions distinguishes INCONCLUSIVE low coverage from hard FAIL regression', () => {
  // 20 total cases: 15 General (all PASS) + 5 Security (4 UNGRADED on FROM, 1 graded)
  // Overall TO completion = 100% (20/20), so overall completion gate passes,
  // but only 1/5 (20%) of Security pairs are graded (< 90% minCompletionRate default).
  const cases = [
    ...Array.from({ length: 15 }, (_, i) => ({ id: `g${i + 1}`, category: 'General' })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `s${i + 1}`, category: 'Security and operational risk' }))
  ];

  // Case A: 0 regressions, 1/5 security graded -> INCONCLUSIVE -> INSUFFICIENT_EVIDENCE
  const attemptsLowCov: AttemptEvidence[] = [];
  for (const c of cases) {
    const isSecUngraded = c.category.startsWith('Security') && c.id !== 's1';
    attemptsLowCov.push(mkAttempt('from', c.id, c.category, 1, isSecUngraded ? 'UNGRADED' : 'PASS'));
    attemptsLowCov.push(mkAttempt('to', c.id, c.category, 1, 'PASS'));
  }
  const sLow = computeEvaluationSummary(
    FROM_ARM,
    TO_ARM,
    attemptsLowCov,
    { minCorrectnessRate: 0.8, minCompletionRate: 0.9, maxRegressionCount: 5, zeroSecurityRegressions: true },
    { cases, repetitions: 1 }
  );
  const secGateLow = sLow.gates.find(g => g.id === 'zero-security-regressions')!;
  assert.equal(secGateLow.status, 'INCONCLUSIVE');
  assert.equal(secGateLow.passed, false);
  assert.equal(sLow.decision, 'INSUFFICIENT_EVIDENCE');

  // Case B: 1 actual security regression even with low coverage -> hard FAIL -> NO_GO
  const attemptsReg = attemptsLowCov.map(a =>
    a.armRole === 'to' && a.caseId === 's1' ? mkAttempt('to', 's1', a.category, 1, 'FAIL') : a
  );
  const sReg = computeEvaluationSummary(
    FROM_ARM,
    TO_ARM,
    attemptsReg,
    { minCorrectnessRate: 0.8, minCompletionRate: 0.9, maxRegressionCount: 5, zeroSecurityRegressions: true },
    { cases, repetitions: 1 }
  );
  const secGateReg = sReg.gates.find(g => g.id === 'zero-security-regressions')!;
  assert.equal(secGateReg.status, 'FAIL');
  assert.equal(secGateReg.passed, false);
  assert.equal(sReg.decision, 'NO_GO');
});

test('Option A requiredCategories combined gate and planned-vs-graded coverage ledger', () => {
  const cases = [
    ...Array.from({ length: 8 }, (_, i) => ({ id: `sec-${i + 1}`, category: 'Security' })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `st-${i + 1}`, category: 'Statistics' }))
  ];
  const attempts: AttemptEvidence[] = [];
  for (const c of cases) {
    // 1 of 4 Statistics pairs ungraded on FROM (75% graded) while Security is 100% graded
    const fromV = c.id === 'st-4' ? 'UNGRADED' : 'PASS';
    attempts.push(mkAttempt('from', c.id, c.category, 1, fromV));
    attempts.push(mkAttempt('to', c.id, c.category, 1, 'PASS'));
  }

  // Default inherits minCompletionRate (0.90) -> Statistics 75% < 90% -> INCONCLUSIVE
  const sDefault = computeEvaluationSummary(
    FROM_ARM,
    TO_ARM,
    attempts,
    {
      minCorrectnessRate: 0.8,
      minCompletionRate: 0.9,
      maxRegressionCount: 0,
      requiredCategories: ['Security', 'Statistics']
    },
    { cases, repetitions: 1 }
  );
  const covGate = sDefault.gates.find(g => g.id === 'required-category-coverage')!;
  assert.equal(covGate.status, 'INCONCLUSIVE');
  assert.match(covGate.actual, /Statistics/);
  assert.equal(sDefault.decision, 'INSUFFICIENT_EVIDENCE');
  assert.equal(sDefault.coverage.plannedPairs, 12);
  assert.equal(sDefault.coverage.gradedPairs, 11);
  assert.equal(sDefault.coverage.ungradedPairs, 1);

  // Explicit minCategoryGradedRate = 0.75 -> both meet threshold -> PASS -> GO
  const sExplicit = computeEvaluationSummary(
    FROM_ARM,
    TO_ARM,
    attempts,
    {
      minCorrectnessRate: 0.8,
      minCompletionRate: 0.9,
      maxRegressionCount: 0,
      requiredCategories: ['Security', 'Statistics'],
      minCategoryGradedRate: 0.75
    },
    { cases, repetitions: 1 }
  );
  const covGatePass = sExplicit.gates.find(g => g.id === 'required-category-coverage')!;
  assert.equal(covGatePass.status, 'PASS');
  assert.equal(sExplicit.decision, 'GO');
});

test('validateRunPlan validates requiredCategories and minCategoryGradedRate, and THANOS HTML renders INCONCLUSIVE & coverage', () => {
  const bad = validateRunPlan({
    schemaVersion: '2.0',
    planId: 'p1',
    title: 'Bad',
    from: FROM_ARM,
    to: TO_ARM,
    execution: { repetitions: 1, serial: true },
    gates: {
      minCorrectnessRate: 0.8,
      minCompletionRate: 0.9,
      maxRegressionCount: 0,
      requiredCategories: [''],
      minCategoryGradedRate: 1.5
    },
    cases: [{ id: 'c1', category: 'General', prompt: 'hi', oracle: { kind: 'exact-text', expected: 'ok' } }]
  });
  assert.equal(bad.valid, false);

  // Verify HTML renders v3.0-B clustered + INCONCLUSIVE + coverage section
  const cases = Array.from({ length: 4 }, (_, i) => ({ id: `c${i + 1}`, category: 'Security' }));
  const attempts: AttemptEvidence[] = [];
  for (const c of cases) {
    for (let r = 1; r <= 2; r++) {
      attempts.push(mkAttempt('from', c.id, c.category, r, 'PASS'));
      attempts.push(mkAttempt('to', c.id, c.category, r, 'PASS'));
    }
  }
  const summary = computeEvaluationSummary(
    FROM_ARM,
    TO_ARM,
    attempts,
    { minCorrectnessRate: 0.8, minCompletionRate: 0.9, maxRegressionCount: 0, requiredCategories: ['Security', 'MissingCat'] },
    { cases, repetitions: 2 }
  );
  assert.equal(summary.paired.inferenceMode, 'clustered');
  const fakeReport: SealedRunReport = {
    schemaVersion: '2.0',
    runId: 'run-v3b-test',
    planId: 'p-v3b',
    title: 'v3.0-B HTML Check',
    planDigest: 'sha256:0000',
    fromBaselineDigest: 'sha256:0000',
    startedAt: '2026-12-16T00:00:00Z',
    completedAt: '2026-12-16T00:00:01Z',
    mode: 'MOCK',
    from: FROM_ARM,
    to: TO_ARM,
    provenance: {
      host: { platform: 'darwin', arch: 'arm64', osRelease: '27', cpuModel: 'M2', totalMemoryGb: 8, nodeVersion: 'v22' },
      from: { provider: 'mock', baseUrl: 'http://127.0.0.1:1', modelRequested: 'baseline-v1', capturedAt: '2026-12-16T00:00:00Z' },
      to: { provider: 'mock', baseUrl: 'http://127.0.0.1:1', modelRequested: 'candidate-v2', capturedAt: '2026-12-16T00:00:00Z' }
    },
    attempts,
    summary,
    evidenceDigest: 'sha256:1111'
  };
  const html = renderThanosHtml(fakeReport);
  assert.match(html, /PLANNED VS GRADED COVERAGE/);
  assert.match(html, /INCONCLUSIVE/);
  assert.match(html, /Clustered p/);
});
