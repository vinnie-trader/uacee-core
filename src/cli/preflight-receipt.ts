import { createHash } from 'node:crypto';
import { link, mkdtemp, open, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PreflightResult } from '../validation/semantic-preflight.js';

const KIND = 'uacee.semantic-preflight-receipt.v1';
const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const serialize = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
export const preflightExit = (status: PreflightResult['status']) =>
  status === 'READY' ? 0 : status === 'WARNING' ? 1 : 2;

// This receipt identifies the supported repository npm entry point by its local
// bytes. Profile provenance describes the subject and never supplies checker identity.
const sourceFiles = [
  'src/cli/preflight-profile.ts', 'src/cli/preflight-receipt.ts',
  'src/validation/semantic-preflight.ts', 'src/validation/profile-validator.ts',
  'schemas/evaluation-profile-v1.schema.json', 'package.json', 'package-lock.json'
] as const;

async function checkerIdentity(entryUrl: string) {
  const root = new URL('../../', import.meta.url);
  const resolved = [entryUrl, import.meta.url, import.meta.resolve('../validation/semantic-preflight.js'),
    import.meta.resolve('../validation/profile-validator.js')];
  if (resolved.some((url, index) => fileURLToPath(url) !== fileURLToPath(new URL(sourceFiles[index], root)))) {
    throw new Error('Unsupported checker layout');
  }
  const entries = await Promise.all(sourceFiles.map(async path =>
    [path, sha256(await readFile(new URL(path, root)))] as const));
  const require = createRequire(import.meta.url);
  const versions = Object.fromEntries(['tsx', 'ajv', 'ajv-formats'].map(name =>
    [name, (require(name + '/package.json') as { version: string }).version]));
  return { entry: 'preflight:profile', files: Object.fromEntries(entries), node: process.version, versions };
}

export async function writePreflightReceipt(path: string, input: Buffer, result: PreflightResult,
  startedUtc: string, endedUtc: string, entryUrl: string): Promise<string> {
  const text = serialize({
    kind: KIND,
    checker: await checkerIdentity(entryUrl),
    input: { encoding: 'UTF-8', bytes: input.length, sha256: sha256(input) },
    invocation: { startedUtc, endedUtc, exit: preflightExit(result.status), adapters: [] },
    semantic: result,
    stdoutSha256: sha256(serialize(result))
  });
  // Publish complete bytes only. link() fails if a file or symlink already occupies path.
  const temp = await mkdtemp(join(dirname(path), '.preflight-receipt-'));
  try {
    const staged = join(temp, 'receipt');
    const file = await open(staged, 'wx', 0o600);
    try {
      await file.writeFile(text);
      await file.sync();
    } finally {
      await file.close();
    }
    await link(staged, path);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  return sha256(text);
}

/** Reopen bytes from a trusted export, with the receipt digest kept separately. */
export function reopenPreflightReceipt(bytes: Buffer, input: Buffer, trustedSha256: string): PreflightResult {
  if (!/^[0-9a-f]{64}$/.test(trustedSha256) || sha256(bytes) !== trustedSha256) {
    throw new Error('RECEIPT_DIGEST_MISMATCH');
  }
  const receipt = JSON.parse(bytes.toString('utf8'));
  if (receipt?.kind !== KIND || receipt.checker?.entry !== 'preflight:profile' || !receipt.semantic) {
    throw new Error('NOT_SEMANTIC_RECEIPT');
  }
  if (receipt.input?.encoding !== 'UTF-8' || receipt.input.bytes !== input.length ||
      receipt.input.sha256 !== sha256(input)) throw new Error('INPUT_DIGEST_MISMATCH');
  const result = receipt.semantic;
  if (!['READY', 'WARNING', 'BLOCKED'].includes(result.status) ||
      result.executionReady !== (result.status === 'READY') || typeof result.schemaValid !== 'boolean' ||
      !Array.isArray(result.findings) || !Array.isArray(result.verifiedChecks) ||
      receipt.invocation?.exit !== preflightExit(result.status) ||
      receipt.stdoutSha256 !== sha256(serialize(result))) throw new Error('INVALID_SEMANTIC_RECEIPT');
  return result;
}
