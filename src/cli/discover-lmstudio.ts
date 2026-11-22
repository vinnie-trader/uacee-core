#!/usr/bin/env node
import { createLmStudioDiscoveryProbes } from '../adapters/lmstudio-discovery.js';

async function main(): Promise<void> {
  const [baseUrl, modelId, ...extra] = process.argv.slice(2);
  if (!baseUrl || !modelId || extra.length) {
    console.error('Usage: npm run discover:lmstudio -- http://127.0.0.1:1234 <exact-model-id>');
    process.exitCode = 3;
    return;
  }
  try {
    const probes = createLmStudioDiscoveryProbes({
      endpoints: { local: baseUrl },
      sideEndpointRefs: { from: 'local', to: 'local' }
    });
    const runtimeReachable = await probes.runtime!('from', {
      name: 'LM Studio', version: 'UNVERIFIED', endpoint_ref: 'local'
    });
    const modelFound = await probes.model!('from', {
      id: modelId, revision: 'UNVERIFIED', quantization: 'UNVERIFIED', context_window_tokens: 256
    });
    const found = runtimeReachable && modelFound;
    console.log(JSON.stringify({
      adapter: 'lmstudio-discovery',
      runtimeReachable, modelFound,
      // Discovery is intentionally insufficient to certify complete preflight readiness.
      executionReady: false,
      status: found ? 'DISCOVERED_NOT_READY' : 'BLOCKED',
      modelId
    }, null, 2));
    process.exitCode = found ? 0 : 2;
  } catch (error) {
    console.error(JSON.stringify({ status: 'BLOCKED', message: error instanceof Error ? error.message : 'Invalid configuration' }));
    process.exitCode = 3;
  }
}
void main();
