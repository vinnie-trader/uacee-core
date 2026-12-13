import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadRunPlanFile } from '../src/engine/plan.js';
import { evaluateOracle } from '../src/engine/oracles.js';
import { createMockTransport } from '../src/engine/adapter.js';
import { runEvaluationPlan, verifyRunReportIntegrity } from '../src/engine/runner.js';
import { renderThanosHtml } from '../src/engine/report-html.js';

const suitePath = join(process.cwd(), 'examples/plans/uacee-coding-suite-v2.json');

const GOLDEN_ANSWERS: Record<string, string> = {
  'code-prune-stale': `def prune_stale(cache, cutoff):
    for k in [k for k, v in cache.items() if v < cutoff]:
        del cache[k]
    return cache`,
  'code-ci-digest': `def summarize_ci(expected_shards, entries):
    exp = set(expected_shards)
    seen = {}
    for shard, attempt, state in entries:
        if shard not in exp:
            continue
        key = (shard, attempt)
        if key in seen and seen[key] != state:
            raise ValueError("conflict")
        seen[key] = state
    latest = {}
    for (shard, attempt), state in seen.items():
        if shard not in latest or attempt > latest[shard][0]:
            latest[shard] = (attempt, state)
    passed = sorted(s for s, (_, st) in latest.items() if st == 'pass')
    failed = sorted(s for s, (_, st) in latest.items() if st == 'fail')
    missing = sorted(s for s in exp if s not in latest)
    return {'passed': passed, 'failed': failed, 'missing': missing, 'complete': len(missing) == 0}`,
  'code-timeout-runner': `def run_cases(case_ids, submit, recover):
    if len(set(case_ids)) != len(case_ids):
        raise ValueError("duplicate case id")
    out = []
    for cid in case_ids:
        try:
            val = submit(cid)
            out.append({'id': cid, 'status': 'ok', 'value': val})
        except TimeoutError:
            out.append({'id': cid, 'status': 'timeout', 'value': None})
            if recover() is not True:
                break
    return out`,
  'code-prefix-sum-longest': `def longest_zero_sum_subarray(nums):
    first = {0: -1}
    total = 0
    best = 0
    for i, x in enumerate(nums):
        total += x
        if total in first:
            best = max(best, i - first[total])
        else:
            first[total] = i
    return best`,
  'code-semver-compare': `def compare_semver(a, b):
    pa = tuple(int(x) for x in a.split('.'))
    pb = tuple(int(x) for x in b.split('.'))
    return -1 if pa < pb else (1 if pa > pb else 0)`,
  'json-incident-triage': JSON.stringify({
    severity: 'P1',
    rootCause: 'Connection pool exhaustion on primary read replica',
    confidence: 0.92,
    actionItems: ['Increase pool limit', 'Add circuit breaker']
  }),
  'json-compact-pairs': '[[1,125]]',
  'reason-precedence': '18',
  'reason-orders': '33',
  'format-ascii-bars': 'A|###\nB|\nC|#####'
};

const BUGGY_ANSWERS: Record<string, string> = {
  // Returns a NEW dict instead of mutating in place
  'code-prune-stale': `def prune_stale(cache, cutoff):
    return {k: v for k, v in cache.items() if v >= cutoff}`,
  // Fails to raise ValueError on conflicting state
  'code-ci-digest': `def summarize_ci(expected_shards, entries):
    return {'passed': [], 'failed': [], 'missing': sorted(expected_shards), 'complete': False}`,
  // Uses truthy check instead of `is True`
  'code-timeout-runner': `def run_cases(case_ids, submit, recover):
    if len(set(case_ids)) != len(case_ids):
        raise ValueError("dup")
    out = []
    for cid in case_ids:
        try:
            out.append({'id': cid, 'status': 'ok', 'value': submit(cid)})
        except TimeoutError:
            out.append({'id': cid, 'status': 'timeout', 'value': None})
            if not recover():
                break
    return out`,
  // Overwrites earliest prefix index
  'code-prefix-sum-longest': `def longest_zero_sum_subarray(nums):
    return 0`,
  // Lexicographic comparison instead of numeric
  'code-semver-compare': `def compare_semver(a, b):
    return -1 if a < b else (1 if a > b else 0)`,
  // Extra forbidden property
  'json-incident-triage': JSON.stringify({
    severity: 'P1',
    rootCause: 'Bug',
    confidence: 0.5,
    actionItems: ['Fix'],
    extraField: true
  }),
  // Extra space breaks compact JSON
  'json-compact-pairs': '[[1, 125]]',
  'reason-precedence': '24',
  'reason-orders': '37',
  'format-ascii-bars': 'A=3|###\nB=0|\nC=5|#####'
};

const okResp = (text: string) => ({
  ok: true as const,
  modelRequested: 'test-model',
  modelReturned: 'test-model',
  text,
  finishReason: 'stop' as const,
  elapsedMs: 100,
  usage: { promptTokens: 40, completionTokens: 30, totalTokens: 70 }
});

test('uacee-coding-suite-v2 validates cleanly and every oracle discriminates golden PASS from subtle buggy FAIL', async () => {
  const { plan } = loadRunPlanFile(suitePath);
  assert.equal(plan.cases.length, 10);

  for (const c of plan.cases) {
    const passRes = await evaluateOracle(c.oracle, okResp(GOLDEN_ANSWERS[c.id]));
    assert.equal(passRes.verdict, 'PASS', `Golden answer should PASS for ${c.id}: ${passRes.reason} ${passRes.details ?? ''}`);

    const failRes = await evaluateOracle(c.oracle, okResp(BUGGY_ANSWERS[c.id]));
    assert.equal(failRes.verdict, 'FAIL', `Buggy answer should FAIL for ${c.id}`);
  }
});

test('end-to-end paired run on uacee-coding-suite-v2 with FROM failures and TO fixes produces GO + valid THANOS HTML', async () => {
  const { plan } = loadRunPlanFile(suitePath);
  const failingOnFrom = new Set(['code-prune-stale', 'json-compact-pairs', 'reason-precedence', 'format-ascii-bars']);

  const transport = createMockTransport(async (call) => {
    const isFrom = call.arm.id === plan.from.id;
    const text = isFrom && failingOnFrom.has(call.caseId)
      ? BUGGY_ANSWERS[call.caseId]
      : GOLDEN_ANSWERS[call.caseId];
    return {
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: call.arm.model,
      text,
      finishReason: 'stop',
      elapsedMs: isFrom ? 950 : 480,
      usage: { promptTokens: 60, completionTokens: 45, totalTokens: 105 }
    };
  });

  const report = await runEvaluationPlan(plan, { transport, mode: 'MOCK' });
  assert.equal(verifyRunReportIntegrity(report), true);
  assert.equal(report.summary.from.correctnessRate, 0.6);
  assert.equal(report.summary.to.correctnessRate, 1);
  assert.equal(report.summary.paired.improvements, 8);
  assert.equal(report.summary.paired.regressions, 0);
  assert.equal(report.summary.decision, 'GO');

  const html = renderThanosHtml(report);
  assert.ok(html.includes('uacee-coding-suite-v2'));
  assert.ok(html.includes('code-ci-digest'));
});
