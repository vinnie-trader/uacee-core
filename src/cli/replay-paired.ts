import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { readSyntheticPairForComparison, reportSyntheticPair } from '../evaluation/paired-evaluator.js';

const pairByteLimit = 4 * 1024 * 1024;
const bindingsByteLimit = 1024 * 1024;
const labels = { origin: 'SYNTHETIC_TEST', replacementReady: false } as const;

function readJson(path: string, limit: number) {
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
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length)));
  } finally {
    closeSync(fd);
  }
}

function fail(code: string, exitCode: number) {
  console.log(JSON.stringify({ ...labels, ok: false, code }));
  process.exitCode = exitCode;
}

function main(args: string[]) {
  const report = args.length === 4 && args[0] === '--report';
  if (report) args = args.slice(1);
  const [pairPath, bindingsPath, digest] = args;
  if (args.length !== 3 || !pairPath || !bindingsPath ||
      [pairPath, bindingsPath].some(path => /^[a-z][a-z0-9+.-]*:\/\//i.test(path)) ||
      !/^sha256:[0-9a-f]{64}$/.test(digest) || digest.length !== 71) {
    return fail('USAGE_INVALID', 64);
  }
  try {
    const evidence = readJson(pairPath, pairByteLimit);
    const bindings = readJson(bindingsPath, bindingsByteLimit);
    if (report) {
      const result = reportSyntheticPair(evidence, bindings.request, bindings.plan, digest);
      console.log(JSON.stringify({ ...labels, ...result }));
      if (!result.ok) process.exitCode = result.code === 'PAIR_INCOMPLETE' ? 66 : 65;
      return;
    }
    const result = readSyntheticPairForComparison(evidence, bindings.request, bindings.plan);
    if (!result.ok) return fail(result.reason, result.reason === 'PAIR_INCOMPLETE' ? 66 : 65);
    if (result.pairDigest !== digest) return fail('DIGEST_MISMATCH', 65);
    console.log(JSON.stringify(result));
  } catch {
    fail('INPUT_INVALID', 65);
  }
}

main(process.argv.slice(2));
