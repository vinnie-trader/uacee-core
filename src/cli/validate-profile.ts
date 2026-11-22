#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { validateProfile } from '../validation/profile-validator.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0].startsWith('-')) {
    console.error('Usage: npm run validate:profile -- <path-to-profile.json>');
    process.exitCode = 2;
    return;
  }
  try {
    const profile: unknown = JSON.parse(await readFile(args[0], 'utf8'));
    const result = await validateProfile(profile);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.valid ? 0 : 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ valid: false, error: 'INVALID_INPUT', message }));
    process.exitCode = 2;
  }
}
void main();
