import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

function run(...args: string[]) {
  const result = spawnSync('npm', ['run', '--silent', 'fixture:offline-batch', '--', ...args],
    { encoding: 'utf8', timeout: 18000 });
  assert.ifError(result.error);
  return result;
}
async function rows(dir: string, name: string) {
  return (await readFile(join(dir, name), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
}

test('offline batch requires an explicit built-in fixture and new output directory', () => {
  assert.equal(run().status, 64);
  assert.equal(run('http://127.0.0.1:1234', 'ignored').status, 64);
});

test('confirmed timeout is durable before retirement and the replacement receives exactly one case', async t => {
  const root = await mkdtemp(join(tmpdir(), 'batch-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'confirmed');
  const result = run('confirmed', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'COMPLETE');
  const events = await rows(dir, 'journal.jsonl');
  assert.ok(events.every(e => e.origin === 'SYNTHETIC_TEST'));
  assert.deepEqual(events.map(e => [e.generation, e.event]), [
    ['1','ready'], ['1','reserved'], ['1','outcome'], ['1','retiring'], ['1','retired'],
    ['2','ready'], ['2','reserved'], ['2','outcome'], ['2','retiring'], ['2','retired'],
  ]);
  const [old, replacement] = events.filter(e => e.event === 'ready');
  assert.notEqual(old.pid, replacement.pid);
  assert.notEqual(old.endpoint, replacement.endpoint);
  assert.equal(old.fixture, replacement.fixture);
  assert.deepEqual(events.filter(e => e.event === 'outcome').map(e => [e.id, e.outcome]),
    [['Confirmed Syn','sent-read-timeout'], ['Next Syn','completed']]);
  assert.ok(events.filter(e => e.event === 'retired').every(e => e.groupExited && e.listenerClosed));
  assert.deepEqual(await rows(dir, 'worker-received.jsonl'), [
    { id:'Confirmed Syn', pid:old.pid }, { id:'Next Syn', pid:replacement.pid },
  ]);
});

test('uncertain send stays unresolved, holds the next case and rejects re-entry', async t => {
  const root = await mkdtemp(join(tmpdir(), 'batch-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'uncertain');
  const result = run('uncertain', dir);
  assert.equal(result.status, 2, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'HELD');
  const events = await rows(dir, 'journal.jsonl');
  assert.deepEqual(events.map(e => e.event), ['ready','reserved','retiring','retired','held']);
  assert.equal(events[1].id, 'Uncertain Syn');
  assert.equal(events[4].reason, 'SEND_UNVERIFIED');
  const witness = [{ id:'Uncertain Syn', pid:events[0].pid }];
  assert.deepEqual(await rows(dir, 'worker-received.jsonl'), witness);
  const repeat = run('uncertain', dir);
  assert.equal(repeat.status, 1);
  assert.equal(JSON.parse(repeat.stderr).reason, 'EEXIST');
  assert.deepEqual(await rows(dir, 'journal.jsonl'), events);
  assert.deepEqual(await rows(dir, 'worker-received.jsonl'), witness);
});
