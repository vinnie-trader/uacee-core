import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { reportSyntheticMultiPair } from '../evaluation/synthetic-multipair-proof.js';

const manifestByteLimit = 512 * 1024;
const trustByteLimit = 64 * 1024;
const evidenceByteLimit = 16 * 1024 * 1024;
const maxSlots = 64;
const labels = { origin: 'SYNTHETIC_TEST', replacementReady: false } as const;

function readUtf8(path: string, limit: number) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) throw new Error();
    const buffer = Buffer.alloc(limit + 1);
    let length = 0;
    while (length <= limit) {
      const count = readSync(fd, buffer, length, buffer.length - length, null);
      if (count === 0) break;
      length += count;
    }
    if (length > limit) throw new Error();
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, length));
  } finally {
    closeSync(fd);
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readEntries(value: unknown, field: 'digest' | 'reason') {
  if (!Array.isArray(value) || value.length > maxSlots) return null;
  const entries = new Map<string, string>();
  for (const row of value) {
    if (!object(row) || Object.keys(row).length !== 2 ||
        typeof row.pairId !== 'string' || typeof row[field] !== 'string' ||
        entries.has(row.pairId)) return null;
    entries.set(row.pairId, row[field]);
  }
  return entries;
}

function fail(code: string, exitCode: number) {
  console.log(JSON.stringify({ ...labels, ok: false, code }));
  process.exitCode = exitCode;
}

function main(args: string[]) {
  if (args.length !== 3 || args.some(path => !path || /^[a-z][a-z0-9+.-]*:\/\//i.test(path))) {
    return fail('USAGE_INVALID', 64);
  }
  const [manifestPath, trustPath, evidencePath] = args;
  try {
    const manifest = readUtf8(manifestPath, manifestByteLimit);
    const trust: unknown = JSON.parse(readUtf8(trustPath, trustByteLimit));
    if (!object(trust) || Object.keys(trust).length !== 3 || typeof trust.manifestDigest !== 'string') {
      return fail('TRUST_INVALID', 65);
    }
    const receipts = readEntries(trust.receipts, 'digest');
    if (!receipts) return fail('RECEIPT_INVALID', 65);
    const exclusions = readEntries(trust.exclusions, 'reason');
    if (!exclusions) return fail('EXCLUSION_INVALID', 65);
    const evidence: unknown = JSON.parse(readUtf8(evidencePath, evidenceByteLimit));
    const result = reportSyntheticMultiPair(manifest, trust.manifestDigest, receipts, evidence, exclusions);
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 65;
  } catch {
    fail('INPUT_INVALID', 65);
  }
}

main(process.argv.slice(2));
