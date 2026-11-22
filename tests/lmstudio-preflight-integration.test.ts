import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { preflightProfile } from '../src/validation/semantic-preflight.js';
import { createLmStudioDiscoveryProbes } from '../src/adapters/lmstudio-discovery.js';

test('real local HTTP discovery connects into preflight, but cannot certify unrelated gates', async () => {
  const server = createServer((req, res) => {
    assert.equal(req.method, 'GET');
    assert.equal(req.url, '/v1/models');
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ data: [{ id: 'local-model-a' }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Expected TCP address');
    const template: unknown = JSON.parse(await readFile(
      new URL('../examples/evaluation-profile.template.json', import.meta.url), 'utf8'));
    const profile = template as {
      from: { model: { id: string }; runtime: { endpoint_ref: string } };
      to: { model: { id: string }; runtime: { endpoint_ref: string } };
    };
    for (const side of ['from', 'to'] as const) {
      profile[side].model.id = 'local-model-a';
      profile[side].runtime.endpoint_ref = 'local';
    }
    const probes = createLmStudioDiscoveryProbes({
      endpoints: { local: `http://127.0.0.1:${address.port}` },
      sideEndpointRefs: { from: 'local', to: 'local' }
    });
    const result = await preflightProfile(profile, probes);
    assert.equal(result.schemaValid, true);
    assert.equal(result.status, 'BLOCKED');
    assert.equal(result.executionReady, false);
    for (const name of ['from.model', 'from.runtime', 'to.model', 'to.runtime'])
      assert.ok(result.verifiedChecks.includes(name), `Expected ${name} to pass`);
    assert.ok(result.findings.some(f => f.code === 'ORACLE_UNVERIFIED'));
    assert.ok(result.findings.some(f => f.code === 'CHECK_UNAVAILABLE'));
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
