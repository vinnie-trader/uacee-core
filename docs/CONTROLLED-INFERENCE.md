# SCRUM-13 — Controlled localhost inference smoke test

**Scope:** one explicitly requested inference against an LM Studio OpenAI-compatible endpoint. This is an integration smoke test, **not** a scored benchmark and **not** evidence that TO should replace FROM.

## Run on your Mac

1. Use an authorised local development checkout of `uacee-core`, after the human-approved PR is merged.
2. Start LM Studio's local API server and confirm exact model ID with `npm run discover:lmstudio -- http://127.0.0.1:1234 qwen3.5-4b-mlx`.
3. Execute a short, non-sensitive prompt with a specific model ID:

```bash
npm ci
npm run smoke:lmstudio -- http://127.0.0.1:1234 qwen3.5-4b-mlx "Reply with exactly OK"
```

The CLI sends a single `POST /v1/chat/completions` with `temperature:0`, `max_tokens:32`, `stream:false`. Only literal IPv4 loopback `http://127.0.0.1:<port>` is allowed, with redirects disabled. Default timeout is 15 seconds (max 60 seconds); prompt max 2048 UTF-8 bytes; response max 256 KiB; output cap max 256 tokens. It does not attach tools, perform filesystem writes or run model agents.

## Evidence

Successful output is `SMOKE_COMPLETED_NOT_EVALUATED` with requested and returned model IDs, generated assistant text, measured local elapsed milliseconds and token usage **only if reported by LM Studio**. Some local models may not support the chosen chat endpoint or may take longer to start; an unsuccessful smoke test returns `BLOCKED` with a code. The adapter requires `finish_reason: stop` and non-empty assistant content; `finish_reason: length` returns `INCOMPLETE_GENERATION` even for non-empty partial content. A missing or unrecognised completion reason returns `COMPLETION_UNVERIFIED`. Transport timeouts return `REQUEST_TIMEOUT` separately from `REQUEST_UNAVAILABLE`. A successful smoke record includes `finishReason: stop`. The adapter does not capture or output reasoning text.

**Limitations:** A successful response does not establish revision/quantisation attestation, context-window capacity, hardware memory fit, model accuracy, independent expected answers, fixture provenance or FROM→TO comparative suitability. Model-specific completion semantics may vary. Never map a successful smoke test automatically to `preflightProfile.executionReady`.

## Automated CI

`tests/lmstudio-smoke.test.ts` uses an actual local Node HTTP test server with simulated LM Studio payloads, testing bounded POST/response, refusal paths, model mismatch and timeouts. GitHub Actions does **not** connect to a developer's Mac or actual model. After local operator evidence is available, record it in Jira with this distinction.
