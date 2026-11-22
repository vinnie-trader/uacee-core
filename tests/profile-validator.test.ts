import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateProfile } from '../src/validation/profile-validator.js';

const template = JSON.parse(await readFile(new URL('../examples/evaluation-profile.template.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(template);

test('example profile satisfies the structural schema, but is NOT execution ready', async () => {
  const result = await validateProfile(clone());
  assert.equal(result.valid, true, JSON.stringify(result.issues));
  assert.equal(result.executionReady, false);
});

test('missing TO is invalid', async () => {
  const value = clone(); delete value.to;
  const result = await validateProfile(value);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(i => i.keyword === 'required' && i.path.endsWith('/to')));
});

test('missing independent oracle is invalid', async () => {
  const value = clone(); delete value.oracle;
  const result = await validateProfile(value);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(i => i.keyword === 'required' && i.path.endsWith('/oracle')));
});

test('model context must be an integer >= 256', async () => {
  for (const context_window_tokens of [128, 0, 2048.5, '8192']) {
    const value = clone(); value.from.model.context_window_tokens = context_window_tokens;
    assert.equal((await validateProfile(value)).valid, false);
  }
});

test('acceptance rate outside 0..1 is rejected', async () => {
  const value = clone(); value.acceptance.min_correctness_rate = 1.2;
  assert.equal((await validateProfile(value)).valid, false);
});

test('unexpected fields are rejected, not silently ignored', async () => {
  const value = clone(); value.secret_internal_flag = true;
  const result = await validateProfile(value);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(i => i.keyword === 'additionalProperties'));
});

test('duplicate fixture IDs are rejected', async () => {
  const value = clone(); value.task_suite.fixture_ids = ['CODE-TXN-001', 'CODE-TXN-001'];
  assert.equal((await validateProfile(value)).valid, false);
});

test('unsafe repository writes are rejected by schema', async () => {
  const value = clone(); value.tools.repository_write = true;
  const result = await validateProfile(value);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(i => i.keyword === 'const'));
});

test('unsafe sandbox bypass is rejected by schema', async () => {
  const value = clone(); value.execution.sandbox_required = false;
  assert.equal((await validateProfile(value)).valid, false);
});

test('unsupported schema version is rejected', async () => {
  const value = clone(); value.schema_version = '2.0';
  assert.equal((await validateProfile(value)).valid, false);
});

test('date-time format is validated', async () => {
  const value = clone(); value.provenance.created_at = 'yesterday';
  assert.equal((await validateProfile(value)).valid, false);
});

test('unselected TO placeholder is structurally valid; semantic preflight must BLOCK it', async () => {
  const result = await validateProfile(clone());
  assert.equal(result.valid, true);
  assert.equal(result.executionReady, false);
});

test('non-object inputs fail without crashing', async () => {
  for (const value of [null, [], 'hello', 42]) {
    assert.equal((await validateProfile(value)).valid, false);
  }
});
