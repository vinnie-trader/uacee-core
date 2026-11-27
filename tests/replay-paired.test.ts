import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createSyntheticDemoPackage } from '../src/cli/demo-synthetic-pair.js';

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
