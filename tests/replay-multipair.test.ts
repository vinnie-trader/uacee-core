import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createFireflyRehearsal } from '../src/cli/demo-synthetic-multipair.js';

const labels = { origin: 'SYNTHETIC_TEST', replacementReady: false } as const;

function invoke(script: string, args: string[] = [], exit = 0) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', script, ...args],
    { encoding: 'utf8', timeout: 15_000 });
  assert.equal(result.status, exit, result.stderr || result.stdout);
  return result.stdout;
}

test('Firefly demonstration and file replay reproduce the retained 29-case accounting', t => {
  const dir = mkdtempSync(join(tmpdir(), 'firefly-rehearsal-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const paths = ['manifest', 'trust', 'evidence'].map(name => join(dir, name + '.json'));
  const [manifestPath, trustPath, evidencePath] = paths as [string, string, string];

  const { manifestJson, pin, evidence, receipts, exclusions } = createFireflyRehearsal();
  const trust = {
    manifestDigest: pin,
    receipts: [...receipts].map(([pairId, digest]) => ({ pairId, digest })),
    exclusions: [...exclusions].map(([pairId, reason]) => ({ pairId, reason })),
  };
  writeFileSync(manifestPath, manifestJson);
  writeFileSync(trustPath, JSON.stringify(trust));
  writeFileSync(evidencePath, JSON.stringify(evidence));

  const demo = invoke('src/cli/demo-synthetic-multipair.ts');
  assert.equal(demo, invoke('src/cli/replay-multipair.ts', paths));
  assert.equal(demo, invoke('src/cli/demo-synthetic-multipair.ts'));
  const result = JSON.parse(demo);
  assert.deepEqual([result.origin, result.replacementReady, result.planned, result.matched, result.excluded],
    ['SYNTHETIC_TEST', false, 29, 24, 5]);
  assert.deepEqual(result.outcomes, { bothPass: 10, fromOnlyPass: 5, toOnlyPass: 4, neitherPass: 5 });
  assert.deepEqual(result.matchedOnly, {
    denominator: 24, fromPassed: 15, toPassed: 14, fromPassPercent: 62.5,
    toPassPercent: 14 * 100 / 24, deltaPercentagePoints: -100 / 24,
  });
  assert.deepEqual(result.slots.slice(24).map((slot: {
    state: string; reason?: string; exclusions?: { role: string; reason: string }[];
  }) => [slot.state, slot.reason ?? slot.exclusions?.map(({ role, reason }) => [role, reason])]), [
    ['VERIFIED_INCOMPLETE', [['TO', 'BLOCKED_IMAGE']]], ['VERIFIED_INCOMPLETE', [['TO', 'TIMEOUT']]],
    ['DECLARED_EXCLUSION', 'UNVERIFIED_INPUT'], ['MISSING', 'MISSING_RECEIPT'],
    ['DECLARED_EXCLUSION', 'AMBIGUOUS_ATTEMPT'],
  ]);

  writeFileSync(evidencePath, JSON.stringify([evidence[0], evidence[0]]));
  assert.deepEqual(JSON.parse(invoke('src/cli/replay-multipair.ts', paths, 65)),
    { ...labels, ok: false, code: 'DUPLICATE_PAIR' });

  writeFileSync(evidencePath, JSON.stringify(evidence));
  writeFileSync(trustPath, JSON.stringify({ ...trust, receipts: [...trust.receipts, trust.receipts[0]] }));
  assert.deepEqual(JSON.parse(invoke('src/cli/replay-multipair.ts', paths, 65)),
    { ...labels, ok: false, code: 'RECEIPT_INVALID' });
  writeFileSync(trustPath, JSON.stringify(trust));

  writeFileSync(manifestPath, manifestJson + ' ');
  assert.deepEqual(JSON.parse(invoke('src/cli/replay-multipair.ts', paths, 65)),
    { ...labels, ok: false, code: 'MANIFEST_INVALID' });
  writeFileSync(manifestPath, manifestJson);

  writeFileSync(evidencePath, '[]');
  const empty = JSON.parse(invoke('src/cli/replay-multipair.ts', paths));
  assert.deepEqual([empty.planned, empty.matched, empty.excluded, empty.matchedOnly], [29, 0, 29, null]);
});
