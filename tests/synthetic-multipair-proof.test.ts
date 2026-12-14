import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSyntheticDemoPackage, type SyntheticScenario } from '../src/cli/demo-synthetic-pair.js';
import { createSyntheticRequestDigest, runSyntheticPair } from '../src/evaluation/paired-evaluator.js';
import { scoreExactFixture } from '../src/evaluation/exact-evaluator.js';
import { manifestDigest, reportSyntheticMultiPair, type ComparisonManifest } from '../src/evaluation/synthetic-multipair-proof.js';

const base = '4ce50982134299ef1091643dee7c596c563c0512';
const labels = { origin: 'SYNTHETIC_TEST', replacementReady: false } as const;

function pair(id: string, scenario: SyntheticScenario = 'pass-pass', revision = 'v1', bothFail = false,
  toConfig: { modelId?: string; endpoint?: string } = {}) {
  const { request, syntheticPlan: plan, scriptedInputs: inputs } = createSyntheticDemoPackage(scenario, base);
  request.pairId = `PROOF-PAIR-${id}`;
  request.fixture.fixtureId = `PROOF-FIXTURE-${id}`;
  request.fixture.fixtureVersion = revision;
  request.fixture.oracle = { sourceRef: `synthetic-fixture:PROOF-FIXTURE-${id}/${revision}`,
    approvedBy: 'SYNTHETIC_PLACEHOLDER', approvalRef: 'SYNTHETIC_PROOF_ONLY' };
  request.fixtureDigest = scoreExactFixture(request.fixture, inputs.from.evidence).fixtureDigest!;
  request.from.runId = inputs.from.runId = `proof-from-${id}`;
  request.to.runId = inputs.to.runId = `proof-to-${id}`;
  Object.assign(request.to, toConfig);
  if (toConfig.modelId) {
    assert.ok(inputs.to.evidence.ok);
    inputs.to.evidence.modelRequested = inputs.to.evidence.modelReturned = toConfig.modelId;
  }
  plan.fixtureApprovalRef = plan.oracleApprovalRef = request.fixture.oracle.approvalRef;
  plan.requestDigest = plan.from.requestDigest = plan.to.requestDigest = createSyntheticRequestDigest(request);
  if (bothFail) {
    assert.ok(inputs.from.evidence.ok && inputs.to.evidence.ok);
    inputs.from.evidence.text = inputs.to.evidence.text = 'deliberate non-match';
  }
  const evidence = runSyntheticPair(request, plan, inputs);
  return { request, plan, evidence, row: { pairId: request.pairId, evidence: JSON.parse(JSON.stringify(evidence)) } };
}

function setup(...pairs: ReturnType<typeof pair>[]) {
  const m: ComparisonManifest = {
    schemaVersion: 'proof-1', comparisonId: 'SYN-MATCHED-PROOF-001',
    fixtureSetId: 'SYN-ISOLATED-ACCOUNTING', fixtureSetRevision: 'v1',
    slots: pairs.map(({ request, plan }) => ({ request, plan })),
  };
  const json = JSON.stringify(m);
  const receipts = new Map(pairs.map(p => [p.request.pairId, p.evidence.pairDigest]));
  return { m, json, receipts, read: (...rows: ReturnType<typeof pair>['row'][]) =>
    reportSyntheticMultiPair(json, manifestDigest(json), receipts, rows) };
}

test('planned denominator is preserved when order varies and evidence is partial', () => {
  const a = pair('A'), b = pair('B', 'pass-fail'), c = pair('C', 'integrity-stop'), d = pair('D');
  const s = setup(a, b, c, d);
  const before = JSON.stringify([a.row, b.row, c.row, d.row]);
  const first = s.read(a.row, b.row, c.row);
  assert.ok(first.ok);
  assert.deepEqual(first, s.read(c.row, a.row, b.row));
  assert.equal(first.comparisonId, 'SYN-MATCHED-PROOF-001');
  assert.equal(first.fixtureSetRevision, 'v1');
  assert.deepEqual([first.planned, first.matched, first.incomplete, first.missing, first.completeCoverage], [4, 2, 1, 1, false]);
  assert.deepEqual(first.matchedOnly, { denominator: 2, fromPassed: 2, toPassed: 1,
    fromPassPercent: 100, toPassPercent: 50, deltaPercentagePoints: -50 });
  assert.deepEqual(first.slots.map(i => [i.fixtureId, i.fixtureVersion, i.state]), [
    ['PROOF-FIXTURE-A','v1','MATCHED'], ['PROOF-FIXTURE-B','v1','MATCHED'],
    ['PROOF-FIXTURE-C','v1','VERIFIED_INCOMPLETE'], ['PROOF-FIXTURE-D','v1','MISSING'],
  ]);
  assert.equal(JSON.stringify([a.row, b.row, c.row, d.row]), before);
});

test('zero matched is not a legitimate 0%/0% matched comparison', () => {
  const missing = pair('A'), stopped = pair('B','authority-stop'), fail = pair('C','pass-pass','v1',true);
  const s = setup(missing, stopped, fail);
  const noMatch = s.read(stopped.row);
  assert.ok(noMatch.ok);
  assert.equal(noMatch.planned, 3);
  assert.equal(noMatch.matched, 0);
  assert.equal(noMatch.matchedOnly, null);
  const pairedFailure = s.read(fail.row, stopped.row);
  assert.ok(pairedFailure.ok);
  assert.equal(pairedFailure.matched, 1);
  assert.deepEqual(pairedFailure.matchedOnly, { denominator: 1, fromPassed: 0, toPassed: 0,
    fromPassPercent: 0, toPassPercent: 0, deltaPercentagePoints: 0 });
  const complete = setup(fail).read(fail.row);
  assert.ok(complete.ok && complete.completeCoverage);
});

test('duplicates, unknown rows, missing receipts and forged digest suppress the entire result', () => {
  const a = pair('A'), b = pair('B'), c = pair('C');
  const s = setup(a,b);
  const error = (code: string) => ({ ...labels, ok: false, code });
  assert.deepEqual(s.read(a.row,a.row), error('DUPLICATE_PAIR'));
  assert.deepEqual(s.read(a.row,c.row), error('UNKNOWN_PAIR'));
  s.receipts.delete(b.request.pairId);
  assert.deepEqual(s.read(a.row,b.row), error('RECEIPT_MISSING'));
  s.receipts.set(b.request.pairId, a.evidence.pairDigest);
  assert.deepEqual(s.read(a.row,b.row), error('DIGEST_MISMATCH'));
});

test('valid evidence from different revision is incompatible even when its receipt is valid', () => {
  const a = pair('A'), b = pair('B'), b2 = pair('B','pass-pass','v2');
  assert.ok(setup(b2).read(b2.row).ok);
  const s = setup(a,b);
  s.receipts.set(b.request.pairId,b2.evidence.pairDigest);
  assert.deepEqual(s.read(a.row,b2.row), { ...labels, ok:false, code:'EVIDENCE_INVALID' });
});

test('manifest pin, intended common comparison and even absent slots are validated', () => {
  const a = pair('A'), b = pair('B'), a2 = pair('A','pass-pass','v2');
  const s = setup(a,b);
  const expected = { ...labels, ok:false, code:'MANIFEST_INVALID' };
  assert.deepEqual(reportSyntheticMultiPair(s.json + ' ', manifestDigest(s.json), s.receipts, []), expected);
  // Distinct planned pair/run IDs cannot make the same fixture at a new revision a separate denominator slot.
  a2.request.pairId = 'PROOF-PAIR-C'; a2.request.from.runId = 'proof-from-C'; a2.request.to.runId = 'proof-to-C';
  a2.plan.requestDigest = a2.plan.from.requestDigest = a2.plan.to.requestDigest = createSyntheticRequestDigest(a2.request);
  assert.deepEqual(setup(a,a2).read(), expected);
  // Both validation and consistency checks run on every planned slot, not only submitted rows.
  b.plan.expiresAt = b.request.asOf;
  assert.deepEqual(setup(a,b).read(a.row), expected);
  const c = pair('C');
  c.request.to.maxOutputTokens += 1;
  c.plan.requestDigest = c.plan.from.requestDigest = c.plan.to.requestDigest = createSyntheticRequestDigest(c.request);
  assert.deepEqual(setup(a,c).read(a.row), expected);
});

test('actual replay CLI agrees with verified proof on determinate and incomplete slots', t => {
  const dir = mkdtempSync(join(tmpdir(),'multipair-proof-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const a = pair('A','pass-fail'), b = pair('B','integrity-stop'), s = setup(a,b);
  const suite = s.read(a.row,b.row);
  assert.ok(suite.ok);
  for (const [p, exit] of [[a,0],[b,66]] as const) {
    const evidence = join(dir,'evidence.json'), bindings = join(dir,'bindings.json');
    writeFileSync(evidence,JSON.stringify(p.row.evidence));
    writeFileSync(bindings,JSON.stringify({ request:p.request, plan:p.plan }));
    const replay = spawnSync(process.execPath,[
      '--import','tsx','src/cli/replay-paired.ts','--report',evidence,bindings,p.evidence.pairDigest,
    ],{ timeout:20000, encoding:'utf8' });
    assert.equal(replay.status,exit,replay.stderr);
    const row: (typeof suite.slots)[number] | undefined = suite.slots.find(x => x.pairId === p.request.pairId);
    assert.ok(row);
    const payload = JSON.parse(replay.stdout);
    if (row.state === 'VERIFIED_INCOMPLETE') assert.deepEqual(row.exclusions,payload.exclusions);
    else {
      assert.equal(row.state,'MATCHED');
      assert.equal(suite.matchedOnly?.deltaPercentagePoints,payload.deltaPercentagePoints);
    }
  }
});

test('replay:multipair keeps distinct attempts but rejects mixed TO models or endpoints', t => {
  const dir = mkdtempSync(join(tmpdir(), 'cohort-syn-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const paths = ['manifest', 'trust', 'evidence'].map(name => join(dir, name + '.json'));
  function replay(pairs: ReturnType<typeof pair>[], exit: number) {
    const suite = setup(...pairs);
    writeFileSync(paths[0], suite.json);
    writeFileSync(paths[1], JSON.stringify({
      manifestDigest: manifestDigest(suite.json),
      receipts: pairs.map(p => ({ pairId: p.request.pairId, digest: p.evidence.pairDigest })),
      exclusions: [],
    }));
    writeFileSync(paths[2], JSON.stringify(pairs.map(p => p.row)));
    const result = spawnSync('npm', ['run', '--silent', 'replay:multipair', '--', ...paths],
      { encoding: 'utf8', timeout: 15000 });
    assert.equal(result.status, exit, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  }

  const first = pair('A');
  const control = replay([first, pair('B')], 0);
  assert.deepEqual([control.planned, control.matched, control.matchedOnly.denominator], [2, 2, 2]);
  for (const change of [{ modelId: 'SCRIPTED_ALTERNATE' }, { endpoint: 'http://127.0.0.1:4321/' }]) {
    const alternate = pair('B', 'pass-pass', 'v1', false, change);
    assert.equal(replay([alternate], 0).matched, 1);
    assert.deepEqual(replay([first, alternate], 65), { ...labels, ok: false, code: 'MANIFEST_INVALID' });
  }
});
