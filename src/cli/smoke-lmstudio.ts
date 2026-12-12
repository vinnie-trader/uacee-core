#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { smokeInference, type SmokeDependencies, type InferenceEvidence } from '../adapters/lmstudio-smoke.js';

const usage = 'Usage: npm run smoke:lmstudio -- http://127.0.0.1:1234 EXACT_MODEL_ID "Short safe prompt"';

export async function runSmokeCli(args: string[], deps?: SmokeDependencies):
    Promise<{ exit: number; result?: InferenceEvidence; error?: string }> {
  let mode;
  if (args[0] === '--format') {
    const name = args[1];
    if (name !== 'native-chat' && name !== 'exact-replay') return { exit: 3, error: 'Unknown prompt format.' };
    mode = name;
    args = args.slice(2);
  }
  const [baseUrl, modelId, ...parts] = args;
  if (!baseUrl || !modelId || !parts.length) return { exit: 3, error: usage };
  let result;
  if (mode === 'native-chat') {
    if (parts.length !== 1) return { exit: 3, error: 'Native Chat expects one JSON messages array.' };
    let messages: unknown;
    try { messages = JSON.parse(parts[0]); }
    catch { return { exit: 3, error: 'Invalid messages JSON.' }; }
    result = await smokeInference({ baseUrl, modelId, format: mode, messages }, deps);
  } else {
    result = await smokeInference({ baseUrl, modelId, prompt: parts.join(' '),
      ...(mode === 'exact-replay' ? { format: mode } : {}) }, deps);
  }
  return { exit: result.ok ? 0 : 2, result };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outcome = await runSmokeCli(process.argv.slice(2));
  if (outcome.error) console.error(outcome.error);
  else console.log(JSON.stringify(outcome.result, null, 2));
  process.exitCode = outcome.exit;
}
