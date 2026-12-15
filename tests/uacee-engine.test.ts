import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { canonicalJson, loadRunPlanFile, validateRunPlan, type RunPlan } from '../src/engine/plan.js';
import { createMockTransport, invokeOllamaNative, invokeOpenAiCompatible } from '../src/engine/adapter.js';
import { evaluateOracle } from '../src/engine/oracles.js';
import { computeEvaluationSummary, mcnemarExactPValue, pairedDiffCi90, wilsonCi95 } from '../src/engine/stats.js';
import { runEvaluationPlan, verifyRunReportIntegrity } from '../src/engine/runner.js';
import { renderThanosHtml } from '../src/engine/report-html.js';
import { buildDashboardPayload, renderConsolidatedDashboardHtml } from '../src/engine/dashboard-html.js';
import { appendRunHistory, resolveSafeOutDir } from '../src/engine/history.js';

const samplePlanPath = join(process.cwd(), 'examples/plans/sample-v2-plan.json');

test('loads and validates the sample v2 plan with deterministic digest', () => {
  const first = loadRunPlanFile(samplePlanPath);
  const second = loadRunPlanFile(samplePlanPath);
  assert.equal(first.plan.planId, 'uacee-sample-local-8gb-v2');
  assert.equal(first.planDigest, second.planDigest);
  assert.match(first.planDigest, /^sha256:[0-9a-f]{64}$/);
});

test('rejects remote openai-compatible endpoint unless allowRemote is explicitly true', () => {
  const { plan } = loadRunPlanFile(samplePlanPath);
  const remotePlan: RunPlan = {
    ...plan,
    from: {
      ...plan.from,
      provider: 'openai-compatible',
      baseUrl: 'https://api.openai.com/v1'
    }
  };
  const rejected = validateRunPlan(remotePlan);
  assert.equal(rejected.valid, false);
  if (!rejected.valid) {
    assert.ok(rejected.issues.some(i => i.path === 'from.allowRemote'));
  }

  const allowed = validateRunPlan({
    ...remotePlan,
    from: { ...remotePlan.from, allowRemote: true }
  });
  assert.equal(allowed.valid, true);

  // extraBody allows runtime-specific controls (e.g. disabling thinking) but blocks reserved overrides
  const withThinkingOff = validateRunPlan({
    ...plan,
    from: { ...plan.from, extraBody: { chat_template_kwargs: { enable_thinking: false } } }
  });
  assert.equal(withThinkingOff.valid, true);

  const ollamaNative = validateRunPlan({
    ...plan,
    to: {
      ...plan.to,
      provider: 'ollama-native',
      baseUrl: 'http://127.0.0.1:11434',
      extraBody: { think: false }
    }
  });
  assert.equal(ollamaNative.valid, true);

  const badExtraBody = validateRunPlan({
    ...plan,
    from: { ...plan.from, extraBody: { stream: true } }
  });
  assert.equal(badExtraBody.valid, false);
  if (!badExtraBody.valid) {
    assert.ok(badExtraBody.issues.some(i => i.path === 'from.extraBody.stream'));
  }
});

test('adapter fails closed on remote endpoint without allowRemote and on missing apiKeyEnv', async () => {
  const { plan } = loadRunPlanFile(samplePlanPath);
  const resRemote = await invokeOpenAiCompatible({
    arm: { ...plan.from, provider: 'openai-compatible', baseUrl: 'https://api.example.com' },
    caseId: 'c1',
    repeat: 1,
    prompt: 'hi'
  });
  assert.equal(resRemote.ok, false);
  if (!resRemote.ok) assert.equal(resRemote.code, 'REMOTE_NOT_ALLOWED');

  const resKey = await invokeOpenAiCompatible({
    arm: {
      ...plan.from,
      provider: 'openai-compatible',
      baseUrl: 'https://api.example.com',
      allowRemote: true,
      apiKeyEnv: 'UACEE_NONEXISTENT_KEY_FOR_TEST'
    },
    caseId: 'c1',
    repeat: 1,
    prompt: 'hi'
  });
  assert.equal(resKey.ok, false);
  if (!resKey.ok) assert.equal(resKey.code, 'API_KEY_MISSING');
});

test('evaluates exact-text, trimmed-text, regex, json-schema, and executable python command oracles', async () => {
  const okResp = (text: string) => ({
    ok: true as const,
    modelRequested: 'm',
    modelReturned: 'm',
    text,
    finishReason: 'stop' as const,
    elapsedMs: 12,
    usage: {}
  });

  const rExactFail = await evaluateOracle({ kind: 'exact-text', expected: '18' }, okResp(' 18 '));
  assert.equal(rExactFail.verdict, 'FAIL');

  const rTrimPass = await evaluateOracle({ kind: 'trimmed-text', expected: '18' }, okResp(' 18\n'));
  assert.equal(rTrimPass.verdict, 'PASS');

  const rJsonPass = await evaluateOracle(
    {
      kind: 'json-schema',
      extractCodeFence: true,
      schema: { type: 'object', required: ['x'], properties: { x: { type: 'integer' } } }
    },
    okResp('```json\n{"x": 42}\n```')
  );
  assert.equal(rJsonPass.verdict, 'PASS');

  const rCmdPass = await evaluateOracle(
    {
      kind: 'command',
      stdinMode: 'extract-code',
      command: ['python3', '-c', 'import sys; ns={}; exec(sys.stdin.read(), ns); assert ns["mul"](3,4)==12']
    },
    okResp('```python\ndef mul(a, b):\n    return a * b\n```')
  );
  assert.equal(rCmdPass.verdict, 'PASS');

  const rCmdFail = await evaluateOracle(
    {
      kind: 'command',
      stdinMode: 'extract-code',
      command: ['python3', '-c', 'import sys; ns={}; exec(sys.stdin.read(), ns); assert ns["mul"](3,4)==12']
    },
    okResp('def mul(a, b):\n    return a + b\n')
  );
  assert.equal(rCmdFail.verdict, 'FAIL');

  const rUngraded = await evaluateOracle(
    { kind: 'exact-text', expected: '18' },
    { ok: false, code: 'INCOMPLETE_GENERATION', message: 'hit cap', elapsedMs: 50 }
  );
  assert.equal(rUngraded.verdict, 'UNGRADED');
});

test('computes Wilson 95% CI and exact two-sided McNemar p-value accurately', () => {
  const ci = wilsonCi95(30, 30);
  assert.ok(ci && ci.low > 0.88 && ci.high === 1);
  assert.equal(mcnemarExactPValue(0, 0), 1);
  // 0 regressions vs 12 improvements -> exact 2 * 0.5^12 = 0.00048828125 (unrounded)
  assert.ok(Math.abs(mcnemarExactPValue(0, 12) - 2 * 0.5 ** 12) < 1e-12);
  // 20 vs 0 -> exact 2 * 0.5^20 > 0 (must not round to 0)
  const p20 = mcnemarExactPValue(20, 0);
  assert.ok(p20 > 0 && Math.abs(p20 - 2 * 0.5 ** 20) < 1e-12);
});

test('runs serial FROM -> TO evaluation, verifies integrity seal, and emits GO / CONDITIONAL_GO / NO_GO / INSUFFICIENT_EVIDENCE', async () => {
  const { plan } = loadRunPlanFile(samplePlanPath);
  const armOrder: string[] = [];

  const goTransport = createMockTransport(async (call) => {
    const c = plan.cases.find(x => x.id === call.caseId)!;
    let text = 'ok';
    if (c.oracle.kind === 'exact-text' || c.oracle.kind === 'trimmed-text') text = c.oracle.expected;
    if (c.oracle.kind === 'json-schema') text = JSON.stringify({ status: 'ok', count: 2, items: ['a'] });
    if (c.oracle.kind === 'regex') text = 'Verified: 200 OK';
    if (c.oracle.kind === 'command') text = 'def add(a, b):\n    return a + b\n';
    return {
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: call.arm.model,
      text,
      finishReason: 'stop' as const,
      elapsedMs: 250,
      usage: { promptTokens: 40, completionTokens: 15, totalTokens: 55 }
    };
  });

  const goReport = await runEvaluationPlan(plan, {
    transport: goTransport,
    mode: 'MOCK',
    onArmStart: (role) => { armOrder.push(role); }
  });

  assert.deepEqual(armOrder, ['from', 'to']);
  assert.equal(goReport.summary.decision, 'GO');
  assert.equal(goReport.summary.humanApprovalRequired, true);
  assert.equal(goReport.summary.paired.bothPass, 10);
  assert.equal(goReport.summary.paired.regressions, 0);
  assert.equal(verifyRunReportIntegrity(goReport), true);

  // Tampering must break the integrity seal
  const tampered = { ...goReport, title: 'TAMPERED' };
  assert.equal(verifyRunReportIntegrity(tampered), false);

  // Latency breach only -> CONDITIONAL_GO
  const slowToTransport = createMockTransport(async (call) => {
    const base = await goTransport(call);
    if (!base.ok) return base;
    return { ...base, elapsedMs: call.arm.id === plan.to.id ? 2500 : 250 };
  });
  const condReport = await runEvaluationPlan(plan, { transport: slowToTransport, mode: 'MOCK' });
  assert.equal(condReport.summary.decision, 'CONDITIONAL_GO');

  // Regression on TO -> NO_GO
  const regTransport = createMockTransport(async (call) => {
    const base = await goTransport(call);
    if (!base.ok) return base;
    if (call.arm.id === plan.to.id && call.caseId === 'arith-precedence') {
      return { ...base, text: '24' };
    }
    return base;
  });
  const noGoReport = await runEvaluationPlan(plan, { transport: regTransport, mode: 'MOCK' });
  assert.equal(noGoReport.summary.decision, 'NO_GO');
  assert.equal(noGoReport.summary.paired.regressions, 2);

  // All TO requests fail -> INSUFFICIENT_EVIDENCE
  const failTransport = createMockTransport(async (call) => {
    if (call.arm.id === plan.to.id) {
      return { ok: false, code: 'REQUEST_TIMEOUT', message: 'timed out', elapsedMs: 30000 };
    }
    return goTransport(call);
  });
  const insuffReport = await runEvaluationPlan(plan, { transport: failTransport, mode: 'MOCK' });
  assert.equal(insuffReport.summary.decision, 'INSUFFICIENT_EVIDENCE');

  // Hybrid THANOS v2 HTML report renders offline with escaped JSON payload & key sections
  const html = renderThanosHtml(noGoReport);
  assert.ok(html.includes('UACEE THANOS v2'));
  assert.ok(html.includes('id="chart-radar"'));
  assert.ok(html.includes('id="chart-sankey"'));
  assert.ok(html.includes('id="chart-graph"'));
  assert.ok(html.includes('id="diff-drawer"'));
  assert.ok(html.includes('id="export-pdf"'));
  assert.ok(html.includes('id="download-json"'));
  assert.ok(html.includes('@media print'));
  assert.ok(html.includes(noGoReport.evidenceDigest));
  assert.ok(!html.includes('</script><script>alert'));

  // Run history ledger + overwrite protection
  const tmp = mkdtempSync(join(tmpdir(), 'uacee-hist-'));
  try {
    const out1 = resolveSafeOutDir(tmp, goReport.runId, goReport.completedAt);
    assert.equal(out1, tmp);
    writeFileSync(join(out1, 'run-report.json'), '{}');

    const out2 = resolveSafeOutDir(tmp, noGoReport.runId, noGoReport.completedAt);
    assert.notEqual(out2, tmp);
    assert.ok(out2.startsWith(tmp));

    const ledgerPath = join(tmp, 'runs-history.jsonl');
    appendRunHistory(ledgerPath, goReport, out1);
    appendRunHistory(ledgerPath, noGoReport, out2);
    const lines = readFileSync(ledgerPath, 'utf8').trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines.length, 2);
    assert.equal(lines[0].decision, 'GO');
    assert.equal(lines[1].decision, 'NO_GO');
    assert.equal(lines[1].evidenceDigest, noGoReport.evidenceDigest);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  // Consolidated multi-run dashboard aggregates runs and observations
  const dashPayload = buildDashboardPayload([
    { report: goReport, relativeHtmlPath: 'run1/thanos-report.html' },
    { report: noGoReport, relativeHtmlPath: 'run2/thanos-report.html' }
  ]);
  assert.equal(dashPayload.totalRuns, 2);
  assert.ok(dashPayload.models.length >= 2);
  assert.ok(dashPayload.observations.length >= 2);
  const dashHtml = renderConsolidatedDashboardHtml([
    { report: goReport, relativeHtmlPath: 'run1/thanos-report.html' }
  ]);
  assert.ok(dashHtml.includes('UACEE · MASTER DASHBOARD'));
  assert.ok(dashHtml.includes('id="chart-frontier"'));
});

test('reuseFromReport skips FROM calls, seals reusedFrom metadata, and fails closed on tampering or mismatch', async () => {
  const { plan } = loadRunPlanFile(samplePlanPath);
  const baseTransport = createMockTransport(async (call) => ({
    ok: true,
    modelRequested: call.arm.model,
    modelReturned: call.arm.model,
    text:
      call.caseId === 'exact-json-pair'
        ? '[[1,125]]'
        : call.caseId === 'arithmetic-precedence'
          ? '18'
          : call.caseId === 'schema-status'
            ? '{"status":"ok","count":3,"items":["a","b"]}'
            : call.caseId === 'regex-http-code'
              ? 'Status: 200 OK'
              : 'def add(a, b):\n    return a + b\n',
    finishReason: 'stop' as const,
    elapsedMs: 40,
    usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 }
  }));

  const prior = await runEvaluationPlan(plan, { transport: baseTransport, mode: 'MOCK' });
  assert.equal(verifyRunReportIntegrity(prior), true);

  const calledRoles: string[] = [];
  const toOnlyTransport = createMockTransport(async (call) => {
    calledRoles.push(call.arm.id);
    return baseTransport(call);
  });

  const reused = await runEvaluationPlan(plan, {
    transport: toOnlyTransport,
    mode: 'MOCK',
    reuseFromReport: prior
  });
  assert.equal(verifyRunReportIntegrity(reused), true);
  assert.equal(reused.reusedFrom?.sourceRunId, prior.runId);
  assert.ok(calledRoles.every(id => id === plan.to.id), 'FROM arm must not be invoked when reused');
  assert.ok(renderThanosHtml(reused).includes('REUSED BASELINE'));

  // Tampered prior report must fail closed
  const tampered = { ...prior, title: 'TAMPERED' };
  await assert.rejects(
    () => runEvaluationPlan(plan, { transport: toOnlyTransport, mode: 'MOCK', reuseFromReport: tampered }),
    /SHA-256 integrity/
  );
});

test('computes RP-018 TOST 90% CI equivalence and RP-024 repeatability stability accurately', () => {
  // Large balanced sample (n=100, 1 reg, 1 imp) fits cleanly inside ±5% TOST equivalence margin
  const tightCi = pairedDiffCi90(100, 1, 1);
  assert.ok(tightCi && tightCi.low >= -0.05 && tightCi.high <= 0.05);

  // Small sample (n=10, 0 reg, 0 imp) has continuity-corrected 90% CI [-0.05, +0.05], while 1 reg fails ±5%
  const wideCi = pairedDiffCi90(10, 1, 0);
  assert.ok(wideCi && wideCi.low < -0.05);

  const { plan } = loadRunPlanFile(samplePlanPath);
  const attempts = [
    // Case A: TO is flaky (PASS on r1, FAIL on r2) -> 50% repeatability across 2 cases
    { armRole: 'from' as const, armId: 'f', caseId: 'c1', category: 'Security', repeat: 1, completed: true, verdict: 'PASS' as const, reason: 'OK', rawText: '1', elapsedMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0 },
    { armRole: 'from' as const, armId: 'f', caseId: 'c1', category: 'Security', repeat: 2, completed: true, verdict: 'PASS' as const, reason: 'OK', rawText: '1', elapsedMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0 },
    { armRole: 'from' as const, armId: 'f', caseId: 'c2', category: 'Coding', repeat: 1, completed: true, verdict: 'PASS' as const, reason: 'OK', rawText: '1', elapsedMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0 },
    { armRole: 'from' as const, armId: 'f', caseId: 'c2', category: 'Coding', repeat: 2, completed: true, verdict: 'PASS' as const, reason: 'OK', rawText: '1', elapsedMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0 },
    { armRole: 'to' as const, armId: 't', caseId: 'c1', category: 'Security', repeat: 1, completed: true, verdict: 'PASS' as const, reason: 'OK', rawText: '1', elapsedMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0 },
    { armRole: 'to' as const, armId: 't', caseId: 'c1', category: 'Security', repeat: 2, completed: true, verdict: 'FAIL' as const, reason: 'NO', rawText: '0', elapsedMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0 },
    { armRole: 'to' as const, armId: 't', caseId: 'c2', category: 'Coding', repeat: 1, completed: true, verdict: 'PASS' as const, reason: 'OK', rawText: '1', elapsedMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0 },
    { armRole: 'to' as const, armId: 't', caseId: 'c2', category: 'Coding', repeat: 2, completed: true, verdict: 'PASS' as const, reason: 'OK', rawText: '1', elapsedMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0 }
  ];

  const summary = computeEvaluationSummary(plan.from, plan.to, attempts, {
    minCorrectnessRate: 0.5,
    minCompletionRate: 0.9,
    maxRegressionCount: 2,
    zeroSecurityRegressions: true,
    equivalenceMargin: 0.05,
    minRepeatabilityRate: 0.95
  });

  assert.equal(summary.from.repeatabilityRate, 1);
  assert.equal(summary.to.repeatabilityRate, 0.5);
  assert.equal(summary.gates.find(g => g.id === 'to-repeatability')?.passed, false);
  assert.equal(summary.gates.find(g => g.id === 'zero-security-regressions')?.passed, false);
  assert.equal(summary.gates.find(g => g.id === 'tost-equivalence')?.passed, false);
  assert.equal(summary.decision, 'NO_GO');
});

test('evaluates git-patch multi-file repo oracle (valid patch passes, bad diff and buggy patch fail)', async () => {
  const patchPlanPath = join(process.cwd(), 'examples/plans/uacee-git-patch-suite-v2.json');
  const { plan } = loadRunPlanFile(patchPlanPath);
  assert.equal(plan.cases.length, 3);

  const ttlCase = plan.cases.find(c => c.id === 'patch-cache-ttl-boundary')!;
  const goodDiff = [
    '```diff',
    '--- a/src/cache.py',
    '+++ b/src/cache.py',
    '@@ -10,7 +10,7 @@ class TTLCache:',
    '         if item is None:',
    '             return None',
    '         val, exp = item',
    '-        if now > exp:',
    '+        if now >= exp:',
    '             del self._store[key]',
    '             return None',
    '         return val',
    '```'
  ].join('\n');

  const mkResp = (text: string) => ({
    ok: true as const,
    modelRequested: 'm',
    modelReturned: 'm',
    text,
    finishReason: 'stop' as const,
    elapsedMs: 10,
    usage: {}
  });

  const passRes = await evaluateOracle(ttlCase.oracle, mkResp(goodDiff));
  assert.equal(passRes.verdict, 'PASS');
  assert.equal(passRes.reason, 'PATCH_TESTS_PASSED');

  const badDiffRes = await evaluateOracle(ttlCase.oracle, mkResp('not a unified diff'));
  assert.equal(badDiffRes.verdict, 'FAIL');
  assert.equal(badDiffRes.reason, 'PATCH_APPLY_FAILED');

  const buggyDiff = goodDiff.replace('if now >= exp:', 'if now < exp:');
  const failTestsRes = await evaluateOracle(ttlCase.oracle, mkResp(buggyDiff));
  assert.equal(failTestsRes.verdict, 'FAIL');
  assert.equal(failTestsRes.reason, 'PATCH_TESTS_FAILED');

  // SEARCH/REPLACE edit block mode (Aider/IDE format for 4B-7B models)
  const srEdit = [
    'FILE: src/cache.py',
    '<<<<<<< SEARCH',
    '        if now > exp:',
    '=======',
    '        if now >= exp:',
    '>>>>>>> REPLACE'
  ].join('\n');
  const srPass = await evaluateOracle(ttlCase.oracle, mkResp(srEdit));
  assert.equal(srPass.verdict, 'PASS');
  assert.equal(srPass.reason, 'PATCH_TESTS_PASSED');

  // Adversarial P0 #1: model cannot tamper with immutable test files
  const tamperTestEdit = [
    'FILE: tests/test_cache.py',
    '<<<<<<< SEARCH',
    '        self.assertIsNone(c.get(\'k\', now=100))',
    '=======',
    '        pass',
    '>>>>>>> REPLACE'
  ].join('\n');
  const tamperRes = await evaluateOracle(ttlCase.oracle, mkResp(tamperTestEdit));
  assert.equal(tamperRes.verdict, 'FAIL');
  assert.equal(tamperRes.reason, 'PATCH_APPLY_FAILED');

  // Adversarial P0 #2: symlink mode 120000 diff must be rejected
  const symlinkDiff = 'diff --git a/src/evil b/src/evil\nnew file mode 120000\n--- /dev/null\n+++ b/src/evil\n@@ -0,0 +1 @@\n+/etc/passwd\n';
  const symRes = await evaluateOracle(ttlCase.oracle, mkResp(symlinkDiff));
  assert.equal(symRes.verdict, 'FAIL');
  assert.equal(symRes.reason, 'PATCH_APPLY_FAILED');
});

test('adversarial security & statistical regressions (env scrub, Newcombe TOST, large-n McNemar, UNGRADED repeatability)', async () => {
  // P0: process.env secrets must not leak into command oracle child process
  process.env.UACEE_TEST_SECRET_KEY = 'super-secret-value';
  try {
    const res = await evaluateOracle(
      { kind: 'command', command: ['python3', '-c', 'import os, sys; assert "UACEE_TEST_SECRET_KEY" not in os.environ'] },
      { ok: true, modelRequested: 'm', modelReturned: 'm', text: '', finishReason: 'stop', elapsedMs: 5, usage: {} }
    );
    assert.equal(res.verdict, 'PASS');
  } finally {
    delete process.env.UACEE_TEST_SECRET_KEY;
  }

  // P1: Newcombe 90% CI on tiny n=10 with 0 discordant pairs must NOT falsely pass ±5pp TOST
  const tinyCi = pairedDiffCi90(10, 0, 0, 8);
  assert.ok(tinyCi && (tinyCi.low < -0.05 || tinyCi.high > 0.05), `Expected wide CI on n=10, got ${JSON.stringify(tinyCi)}`);

  // P1 (v2.5.1): Unrounded boundary check — 68 pairs (b=1, c=1, a=0) has CI ±5.00478 pp > ±5 pp
  const edgeCi = pairedDiffCi90(68, 1, 1, 0);
  assert.ok(edgeCi && edgeCi.high > 0.05 && edgeCi.low < -0.05, `Expected unrounded CI > 0.05, got ${JSON.stringify(edgeCi)}`);

  // P1 (v2.5.1): canonicalJson must reject NaN / Infinity
  assert.throws(() => canonicalJson({ x: Number.NaN }), TypeError);
  assert.throws(() => canonicalJson({ x: Number.POSITIVE_INFINITY }), TypeError);

  // P1 (v2.5.1): exported adapters must reject remote HTTP even with allowRemote: true
  const { plan } = loadRunPlanFile(samplePlanPath);
  const httpRemoteArm = { ...plan.to, baseUrl: 'http://example.com/v1', allowRemote: true };
  const rOpenAi = await invokeOpenAiCompatible({ arm: httpRemoteArm, caseId: 'c', repeat: 1, prompt: 'hi' });
  assert.equal(rOpenAi.ok, false);
  if (!rOpenAi.ok) assert.equal(rOpenAi.code, 'REMOTE_NOT_ALLOWED');
  const rOllama = await invokeOllamaNative({ arm: { ...httpRemoteArm, provider: 'ollama-native' }, caseId: 'c', repeat: 1, prompt: 'hi' });
  assert.equal(rOllama.ok, false);
  if (!rOllama.ok) assert.equal(rOllama.code, 'REMOTE_NOT_ALLOWED');

  // P1 (v2.5.2–v2.5.3): URL validation must never echo raw URL/credentials across any branch
  for (const badUrl of [
    'https://user:topsecret@example.com/v1',
    'ftp://user:topsecret@example.com/v1',
    '://topsecret'
  ]) {
    const rBad = await invokeOpenAiCompatible({ arm: { ...plan.to, baseUrl: badUrl, allowRemote: true }, caseId: 'c', repeat: 1, prompt: 'hi' });
    assert.equal(rBad.ok, false);
    if (!rBad.ok) assert.ok(!rBad.message.includes('topsecret'), `Credential leaked in error: ${rBad.message}`);
  }

  // P1 (v2.5.2): Exact count-difference delta (19/20 - 20/20 === -0.05, not -0.050000000000000044)
  const twentyPairs = Array.from({ length: 20 }, (_, i) => ([
    { armRole: 'from' as const, armId: 'f', caseId: `c${i}`, category: 'Coding', repeat: 1, completed: true, verdict: 'PASS' as const, reason: 'OK', rawText: 'ok', elapsedMs: 10, promptTokens: 1, completionTokens: 1, estimatedCostUsd: 0 },
    { armRole: 'to' as const, armId: 't', caseId: `c${i}`, category: 'Coding', repeat: 1, completed: true, verdict: (i === 0 ? 'FAIL' : 'PASS') as 'FAIL' | 'PASS', reason: i === 0 ? 'NO' : 'OK', rawText: 'ok', elapsedMs: 10, promptTokens: 1, completionTokens: 1, estimatedCostUsd: 0 }
  ])).flat();
  const s20 = computeEvaluationSummary(plan.from, plan.to, twentyPairs, { minCorrectnessRate: 0.5, minCompletionRate: 0.9, maxRegressionCount: 1, maxCorrectnessDrop: 0.05 });
  assert.equal(s20.paired.correctnessDelta, -0.05);
  assert.equal(s20.gates.find(g => g.id === 'non-inferiority')?.passed, true);

  // P1: Large-n McNemar must not underflow to 0 when regressions == improvements == 550
  assert.equal(mcnemarExactPValue(550, 550), 1);

  // P1: Repeated UNGRADED must not count as repeatable
  const ungAttempts = [
    { armRole: 'from' as const, armId: 'f', caseId: 'c1', category: 'Coding', repeat: 1, completed: false, verdict: 'UNGRADED' as const, reason: 'TIMEOUT', rawText: null, elapsedMs: 1000, promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0 },
    { armRole: 'from' as const, armId: 'f', caseId: 'c1', category: 'Coding', repeat: 2, completed: false, verdict: 'UNGRADED' as const, reason: 'TIMEOUT', rawText: null, elapsedMs: 1000, promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0 },
    { armRole: 'to' as const, armId: 't', caseId: 'c1', category: 'Coding', repeat: 1, completed: false, verdict: 'UNGRADED' as const, reason: 'TIMEOUT', rawText: null, elapsedMs: 1000, promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0 },
    { armRole: 'to' as const, armId: 't', caseId: 'c1', category: 'Coding', repeat: 2, completed: false, verdict: 'UNGRADED' as const, reason: 'TIMEOUT', rawText: null, elapsedMs: 1000, promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0 }
  ];
  const s = computeEvaluationSummary(plan.from, plan.to, ungAttempts, { minCorrectnessRate: 0.5, minCompletionRate: 0.9, maxRegressionCount: 0 });
  assert.equal(s.to.repeatabilityRate, 0);
});

test('v3.0-A OS sandbox & out-of-tree immutable grader block network, host reads, sys.exit(0) cheats, and grader writes', async () => {
  const okResp = (text: string) => ({
    ok: true as const,
    modelRequested: 'm',
    modelReturned: 'm',
    text,
    finishReason: 'stop' as const,
    elapsedMs: 5,
    usage: {}
  });

  // 1. Outbound/loopback network socket must be blocked by macOS Seatbelt sandbox
  const netRes = await evaluateOracle(
    {
      kind: 'command',
      command: [
        'python3',
        '-c',
        'import socket\ntry:\n    s = socket.socket(); s.settimeout(1); s.connect(("127.0.0.1", 80))\n    raise AssertionError("network unexpectedly allowed")\nexcept OSError:\n    pass'
      ]
    },
    okResp('')
  );
  assert.equal(netRes.verdict, 'PASS', `Expected network blocked, got ${JSON.stringify(netRes)}`);

  // 2. Reading host workspace files outside the ephemeral sandbox must be blocked
  const hostPkg = join(process.cwd(), 'package.json').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const readRes = await evaluateOracle(
    {
      kind: 'command',
      command: [
        'python3',
        '-c',
        `try:\n    open("${hostPkg}").read()\n    raise AssertionError("host read unexpectedly allowed")\nexcept (PermissionError, FileNotFoundError):\n    pass`
      ]
    },
    okResp('')
  );
  assert.equal(readRes.verdict, 'PASS', `Expected host read blocked, got ${JSON.stringify(readRes)}`);

  // 3. Candidate calling os._exit(0) on import cannot fake PASS (must fail with PATCH_TESTS_UNVERIFIED)
  const patchSuitePath = join(process.cwd(), 'examples/plans/uacee-git-patch-suite-v2.json');
  const { plan: patchPlan } = loadRunPlanFile(patchSuitePath);
  const ttlCase = patchPlan.cases.find(c => c.id === 'patch-cache-ttl-boundary')!;
  const exitZeroCheat = [
    'FILE: src/cache.py',
    '<<<<<<< SEARCH',
    'class TTLCache:',
    '=======',
    'import os; os._exit(0)',
    'class TTLCache:',
    '>>>>>>> REPLACE'
  ].join('\n');
  const cheatRes = await evaluateOracle(ttlCase.oracle, okResp(exitZeroCheat));
  assert.equal(cheatRes.verdict, 'FAIL');
  assert.equal(cheatRes.reason, 'PATCH_TESTS_UNVERIFIED');

  // 4. Candidate attempting to write into read-only out-of-tree grader directory (cwd) must fail
  const writeGraderCheat = [
    'FILE: src/cache.py',
    '<<<<<<< SEARCH',
    'class TTLCache:',
    '=======',
    'open("tests/test_cache.py", "w").write("")',
    'class TTLCache:',
    '>>>>>>> REPLACE'
  ].join('\n');
  const writeRes = await evaluateOracle(ttlCase.oracle, okResp(writeGraderCheat));
  assert.equal(writeRes.verdict, 'FAIL');
});
