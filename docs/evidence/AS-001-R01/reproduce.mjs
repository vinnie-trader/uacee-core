// Run from the repository root. Uses existing dependencies; installs nothing.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const directory = 'docs/evidence/AS-001-R01/';
const original = 'aeafff0f1c182031d67af48e6c4023fec4427878';
const historical = 'bcd1ccbf991da32d901139d39e9ae45186d8ec6e';
const started = new Date();
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const codeCommit = git('rev-parse', 'HEAD');
const hash = data => 'sha256:' + createHash('sha256').update(data).digest('hex');
const run = (command, args) => spawnSync(command, args, {
  encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
  env: { ...process.env, TSX_DISABLE_CACHE: '1', NO_COLOR: '1' }
});
const checks = [];
for (const [file, command, args] of [
  ['typecheck.txt', 'npm', ['run', 'typecheck']],
  ['npm-test.txt', 'npm', ['test']]
]) {
  const began = Date.now(); const r = run(command, args);
  fs.writeFileSync(directory + file, r.stdout + r.stderr);
  checks.push({ file, command: [command, ...args], exitCode: r.status,
    durationMs: Date.now() - began, digest: hash(fs.readFileSync(directory + file)) });
  assert.equal(r.status, 0, r.stderr || r.error?.message);
}
const oldTests = git('ls-tree', '-r', '--name-only', original, 'tests').split('\n');
for (const file of oldTests) assert.deepEqual(fs.readFileSync(file), execFileSync('git', ['show', original + ':' + file]));
const historicalFiles = git('ls-tree', '-r', '--name-only', original, 'docs/evidence/AS-001').split('\n');
for (const file of historicalFiles) assert.deepEqual(fs.readFileSync(file), execFileSync('git', ['show', original + ':' + file]));
const saved = JSON.parse(fs.readFileSync('docs/evidence/AS-001/scenarios.json', 'utf8')).packages;
const expected = [
  ['COMPLETE', 'PASS', 'PASS', 'RECORDED', 'RECORDED'],
  ['COMPLETE', 'PASS', 'FAIL', 'RECORDED', 'RECORDED'],
  ['INCOMPLETE', 'INCONCLUSIVE', 'PASS', 'RECORDED', 'RECORDED'],
  ['INCOMPLETE', 'PASS', null, 'RECORDED', 'NOT_RUN'],
  ['INCOMPLETE', 'PASS', null, 'RECORDED', 'NOT_RUN'],
  ['REJECTED', null, null, 'NOT_RUN', 'NOT_RUN'],
  ['INCOMPLETE', 'PASS', null, 'RECORDED', 'REJECTED']
];
const packages = [], repeatability = [];
for (const [i, scenario] of ['pass-pass', 'pass-fail', 'timeout', 'integrity-stop', 'authority-stop', 'expired-plan', 'model-mismatch'].entries()) {
  const invoke = commit => run(process.execPath, ['--import', 'tsx', 'src/cli/demo-synthetic-pair.ts', scenario, '--code-commit', commit]);
  const first = invoke(codeCommit), second = invoke(codeCommit), legacy = invoke(historical);
  for (const r of [first, second, legacy]) assert.equal(r.status, 0, r.stderr || r.error?.message);
  assert.equal(first.stdout, second.stdout);
  assert.deepEqual(JSON.parse(legacy.stdout), saved[i]);
  const p = JSON.parse(first.stdout), e = p.evidence;
  assert.deepEqual([e.status, e.from.evaluation?.verdict ?? null, e.to.evaluation?.verdict ?? null, e.from.status, e.to.status], expected[i]);
  assert.equal(p.replacementReady, false); assert.equal(e.replacementReady, false);
  assert.equal(p.liveModelExecuted, false); assert.equal(p.scientificallyValidated, false);
  assert.equal(p.checks.pairChecksumValid, true);
  assert.equal(p.checks.pinnedReadbackValid, scenario !== 'expired-plan');
  packages.push(p);
  repeatability.push({ scenario, processExecutions: 3, exitCodes: [first.status, second.status, legacy.status],
    identicalOutputBytes: true, outputDigest: hash(first.stdout), pairDigest: e.pairDigest,
    historicalPackageReproduced: true, status: e.status, pinnedReadbackValid: p.checks.pinnedReadbackValid });
}
fs.writeFileSync(directory + 'scenarios.json', JSON.stringify({ kind: 'AS001_R01_SYNTHETIC_PACKAGES',
  codeCommit, origin: 'SYNTHETIC_TEST', liveModelExecuted: false,
  scientificallyValidated: false, replacementReady: false, packages }, null, 2) + '\n');
const finished = new Date();
const manifest = {
  kind: 'AS001_R01_ENGINEERING_SELF_VERIFICATION', originalDeliveryCommit: original, codeCommit,
  startedAt: started.toISOString(), finishedAt: finished.toISOString(), elapsedMs: finished - started,
  runtime: { node: process.version, npm: execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim(),
    platform: process.platform, arch: process.arch, executable: process.execPath },
  existingTestFilesByteIdentical: oldTests, historicalEvidenceByteIdentical: historicalFiles,
  originalTests: 122, addedTests: 5, totalTests: 127, checks, repeatability,
  scenariosFileDigest: hash(fs.readFileSync(directory + 'scenarios.json')),
  generatorDigest: hash(fs.readFileSync(directory + 'reproduce.mjs')),
  preFixRegressionObservation: { source: 'Actual tool output in R01 conversation; summary, not raw log', tests: 5, passed: 1, failed: 4, exitCode: 1 },
  initialPostFixObservation: { source: 'Actual tool output in R01 conversation; summary, not raw log', focusedPassed: 5, fullPassed: 127, fullFailed: 0, fullSkipped: 0, typecheckExitCode: 0 },
  node22Execution: 'NOT_EXECUTED', cleanInstall: 'NOT_EXECUTED_EXISTING_DEPENDENCIES',
  remoteCI: 'NOT_EXECUTED_NO_PUSH', model: 'Codex GPT-6-based; exact deployed model ID unavailable',
  reasoningEffort: 'UNAVAILABLE', reviewerSeparation: 'R01 remediator previously performed IA-002; this is self-review and a separate next assurance agent is required',
  tokenCreditBillingTelemetry: 'UNAVAILABLE', permissionPromptLatency: 'UNAVAILABLE',
  independentDefectClosure: 'PENDING_SEPARATE_ASSURANCE_AND_HUMAN_DISPOSITION',
  G2: 'WITHHELD_HUMAN_AUTHORITY', G3: 'UNAPPROVED_HUMAN_AUTHORITY',
  liveModelExecuted: false, scientificallyValidated: false, replacementReady: false
};
fs.writeFileSync(directory + 'verification.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ codeCommit, checks, preservedTestFiles: oldTests.length, repeatability, elapsedMs: manifest.elapsedMs }, null, 2));
