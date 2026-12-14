import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { validateProfile } from '../validation/profile-validator.js';
import { preflightProfile, type PreflightProbes } from '../validation/semantic-preflight.js';

const byteLimit = 64 * 1024;

export async function handleProfile(
  req: IncomingMessage, res: ServerResponse, readSavedPair?: (bytes: Buffer) => object | null,
  probes?: PreflightProbes,
): Promise<void> {
  function send(status: number, body: string) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Connection': 'close',
      ...(status === 405 ? { Allow: 'POST' } : {}),
    });
    res.end(body);
  }
  function fail(status: number, code: string) {
    send(status, JSON.stringify({ code, executionReady: false }));
  }
  const evaluate = req.url === '/validate' ? validateProfile
    : req.url === '/preflight' ? (profile: unknown) => preflightProfile(profile, probes) : undefined;
  const reader = req.url === '/saved-pair' ? readSavedPair : undefined;
  if (!evaluate && !reader) return fail(404, 'UNKNOWN_ROUTE');
  if (req.method !== 'POST') return fail(405, 'POST_REQUIRED');
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail(415, 'JSON_REQUIRED');
  }
  if (Number(req.headers['content-length']) > byteLimit) return fail(413, 'BODY_TOO_LARGE');

  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > byteLimit) return fail(413, 'BODY_TOO_LARGE');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (reader) {
      const saved = reader(bytes);
      return saved ? send(200, JSON.stringify(saved)) : fail(422, 'SAVED_PAIR_NOT_VERIFIED');
    }
    let profile: unknown;
    try {
      profile = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      return fail(400, 'INVALID_JSON');
    }
    const body = JSON.stringify(await evaluate!(profile));
    if (Buffer.byteLength(body) > byteLimit) return fail(422, 'RESULT_TOO_LARGE');
    send(200, body);
  } catch {
    if (!res.destroyed && !res.headersSent) fail(500, 'PREFLIGHT_ERROR');
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = createServer(handleProfile);
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    if (address && typeof address === 'object') console.log('http://127.0.0.1:' + address.port);
  });
}
