# SCRUM-12 — Local LM Studio discovery adapter

## What this milestone proves

A read-only adapter queries the *configured local* LM Studio OpenAI-compatible `GET /v1/models` endpoint. The response must have `data` as an array of objects with non-empty string `id` properties. The model probe requires an **exact case-sensitive ID match**. The runtime probe verifies the model-listing API responds with valid shape. It does **not** independently establish the LM Studio version, model revision, quantization or hardware fit.

## Local demonstration (on the computer running LM Studio)

Enable the local API server in LM Studio, then run from a trusted checkout:

```bash
npm ci
npm run discover:lmstudio -- http://127.0.0.1:1234 YOUR-EXACT-MODEL-ID
```

The default LM Studio port is often 1234, but configure your actual local port. The command makes only GET requests to `/v1/models`; it does not load a model, run inference, write a repository or access GitHub. The exact ID is available from the local model-listing response. The output explicitly contains `executionReady: false` even on success. Exit 0 means **discovered**, NOT **READY**. Exit 2 means unverified, exit 3 means invalid configuration.

## Library integration

```ts
import { createLmStudioDiscoveryProbes } from './src/adapters/lmstudio-discovery.js';
import { preflightProfile } from './src/validation/semantic-preflight.js';

const probes = createLmStudioDiscoveryProbes({
  endpoints: { 'from-local': 'http://127.0.0.1:1234', 'to-local': 'http://127.0.0.1:1234' },
  sideEndpointRefs: { from: 'from-local', to: 'to-local' },
  timeoutMs: 2000
});
const result = await preflightProfile(profile, probes);
// Will remain BLOCKED until all OTHER required probes/evidence are supplied.
```

The aliases must agree with `profile.from.runtime.endpoint_ref` / `profile.to.runtime.endpoint_ref`. The factory supplies only `model` and `runtime` adapters. Other preflight probes still fail closed.

## Security and scope

- Only URLs using literal `http://127.0.0.1:<port>` with no extra path, query, fragment, or credentials are accepted. Unknown aliases fail closed, redirects are never followed.
- The request is bounded by a 1–10-second configurable timeout (default 2 seconds) and 1 MiB response-size limit.
- Malformed JSON, missing model IDs, HTTP errors and timeouts return `false` without leaking response bodies.
- The local model-listing API provides **discovery evidence**, not cryptographically attested provenance. Do not treat returned model IDs as proof of model bits, revision or quantization. Version/rights/oracle/hardware/sandbox checks remain separate mandatory gates.
- No live LM Studio connection is available from GitHub Actions. Tests use an actual `127.0.0.1` in-process HTTP server and make no claims about your workstation.

## Verification

```bash
npm run typecheck
npm test
```

Review PR CI and link exact evidence to Jira before requesting human approval/merge. No product scope expansion beyond first local runtime discovery.
