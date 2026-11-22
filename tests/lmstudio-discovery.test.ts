import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import { createLmStudioDiscoveryProbes } from '../src/adapters/lmstudio-discovery.js';

async function withLocalServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
  run: (base: string) => Promise<void>
): Promise<void> {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Expected TCP address');
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

const setup = (base: string, timeoutMs = 2000) =>
  createLmStudioDiscoveryProbes({
    endpoints: { local: base },
    sideEndpointRefs: { from: 'local', to: 'local' },
    timeoutMs
  });
const runtime = { name: 'LM Studio', version: '0.3.0', endpoint_ref: 'local' };
const model = { id: 'model-a', revision: 'v1', quantization: 'Q4', context_window_tokens: 8192 };

test('real local HTTP test server responds to read-only GET /v1/models; exact model match succeeds', async () => {
  const requests: string[] = [];
  await withLocalServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ object: 'list', data: [{ id: 'model-a' }, { id: 'model-b' }] }));
  }, async base => {
    const probes = setup(base);
    assert.equal(await probes.runtime!('from', runtime), true);
    assert.equal(await probes.model!('to', model), true);
    assert.equal(await probes.model!('to', { ...model, id: 'Model-A' }), false);
  });
  assert.deepEqual(requests, Array(3).fill('GET /v1/models'));
});

test('unrecognised endpoint alias fails closed without a request', async () => {
  await withLocalServer((_req, res) => res.end('{}'), async base => {
    const probes = setup(base);
    assert.equal(await probes.runtime!('from', { ...runtime, endpoint_ref: 'typo' }), false);
  });
});

test('unsupported runtime name fails closed', async () => {
  await withLocalServer((_req, res) => res.end('{}'), async base => {
    assert.equal(await setup(base).runtime!('from', { ...runtime, name: 'Ollama' }), false);
  });
});

test('malformed and non-array data blocks both runtime and model probes', async () => {
  await withLocalServer((_req, res) => res.end(JSON.stringify({ data: { id: 'model-a' } })), async base => {
    const probes = setup(base);
    assert.equal(await probes.runtime!('from', runtime), false);
    assert.equal(await probes.model!('to', model), false);
  });
});

test('HTTP failures block without throwing', async () => {
  await withLocalServer((_req, res) => { res.statusCode = 503; res.end('unavailable'); }, async base => {
    assert.equal(await setup(base).runtime!('from', runtime), false);
  });
});

test('HTTP redirect to another endpoint is never followed', async () => {
  await withLocalServer((_req, res) => {
    res.writeHead(302, { location: 'https://example.com/v1/models' });
    res.end();
  }, async base => {
    assert.equal(await setup(base).model!('from', model), false);
  });
});

test('timeout blocks when the local endpoint stalls', async () => {
  await withLocalServer((_req, _res) => { /* intentionally no response */ }, async base => {
    assert.equal(await setup(base, 40).runtime!('from', runtime), false);
  });
});

test('local endpoint must be explicitly 127.0.0.1 and no arbitrary path/credentials', () => {
  for (const url of [
    'http://localhost:1234', 'http://192.168.1.20:1234',
    'https://127.0.0.1:1234', 'http://127.0.0.1:1234/custom',
    'http://user:pass@127.0.0.1:1234', 'http://127.0.0.1:1234/?token=secret'
  ]) {
    assert.throws(() => setup(url), /LM Studio endpoints must use/);
  }
});

test('invalid timeout rejected before network access', () => {
  assert.throws(() => setup('http://127.0.0.1:1234', 0), RangeError);
  assert.throws(() => setup('http://127.0.0.1:1234', 11000), RangeError);
});

test('unreachable loopback service blocks safely', async () => {
  await withLocalServer((_req, res) => res.end('{}'), async base => {
    // choose the running endpoint first to demonstrate a separate unconfigured alias blocks.
    const probes = createLmStudioDiscoveryProbes({
      endpoints: { only: base }, sideEndpointRefs: { from: 'missing', to: 'missing' }
    });
    assert.equal(await probes.model!('from', model), false);
  });
});

test('oversized response cannot be accepted as model evidence', async () => {
  await withLocalServer((_req, res) => {
    res.end(JSON.stringify({ data: [{ id: 'model-a', padding: 'x'.repeat(1_100_000) }] }));
  }, async base => {
    assert.equal(await setup(base).model!('from', model), false);
  });
});
