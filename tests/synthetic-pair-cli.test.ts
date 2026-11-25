import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createSyntheticDemoPackage, syntheticScenarios } from '../src/cli/demo-synthetic-pair.js';
import { verifyPairedEvidenceDigest, verifySyntheticPairEvidence } from '../src/evaluation/paired-evaluator.js';

const commit = 'b90c92230f9394b73fb6f192a7c98fe89839a74e';
type Package = ReturnType<typeof createSyntheticDemoPackage>;
const cli = (args: string[], imports: string[] = []) => spawnSync(process.execPath,
  ['--import', 'tsx', ...imports, 'src/cli/demo-synthetic-pair.ts', ...args],
  { encoding: 'utf8', timeout: 15000, env: { ...process.env, TSX_DISABLE_CACHE: '1' } });
const args = (scenario: string) => [scenario, '--code-commit', commit];

const expected = {
  'pass-pass': ['COMPLETE', 'PASS', 'PASS', 'RECORDED', 'RECORDED'],
  'pass-fail': ['COMPLETE', 'PASS', 'FAIL', 'RECORDED', 'RECORDED'],
  timeout: ['INCOMPLETE', 'INCONCLUSIVE', 'PASS', 'RECORDED', 'RECORDED'],
  'integrity-stop': ['INCOMPLETE', 'PASS', null, 'RECORDED', 'NOT_RUN'],
  'authority-stop': ['INCOMPLETE', 'PASS', null, 'RECORDED', 'NOT_RUN'],
  'expired-plan': ['REJECTED', null, null, 'NOT_RUN', 'NOT_RUN'],
  'model-mismatch': ['INCOMPLETE', 'PASS', null, 'RECORDED', 'REJECTED']
} as const;

for (const scenario of syntheticScenarios) {
  test(`CLI scenario ${scenario} preserves predetermined outcomes and synthetic boundaries`, () => {
    const result = cli(args(scenario));
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    const bundle = JSON.parse(result.stdout) as Package;
    assert.equal(bundle.kind, 'SYNTHETIC_PAIR_DEMONSTRATION');
    assert.equal(bundle.origin, 'SYNTHETIC_TEST');
    assert.equal(bundle.executionMode, 'SCRIPTED_NO_MODEL');
    assert.equal(bundle.liveModelExecuted, false);
    assert.equal(bundle.scientificallyValidated, false);
    assert.equal(bundle.replacementReady, false);
    assert.match(bundle.notice, /SYNTHETIC ONLY/);
    assert.equal(bundle.metadataTrust, 'CALLER_DECLARED_UNAUTHENTICATED');
    assert.equal(bundle.metricMeaning, 'SCRIPTED_NOT_MEASURED');
    assert.equal(bundle.timeMeaning, 'FIXED_SYNTHETIC_AS_OF');
    assert.equal(bundle.request.codeCommit, commit);
    assert.equal(bundle.request.fixture.oracle.sourceRef, 'synthetic-fixture:SYN-PAIR-001/v1');
    assert.equal(bundle.syntheticPlan.reviewer, 'SYNTHETIC_PLAN_PLACEHOLDER_NOT_AUTHORITY');
    const e = bundle.evidence;
    assert.deepEqual([e.status, e.from.evaluation?.verdict ?? null, e.to.evaluation?.verdict ?? null,
      e.from.status, e.to.status], expected[scenario]);
    assert.equal(e.replacementReady, false);
    for (const role of [e.from, e.to]) {
      if (role.evaluation) assert.equal(role.evaluation.replacementReady, false);
      if (role.provenance) {
        assert.equal(role.provenance.origin, 'SYNTHETIC_TEST');
        assert.equal(role.provenance.replacementReady, false);
      }
    }
    assert.ok(bundle.checks.pairChecksumValid);
    assert.ok(verifyPairedEvidenceDigest(e));
    assert.equal(bundle.checks.pinnedReadbackValid, scenario !== 'expired-plan');
    assert.equal(verifySyntheticPairEvidence(e, bundle.request, bundle.syntheticPlan), scenario !== 'expired-plan');
    if (scenario === 'pass-fail') assert.equal(e.to.evaluation?.observedText, 'OK\n');
    if (scenario === 'timeout') {
      assert.deepEqual(e.from.scriptedEvidence, { ok: false, status: 'BLOCKED', code: 'REQUEST_TIMEOUT', elapsedMs: 0 });
    }
    if (scenario === 'expired-plan') assert.equal(e.findings[0].code, 'PLAN_EXPIRED_OR_NOT_YET_VALID');
    if (scenario.endsWith('-stop')) {
      assert.equal(e.to.evaluation, null); assert.equal(e.to.provenance, null);
      assert.deepEqual(e.trace, ['RECEIVED', 'ADMITTED', 'FROM_RECORDED', 'STOPPED']);
    }
    if (scenario === 'model-mismatch') assert.equal(e.to.scriptedEvidence, null);
  });
}

test('CLI repeats identical bytes and evidence digests across separate processes for every scenario', () => {
  for (const scenario of syntheticScenarios) {
    const first = cli(args(scenario)), second = cli(args(scenario));
    assert.equal(first.status, 0, first.stderr); assert.equal(second.status, 0, second.stderr);
    assert.equal(first.stdout, second.stdout, scenario);
    assert.equal((JSON.parse(first.stdout) as Package).evidence.pairDigest,
      (JSON.parse(second.stdout) as Package).evidence.pairDigest);
  }
});

test('CLI malformed arguments fail without reflecting supplied data or producing evidence', () => {
  for (const argv of [[], ['PRIVATE_SENTINEL'], ['pass-pass'], ['pass-pass', '--code-commit', 'PRIVATE_SENTINEL'],
    ['pass-pass', '--code-commit', 'A'.repeat(40)], [...args('pass-pass'), 'PRIVATE_SENTINEL'],
    ['pass-pass', '--endpoint', 'PRIVATE_SENTINEL']]) {
    const result = cli(argv);
    assert.equal(result.status, 64); assert.equal(result.stdout, '');
    const error = JSON.parse(result.stderr) as { code: string; replacementReady: boolean };
    assert.equal(error.code, 'USAGE_INVALID'); assert.equal(error.replacementReady, false);
    assert.equal(result.stderr.includes('PRIVATE_SENTINEL'), false);
  }
});

test('CLI JSON evidence detects mutation and rejects a different pinned declaration', () => {
  const bundle = createSyntheticDemoPackage('pass-pass', commit);
  const copy = JSON.parse(JSON.stringify(bundle)) as Package;
  copy.evidence.to.evaluation!.observedText = 'NO';
  assert.equal(verifyPairedEvidenceDigest(copy.evidence), false);
  assert.equal(verifySyntheticPairEvidence(copy.evidence, bundle.request, bundle.syntheticPlan), false);
  const changed = createSyntheticDemoPackage('pass-pass', 'a'.repeat(40));
  assert.notEqual(bundle.evidence.pairDigest, changed.evidence.pairDigest);
  assert.equal(verifySyntheticPairEvidence(bundle.evidence, changed.request, changed.syntheticPlan), false);
});

test('CLI import has no output or execution side effects', () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e',
    "await import('./src/cli/demo-synthetic-pair.ts')"], { encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr); assert.equal(result.stdout, '');
});

test('CLI executes every scenario with zero instrumented network attempts', () => {
  // Initialise the TypeScript loader before instrumentation: its own local IPC client
  // is outside the CLI boundary. Install guards before importing/executing application code.
  const preloader = `
    import {createRequire,syncBuiltinESMExports} from 'node:module';
    const require=createRequire(process.cwd()+'/package.json'); let calls=0;
    const deny=()=>{calls++;throw Error('NETWORK_DENIED')}; globalThis.fetch=deny;
    for(const [name,keys] of [['node:http',['get','request']],['node:https',['get','request']],
      ['node:net',['connect','createConnection']],['node:dgram',['createSocket']]]) {
      for(const key of keys) require(name)[key]=deny;
    }
    for(const name of ['node:dns','node:dns/promises']) {
      const dns=require(name);
      for(const key of Object.keys(dns)) if(/^(lookup|resolve|reverse)/.test(key)&&typeof dns[key]==='function') dns[key]=deny;
    }
    require('node:net').Socket.prototype.connect=deny; syncBuiltinESMExports();
    process.on('exit',()=>{console.error('SYNTHETIC_NETWORK_CALLS='+calls);if(calls)process.exitCode=1});
  `;
  const imports = ['--import', 'data:text/javascript,' + encodeURIComponent(preloader)];
  for (const scenario of syntheticScenarios) {
    const result = cli(args(scenario), imports);
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    assert.match(result.stderr, /SYNTHETIC_NETWORK_CALLS=0/);
    assert.equal((JSON.parse(result.stdout) as Package).liveModelExecuted, false);
  }
});
