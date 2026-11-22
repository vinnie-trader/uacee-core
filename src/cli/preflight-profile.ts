#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { preflightProfile } from '../validation/semantic-preflight.js';

async function main(): Promise<void> {
  const [path, ...extra] = process.argv.slice(2);
  if (!path || extra.length || path.startsWith('-')) {
    console.error('Usage: npm run preflight:profile -- <profile.json>');
    process.exitCode = 3;
    return;
  }
  try {
    const input: unknown = JSON.parse(await readFile(path, 'utf8'));
    // No real adapters configured by CLI; intentionally fail closed.
    const result = await preflightProfile(input);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.status === 'READY' ? 0 : result.status === 'WARNING' ? 1 : 2;
  } catch (error) {
    console.error(JSON.stringify({ status: 'BLOCKED', error: 'INVALID_INPUT', message: error instanceof Error ? error.message : String(error) }));
    process.exitCode = 3;
  }
}
void main();
