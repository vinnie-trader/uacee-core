import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import test from 'node:test';
import { handleProfile } from '../src/cli/serve-preflight.js';

test('local profile HTTP contract', async t => {
  const server = createServer(handleProfile).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) =>
    server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object' && address.address === '127.0.0.1');
  const url = 'http://127.0.0.1:' + address.port;

  for (const fixture of ['missing', 'placeholder', 'populated']) {
    for (const route of ['validate', 'preflight']) {
      await t.test(fixture + ' /' + route, async () => {
        const file = 'tests/fixtures/local-preflight/' + fixture + '.json';
        const cli = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/' + route + '-profile.ts', file], { encoding: 'utf8' });
        assert.equal(cli.status, route === 'preflight' ? 2 : Number(fixture === 'missing'), cli.stderr);
        const response = await fetch(url + '/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: await readFile(file, 'utf8') });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        const result = await response.json();
        assert.deepEqual(result, JSON.parse(cli.stdout));
        assert.equal(result.executionReady, false);
        if (route === 'preflight') {
          assert.equal(result.status, 'BLOCKED');
          assert.deepEqual(result.verifiedChecks, []);
        }
      });
    }
  }
  for (const [path, method, type, body, status, code] of [
    ['/execute', 'POST', 'application/json', '{}', 404, 'UNKNOWN_ROUTE'],
    ['/validate', 'GET', 'application/json', undefined, 405, 'POST_REQUIRED'],
    ['/validate', 'POST', 'text/plain', '{}', 415, 'JSON_REQUIRED'],
    ['/validate', 'POST', 'application/json', '{', 400, 'INVALID_JSON'],
    ['/preflight', 'POST', 'application/json', Buffer.from([34, 255, 34]), 400, 'INVALID_JSON'],
    ['/preflight', 'POST', 'application/json', ' '.repeat(65537), 413, 'BODY_TOO_LARGE'],
  ] as const) {
    await t.test(method + ' ' + path + ' ' + code, async () => {
      const response = await fetch(url + path, { method, headers: { 'Content-Type': type }, body });
      assert.equal(response.status, status);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await response.json(), { code, executionReady: false });
    });
  }
  await t.test('oversize chunked request', async () => {
    const req = request(url + '/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
    const response = once(req, 'response');
    req.write(' '.repeat(65536));
    req.end('x');
    const [res] = await response;
    assert.equal(res.statusCode, 413);
    let body = '';
    for await (const chunk of res) body += chunk;
    assert.deepEqual(JSON.parse(body), { code: 'BODY_TOO_LARGE', executionReady: false });
  });
});
