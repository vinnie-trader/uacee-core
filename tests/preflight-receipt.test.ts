import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const fixture = 'tests/fixtures/local-preflight/placeholder.json';
const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const invoke = (command: string, ...args: string[]) =>
  spawnSync('npm', ['run', '--silent', command, '--', ...args], { encoding: 'utf8' });

function reopen(receipt: string, subject: string, expected: string) {
  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import { readFileSync } from 'node:fs';
    import { reopenPreflightReceipt } from './src/cli/preflight-receipt.ts';
    const [receipt, subject, expected] = process.argv.slice(1);
    try {
      const result = reopenPreflightReceipt(readFileSync(receipt), readFileSync(subject), expected);
      console.log(JSON.stringify(result));
    } catch (e) { console.error(e.message); process.exitCode = 1; }
  `, receipt, subject, expected], { encoding: 'utf8' });
}

test('opt-in semantic receipt binds the original bytes and checker across fresh processes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'uacee-receipt-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'input.json');
  const out = join(dir, 'receipt.json');
  const bytes = await readFile(fixture);
  await writeFile(path, bytes);
  const prior = invoke('preflight:profile', path);
  assert.equal(prior.status, 2, prior.stderr);
  assert.equal(prior.stderr, '');
  assert.deepEqual(await readdir(dir), ['input.json']);
  const res = invoke('preflight:profile', path, '--receipt', out);
  assert.equal(res.status, 2, res.stderr);
  assert.equal(res.stdout, prior.stdout);
  const raw = await readFile(out);
  const pin = JSON.parse(res.stderr).receiptSha256;
  assert.equal(digest(raw), pin);
  const receipt = JSON.parse(raw.toString());
  assert.deepEqual(receipt.input, { encoding: 'UTF-8', bytes: bytes.length, sha256: digest(bytes) });
  assert.deepEqual(receipt.semantic, JSON.parse(prior.stdout));
  assert.equal(receipt.stdoutSha256, digest(prior.stdout));
  assert.deepEqual(receipt.semantic.verifiedChecks, []);
  assert.deepEqual(receipt.invocation.adapters, []);
  assert.equal(receipt.invocation.exit, 2);
  assert.equal(receipt.semantic.executionReady, false);
  assert.ok(receipt.semantic.findings.some((f: {code: string; path: string}) =>
    f.code === 'MODEL_UNSELECTED' && f.path === '/to/model/id'));
  assert.ok(Date.parse(receipt.invocation.endedUtc) >= Date.parse(receipt.invocation.startedUtc));
  assert.match(receipt.invocation.startedUtc, /Z$/);
  assert.equal(receipt.checker.node, process.version);
  for (const [file, hash] of Object.entries(receipt.checker.files)) assert.equal(digest(await readFile(file)), hash);
  assert.ok(receipt.checker.files['src/cli/preflight-profile.ts']);
  assert.ok(receipt.checker.files['src/validation/semantic-preflight.ts']);
  assert.ok(!raw.includes(Buffer.from(dir)));
  assert.ok(!raw.includes(Buffer.from(JSON.parse(bytes.toString()).objective.question)));
  if (process.platform !== 'win32') assert.equal((await stat(out)).mode & 0o077, 0);
  const original = reopen(out, path, pin);
  assert.equal(original.status, 0, original.stderr);
  assert.deepEqual(JSON.parse(original.stdout), receipt.semantic);

  const changed = join(dir, 'changed.json');
  await writeFile(changed, Buffer.concat([bytes, Buffer.from(' ')]));
  const rejected = reopen(out, changed, pin);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /INPUT_DIGEST_MISMATCH/);
  const wrongPin = reopen(out, path, '0'.repeat(64));
  assert.equal(wrongPin.status, 1);
  assert.match(wrongPin.stderr, /RECEIPT_DIGEST_MISMATCH/);
  const schema = invoke('validate:profile', path);
  assert.equal(schema.status, 0, schema.stderr);
  for (const text of [JSON.stringify(JSON.parse(bytes.toString())), schema.stdout]) {
    await writeFile(changed, text);
    const structural = reopen(changed, path, digest(text));
    assert.equal(structural.status, 1);
    assert.match(structural.stderr, /NOT_SEMANTIC_RECEIPT/);
  }
});

test('receipt export refuses occupied destinations and invalid UTF-8 without writing', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'uacee-receipt-refusal-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = join(dir, 'occupied');
  const link = join(dir, 'link');
  await writeFile(out, 'preserve');
  const paths = [out];
  if (process.platform !== 'win32') {
    await symlink(out, link);
    paths.push(link);
  }
  for (const path of paths) {
    const res = invoke('preflight:profile', fixture, '--receipt', path);
    assert.equal(res.status, 3);
    assert.deepEqual(JSON.parse(res.stderr), { error: 'RECEIPT_WRITE_FAILED' });
    assert.equal(JSON.parse(res.stdout).status, 'BLOCKED');
    assert.equal(await readFile(out, 'utf8'), 'preserve');
  }
  const bad = join(dir, 'invalid');
  await writeFile(bad, Buffer.from([34, 255, 34]));
  const res = invoke('preflight:profile', bad, '--receipt', join(dir, 'absent'));
  assert.equal(res.status, 3);
  assert.equal(res.stdout, '');
  assert.equal(JSON.parse(res.stderr).error, 'INVALID_INPUT');
  assert.deepEqual((await readdir(dir)).sort(), ['invalid', ...paths.map(p => p === out ? 'occupied' : 'link')].sort());
});
