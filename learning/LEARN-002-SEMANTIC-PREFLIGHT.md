# LEARN-002 — Semantic preflight is not schema validation

**Date:** 22 November 2026  
**Jira:** [SCRUM-10](https://uacee.atlassian.net/browse/SCRUM-10)  
**PR:** [#2](https://github.com/vinnie-trader/uacee-core/pull/2)  
**PROGRESS:** ON TRACK

## What did we learn?

A JSON document can be perfectly valid according to a schema while containing placeholders for the TO model, unknown model revisions, missing fixtures and unverified independent oracles. Structural validation (SCRUM-9) answers **is the shape correct?** Semantic preflight (SCRUM-10) answers **do we have credible evidence and permissions to begin a comparison?** It does **not** answer whether TO can replace FROM.

## Why fail closed?

A required verification adapter may be absent, return false, or throw. In all three cases we return **BLOCKED**, not READY. For optional telemetry only, an unavailable adapter returns **WARNING**; WARNING also has `executionReady=false` until policy explicitly addresses it. Real model/runtime/network checks are not present in the CLI, so it intentionally cannot claim READY.

## How to inspect it

1. Review `src/validation/semantic-preflight.ts`.
2. Run `npm test` (unit tests supply deterministic probe doubles, not actual model connectivity).
3. Run `npm run preflight:profile -- examples/evaluation-profile.template.json` and expect BLOCKED / exit code 2.
4. Review GitHub Actions results on PR #2. The first CI check failed because `npm run` writes a banner to stdout before JSON; the workflow was changed to call Node/tsx directly when machine-parsing CLI output.
5. Distinguish **unit-test simulation** from a real integration adapter. No claims of production readiness until real probes are integrated and independently verified.

## Review gate

Confirm all tests, CLI output handling and lack of premature READY claims. Human approval is required before merge; post-merge SHA-specific CI evidence precedes Jira Done.
