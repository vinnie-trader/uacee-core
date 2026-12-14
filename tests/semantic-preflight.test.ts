import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { preflightProfile, type PreflightProbes } from '../src/validation/semantic-preflight.js';

const template = JSON.parse(await readFile(new URL('../examples/evaluation-profile.template.json', import.meta.url), 'utf8'));
const fresh = () => structuredClone(template);
function readyInput() {
  const p = fresh();
  for (const side of ['from', 'to']) {
    p[side].model.id = side + '-model';
    p[side].model.revision = 'v1.2.3';
    p[side].model.quantization = 'Q4_K_M';
    p[side].runtime.version = '0.4.0';
    p[side].runtime.endpoint_ref = side + '-local-endpoint';
  }
  p.task_suite.evidence.source_ref = 'fixtures/validated';
  p.oracle.expected_result_ref = 'oracles/validated';
  p.oracle.verified_by = 'Independent reviewer';
  p.provenance.harness_version = '0.1.0';
  p.provenance.source_commit = '0123456789abcdef';
  return p;
}
const probes = (): PreflightProbes => ({
  model: async () => true, runtime: async () => true, hardware: async () => true,
  fixtures: async () => true, oracle: async () => true, sandbox: async () => true, telemetry: async () => true
});
const has = (r: Awaited<ReturnType<typeof preflightProfile>>, code: string): boolean => r.findings.some(f => f.code === code);

test('planning template is structurally valid but BLOCKED for unselected TO and missing oracle', async () => {
  const r = await preflightProfile(fresh());
  assert.equal(r.schemaValid, true);
  assert.equal(r.status, 'BLOCKED');
  assert.equal(r.executionReady, false);
  assert.ok(has(r, 'MODEL_UNSELECTED'));
  assert.ok(has(r, 'ORACLE_UNVERIFIED'));
});
test('invalid schema blocks before calling any probes', async () => {
  const p = readyInput(); delete p.to;
  const r = await preflightProfile(p, { model: async () => { throw new Error('should not be invoked'); } });
  assert.equal(r.schemaValid, false);
  assert.ok(has(r, 'SCHEMA_INVALID'));
  assert.equal(r.verifiedChecks.length, 0);
});
test('all required probes passing may return READY', async () => {
  const r = await preflightProfile(readyInput(), probes());
  assert.equal(r.status, 'READY', JSON.stringify(r.findings));
  assert.equal(r.executionReady, true);
  assert.equal(r.verifiedChecks.length, 10);
});
test('unavailable runtime adapter blocks even if content is valid', async () => {
  const p = probes(); delete p.runtime;
  const r = await preflightProfile(readyInput(), p);
  assert.equal(r.status, 'BLOCKED');
  assert.ok(has(r, 'CHECK_UNAVAILABLE'));
});
test('unreachable runtime blocks', async () => {
  const r = await preflightProfile(readyInput(), { ...probes(), runtime: async () => false });
  assert.ok(has(r, 'CHECK_FAILED'));
  assert.equal(r.executionReady, false);
});
test('unavailable independent oracle adapter blocks', async () => {
  const p = probes(); delete p.oracle;
  const r = await preflightProfile(readyInput(), p);
  assert.ok(has(r, 'CHECK_UNAVAILABLE'));
});
test('denied source rights blocks independently of fixture probe', async () => {
  const p = readyInput(); p.task_suite.evidence.rights_confirmed = false;
  const r = await preflightProfile(p, probes());
  assert.ok(has(r, 'RIGHTS_DENIED'));
});
test('unverified oracle metadata blocks despite adapter success', async () => {
  const p = readyInput(); p.oracle.verified_by = 'PENDING';
  const r = await preflightProfile(p, probes());
  assert.ok(has(r, 'ORACLE_UNVERIFIED'));
});
test('unselected candidate model blocks despite adapter success', async () => {
  const p = readyInput(); p.to.model.id = 'TO-NOT-SELECTED';
  const r = await preflightProfile(p, probes());
  assert.ok(has(r, 'MODEL_UNSELECTED'));
});
test('optional telemetry missing warns without claiming execution ready', async () => {
  const p = probes(); delete p.telemetry;
  const r = await preflightProfile(readyInput(), p);
  assert.equal(r.status, 'WARNING');
  assert.equal(r.executionReady, false);
  assert.ok(has(r, 'TELEMETRY_UNAVAILABLE'));
});
test('permission checks are mandatory when MCP tools requested', async () => {
  const p = readyInput(); p.tools.mcp_allowlist = ['read-repo'];
  const r = await preflightProfile(p, probes());
  assert.equal(r.status, 'BLOCKED');
  assert.ok(has(r, 'CHECK_UNAVAILABLE'));
});
test('network permission check is mandatory when network is requested', async () => {
  const p = readyInput(); p.tools.network_access = true;
  const r = await preflightProfile(p, probes());
  assert.ok(has(r, 'CHECK_UNAVAILABLE'));
});
test('context budget and unpinned commit independently block', async () => {
  const p = readyInput();
  p.from.generation.max_output_tokens = p.from.model.context_window_tokens;
  p.provenance.source_commit = 'NOT-PINNED';
  const r = await preflightProfile(p, probes());
  assert.ok(has(r, 'CONTEXT_BUDGET'));
  assert.ok(has(r, 'COMMIT_UNPINNED'));
});
test('probe errors become blockers instead of unhandled rejections', async () => {
  const r = await preflightProfile(readyInput(), { ...probes(), sandbox: async () => { throw Error('internal secret'); } });
  assert.ok(has(r, 'CHECK_ERROR'));
  assert.ok(!JSON.stringify(r).includes('internal secret'));
});

test('public preflight CLI blocks a populated profile without verification adapters', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'preflight-syn-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const profile = join(dir, 'profile.json');
  await writeFile(profile, JSON.stringify(readyInput()));

  const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/preflight-profile.ts', profile],
    { encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 2, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout) as Awaited<ReturnType<typeof preflightProfile>>;
  assert.equal(report.schemaValid, true);
  assert.equal(report.status, 'BLOCKED');
  assert.equal(report.executionReady, false);
  assert.deepEqual(report.verifiedChecks, []);
  for (const side of ['from', 'to']) {
    assert.ok(report.findings.some(f => f.code === 'CHECK_UNAVAILABLE' && f.severity === 'BLOCKED' &&
      f.path === `/${side}/runtime` && f.message === `${side}.runtime verification adapter not supplied`));
  }
});
