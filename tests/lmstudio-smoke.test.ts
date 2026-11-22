import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import { smokeInference } from '../src/adapters/lmstudio-smoke.js';

async function serverTest(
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
const config = (baseUrl: string) => ({ baseUrl, modelId: 'qwen-local', prompt: 'Return OK only', maxOutputTokens: 16 });
const respond = (res: ServerResponse, content = 'OK', model = 'qwen-local') => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ model, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }], usage: { prompt_tokens: 4, completion_tokens: 1, total_tokens: 5 } }));
};

test('single bounded POST to localhost returns evidence, never evaluation readiness', async () => {
  let requests = 0;
  await serverTest(async (req, res) => {
    requests++;
    assert.equal(req.method, 'POST');
    assert.equal(req.url, '/v1/chat/completions');
    let body = '';
    for await (const c of req) body += c.toString();
    const value = JSON.parse(body);
    assert.equal(value.model, 'qwen-local');
    assert.equal(value.stream, false);
    assert.equal(value.temperature, 0);
    assert.equal(value.max_tokens, 16);
    assert.deepEqual(value.messages, [{ role: 'user', content: 'Return OK only' }]);
    assert.equal(value.tools, undefined);
    respond(res);
  }, async base => {
    const result = await smokeInference(config(base));
    assert.equal(result.ok, true, JSON.stringify(result));
    if (result.ok) {
      assert.equal(result.status, 'SMOKE_COMPLETED_NOT_EVALUATED');
      assert.equal(result.text, 'OK');
      assert.equal(result.finishReason, 'stop');
      assert.equal(result.usage.totalTokens, 5);
    }
  });
  assert.equal(requests, 1);
});

test('model mismatch is BLOCKED', async () => {
  await serverTest((_req, res) => respond(res, 'OK', 'another-model'), async base => {
    const r = await smokeInference(config(base));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'MODEL_MISMATCH');
  });
});

test('empty assistant response blocks', async () => {
  await serverTest((_req, res) => respond(res, ''), async base => {
    const r = await smokeInference(config(base)); assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'RESPONSE_INVALID');
  });
});

test('malformed JSON and invalid shape block', async () => {
  await serverTest((_req, res) => res.end('bad-json'), async base => {
    const r = await smokeInference(config(base)); assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'RESPONSE_INVALID');
  });
  await serverTest((_req, res) => res.end(JSON.stringify({ choices: [] })), async base => {
    const r = await smokeInference(config(base)); assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'RESPONSE_INVALID');
  });
});

test('HTTP 503 and external redirect block', async () => {
  await serverTest((_req, res) => { res.statusCode = 503; res.end(); }, async base => {
    const r = await smokeInference(config(base)); assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'HTTP_ERROR');
  });
  await serverTest((_req, res) => {
    res.writeHead(302, { location: 'https://example.com/v1/chat/completions' }); res.end();
  }, async base => {
    const r = await smokeInference(config(base)); assert.equal(r.ok, false);
  });
});

test('unresponsive endpoint times out without claiming success', async () => {
  await serverTest((_req, _res) => {}, async base => {
    const r = await smokeInference({ ...config(base), timeoutMs: 40 });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'REQUEST_TIMEOUT');
  });
});

test('oversized response blocks', async () => {
  await serverTest((_req, res) => respond(res, 'x'.repeat(300000)), async base => {
    const r = await smokeInference(config(base)); assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'RESPONSE_TOO_LARGE');
  });
});

test('non-loopback and malformed bases are rejected', async () => {
  for (const baseUrl of [
    'http://localhost:1234', 'http://10.0.0.1:1234',
    'https://127.0.0.1:1234', 'http://127.0.0.1:1234/v1',
    'http://user:pw@127.0.0.1:1234', 'http://127.0.0.1:1234/?q=secret'
  ]) {
    const r = await smokeInference(config(baseUrl));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'LOCAL_ENDPOINT_INVALID');
  }
});

test('bad prompt or token/time limits block before fetch', async () => {
  for (const patch of [
    { prompt: '' }, { prompt: 'x'.repeat(3000) }, { maxOutputTokens: 999 }, { timeoutMs: 0 }, { modelId: '' }
  ]) {
    const r = await smokeInference({ ...config('http://127.0.0.1:1234'), ...patch });
    assert.equal(r.ok, false);
  }
});

test('truncated nonempty content cannot masquerade as a completed smoke response', async () => {
  await serverTest((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({
      model: 'qwen-local', choices: [{
        finish_reason: 'length', message: { role: 'assistant', content: 'partial answer' }
      }]
    }));
  }, async base => {
    const r = await smokeInference(config(base));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'INCOMPLETE_GENERATION');
  });
});

test('reasoning-only output exhausted at token limit is incomplete generation', async () => {
  await serverTest((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({
      model: 'qwen-local', choices: [{
        finish_reason: 'length', message: { role: 'assistant', content: '', reasoning_content: 'internal reasoning' }
      }]
    }));
  }, async base => {
    const r = await smokeInference(config(base));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'INCOMPLETE_GENERATION');
  });
});

test('missing completion reason is blocked rather than treated as finished', async () => {
  await serverTest((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({
      model: 'qwen-local', choices: [{ message: { role: 'assistant', content: 'OK' } }]
    }));
  }, async base => {
    const r = await smokeInference(config(base));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'COMPLETION_UNVERIFIED');
  });
});
