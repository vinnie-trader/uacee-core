# LEARN-003 — Discovering a model is not certifying execution readiness

**Date:** 22 November 2026  
**Jira:** [SCRUM-12](https://uacee.atlassian.net/browse/SCRUM-12)

## What

We connected a read-only LM Studio `GET /v1/models` discovery adapter to the SCRUM-10 preflight probe interface. All test HTTP calls are to in-process local servers, not real developer LM Studio.

## Why

Schema validation checks data shape. Semantic preflight checks whether the required evidence and permissions exist. Model discovery verifies only that a configured local server exposes a particular exact model ID; it does not independently verify model revision, quantization, readiness or fitness.

## How

Review `src/adapters/lmstudio-discovery.ts`, its localhost-only URL/timeout/redirect/response guards, and `tests/lmstudio-preflight-integration.test.ts`. Run `npm test` and inspect GitHub Actions. Try the documented discovery CLI on a workstation where LM Studio's API server is running.

## Evidence and limitations

CI uses local HTTP mock servers, with real HTTP transport but simulated LM Studio payloads. No actual workstation connection, inference, benchmark or hardware certification is proven. Human-reviewed merge and post-merge CI are required before Jira completion.
