import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createSyntheticDemoPackage } from '../src/cli/demo-synthetic-pair.js';

import { scoreExactFixture } from '../src/evaluation/exact-evaluator.js';
import { createSyntheticRequestDigest, runSyntheticPair } from '../src/evaluation/paired-evaluator.js';

test('replay:paired verifies local evidence and redacts failure output', t => {
  const dir = mkdtempSync(join(tmpdir(), 'paired-replay-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pair = join(dir, 'pair.json'), bindings = join(dir, 'bindings.json');
  const commit = '1'.repeat(40);
  const demo = createSyntheticDemoPackage('pass-fail', commit);
  const digest = demo.evidence.pairDigest;
  const labels = { origin: 'SYNTHETIC_TEST', replacementReady: false };
  function invoke(args: string[], status: number, expected: object) {
    const r = spawnSync('npm', ['run', '--silent', 'replay:paired', '--', ...args],
      { encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, status, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), { ...labels, ...expected });
  }
  function save(pkg: ReturnType<typeof createSyntheticDemoPackage>) {
    writeFileSync(pair, JSON.stringify(pkg.evidence));
    writeFileSync(bindings, JSON.stringify({ request: pkg.request, plan: pkg.syntheticPlan }));
  }
  const args = [pair, bindings, digest];
  const failure = (code: string) => ({ ok: false, code });
  save(demo);
  invoke(args, 0, { ok: true, pairDigest: digest, fromVerdict: 'PASS', toVerdict: 'FAIL' });
  invoke([pair, bindings, 'sha256:' + '0'.repeat(64)], 65, failure('DIGEST_MISMATCH'));
  writeFileSync(pair, JSON.stringify({ ...demo.evidence, pairId: 'ALTERED' }));
  invoke(args, 65, failure('EVIDENCE_INVALID'));
  save(demo);
  writeFileSync(bindings, JSON.stringify({ request: demo.request, plan: { ...demo.syntheticPlan, oracleApprovalRef: 'WRONG' } }));
  invoke(args, 65, failure('EVIDENCE_INVALID'));
  const incomplete = createSyntheticDemoPackage('timeout', commit);
  save(incomplete);
  invoke([pair, bindings, incomplete.evidence.pairDigest], 66, failure('PAIR_INCOMPLETE'));
  invoke([], 64, failure('USAGE_INVALID'));
  invoke(['https://example.invalid/pair', bindings, digest], 64, failure('USAGE_INVALID'));
  invoke([join(dir, 'missing'), bindings, digest], 65, failure('INPUT_INVALID'));
  for (const [path, limit] of [[pair, 4 * 1024 * 1024], [bindings, 1024 * 1024]] as const) {
    save(demo);
    const json = path === pair ? JSON.stringify(demo.evidence) : JSON.stringify({ request: demo.request, plan: demo.syntheticPlan });
    const padded = json + ' '.repeat(limit - Buffer.byteLength(json));
    writeFileSync(path, padded);
    invoke(args, 0, { ok: true, pairDigest: digest, fromVerdict: 'PASS', toVerdict: 'FAIL' });
    writeFileSync(path, '{PRIVATE');
    invoke(args, 65, failure('INPUT_INVALID'));
    writeFileSync(path, padded + ' ');
    invoke(args, 65, failure('INPUT_INVALID'));
  }
});

test('single-pair report distinguishes missing TO from completed paired failures', t => {
  const dir = mkdtempSync(join(tmpdir(), 'firefly-syn-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pair = join(dir, 'pair.json');
  const bindings = join(dir, 'bindings.json');
  function report(digest: string, status: number, expected: object) {
    const result = spawnSync('npm', ['run', '--silent', 'replay:paired', '--', '--report', pair, bindings, digest],
      { encoding: 'utf8', timeout: 20000 });
    assert.equal(result.status, status, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { origin: 'SYNTHETIC_TEST', replacementReady: false, ...expected });
  }
  const stopped = createSyntheticDemoPackage('integrity-stop', '1'.repeat(40));
  writeFileSync(pair, JSON.stringify(stopped.evidence));
  writeFileSync(bindings, JSON.stringify({ request: stopped.request, plan: stopped.syntheticPlan }));
  report(stopped.evidence.pairDigest, 66, { ok: false, code: 'PAIR_INCOMPLETE', planned: 1, matched: 0,
    exclusions: [{ role: 'TO', reason: 'NOT_RUN' }], fromPassPercent: null, toPassPercent: null,
    deltaPercentagePoints: null });
  report('sha256:' + '0'.repeat(64), 65, { ok: false, code: 'DIGEST_MISMATCH' });
  writeFileSync(bindings, JSON.stringify({ request: stopped.request,
    plan: { ...stopped.syntheticPlan, oracleApprovalRef: 'WRONG' } }));
  report(stopped.evidence.pairDigest, 65, { ok: false, code: 'EVIDENCE_INVALID' });

  const demo = createSyntheticDemoPackage('pass-fail', '1'.repeat(40));
  assert.ok(demo.scriptedInputs.from.evidence.ok);
  demo.scriptedInputs.from.evidence.text = 'wrong';
  const failed = runSyntheticPair(demo.request, demo.syntheticPlan, demo.scriptedInputs);
  writeFileSync(pair, JSON.stringify(failed));
  writeFileSync(bindings, JSON.stringify({ request: demo.request, plan: demo.syntheticPlan }));
  report(failed.pairDigest, 0, { ok: true, planned: 1, matched: 1, exclusions: [],
    fromPassPercent: 0, toPassPercent: 0, deltaPercentagePoints: 0 });
});

test('legacy replay accepts a file named literally --report', t => {
  const dir = mkdtempSync(join(tmpdir(), 'legacy-replay-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  copyFileSync('package.json', join(dir, 'package.json'));
  for (const name of ['src', 'node_modules']) {
    symlinkSync(join(process.cwd(), name), join(dir, name), 'dir');
  }
  const demo = createSyntheticDemoPackage('pass-fail', '1'.repeat(40));
  writeFileSync(join(dir, '--report'), JSON.stringify(demo.evidence));
  writeFileSync(join(dir, 'bindings.json'), JSON.stringify({ request: demo.request, plan: demo.syntheticPlan }));
  const result = spawnSync('npm', ['run', '--silent', 'replay:paired', '--', '--report', 'bindings.json',
    demo.evidence.pairDigest], { cwd: dir, encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { origin: 'SYNTHETIC_TEST', replacementReady: false,
    ok: true, pairDigest: demo.evidence.pairDigest, fromVerdict: 'PASS', toVerdict: 'FAIL' });
});

test('report rejects complete v1 evidence under independently valid v2 fixture bindings', t => {
  const dir = mkdtempSync(join(tmpdir(), 'fixture-revision-syn-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pair = join(dir, 'pair.json');
  const bindings = join(dir, 'bindings.json');
  const original = createSyntheticDemoPackage('pass-fail', '1'.repeat(40));
  const request = structuredClone(original.request);
  request.fixture.fixtureVersion = 'v2';
  request.fixture.oracle.sourceRef = 'synthetic-fixture:SYN-PAIR-001/v2';
  request.fixtureDigest = scoreExactFixture(request.fixture, original.scriptedInputs.from.evidence).fixtureDigest!;
  const requestDigest = createSyntheticRequestDigest(request);
  const plan = structuredClone(original.syntheticPlan);
  plan.requestDigest = plan.from.requestDigest = plan.to.requestDigest = requestDigest;
  writeFileSync(bindings, JSON.stringify({ request, plan }));
  const revised = runSyntheticPair(request, plan, original.scriptedInputs);
  function replay(evidence: typeof revised) {
    writeFileSync(pair, JSON.stringify(evidence));
    return spawnSync('npm', ['run', '--silent', 'replay:paired', '--', '--report', pair, bindings,
      evidence.pairDigest], { encoding: 'utf8', timeout: 20000 });
  }
  const control = replay(revised);
  assert.equal(control.status, 0, control.stderr);
  assert.equal(JSON.parse(control.stdout).deltaPercentagePoints, -100);
  const crossed = replay(original.evidence);
  assert.equal(crossed.status, 65, crossed.stderr);
  assert.deepEqual(JSON.parse(crossed.stdout), {
    origin: 'SYNTHETIC_TEST', replacementReady: false, ok: false, code: 'EVIDENCE_INVALID'
  });
});
