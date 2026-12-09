#!/usr/bin/env node
import { isUtf8 } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { preflightProfile } from '../validation/semantic-preflight.js';
import { preflightExit, writePreflightReceipt } from './preflight-receipt.js';

async function main(): Promise<void> {
  const [path, ...extra] = process.argv.slice(2);
  const receiptPath = extra.length === 2 && extra[0] === '--receipt' ? extra[1] : undefined;
  if (!path || path.startsWith('-') || (extra.length && !receiptPath)) {
    console.error('Usage: npm run preflight:profile -- <profile.json> [--receipt <new-file.json>]');
    process.exitCode = 3;
    return;
  }
  try {
    const startedUtc = new Date().toISOString();
    const bytes = await readFile(path);
    if (receiptPath && !isUtf8(bytes)) throw new Error('Expected UTF-8 input');
    const input: unknown = JSON.parse(bytes.toString('utf8'));
    // No real adapters configured by CLI; intentionally fail closed.
    const result = await preflightProfile(input);
    const endedUtc = new Date().toISOString();
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = preflightExit(result.status);
    if (receiptPath) {
      try {
        const receiptSha256 = await writePreflightReceipt(receiptPath, bytes, result, startedUtc, endedUtc, import.meta.url);
        console.error(JSON.stringify({ receiptSha256 }));
      } catch {
        console.error(JSON.stringify({ error: 'RECEIPT_WRITE_FAILED' }));
        process.exitCode = 3;
      }
    }
  } catch (error) {
    console.error(JSON.stringify({ status: 'BLOCKED', error: 'INVALID_INPUT', message: receiptPath
      ? 'Cannot read or parse UTF-8 profile' : error instanceof Error ? error.message : String(error) }));
    process.exitCode = 3;
  }
}
void main();
