#!/usr/bin/env node
import { smokeInference } from '../adapters/lmstudio-smoke.js';

const [baseUrl, modelId, ...promptParts] = process.argv.slice(2);
if (!baseUrl || !modelId || promptParts.length === 0) {
  console.error('Usage: npm run smoke:lmstudio -- http://127.0.0.1:1234 EXACT_MODEL_ID "Short safe prompt"');
  process.exitCode = 3;
} else {
  const result = await smokeInference({ baseUrl, modelId, prompt: promptParts.join(' ') });
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.ok ? 0 : 2;
}
