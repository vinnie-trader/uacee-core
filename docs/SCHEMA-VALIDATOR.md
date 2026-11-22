# SCRUM-9 — Evaluation Profile Validator (implementation)

## Purpose
TypeScript/Node 22 validator for UACEE FROM→TO comparison profiles using JSON Schema 2020-12 (Ajv + ajv-formats). **This does not decide whether a model should be migrated or if a profile is execution-ready.** That is the separate semantic preflight and evaluation work in SCRUM-10.

## Commands
```bash
npm install
npm run typecheck
npm test
npm run validate:profile -- examples/evaluation-profile.template.json
```

CLI exit codes: **0** = structurally valid; **1** = structural violations; **2** = unreadable or malformed input / wrong usage. JSON output includes `executionReady: false` even for structurally valid profiles.

## Deliberate semantic boundary
The example profile includes `TO-NOT-SELECTED`, `UNKNOWN` model revision, `PENDING` oracle and unpinned source; these strings pass schema rules but **must be blocked by semantic preflight**. Do not use a successful validator exit code as permission to execute a benchmark.

## Proof and caveats
Automated tests cover good structure, missing required fields, malformed types, bounds, duplicate fixtures, unknown properties, prohibited repository writes and mandatory sandbox. GitHub Actions runs type checking/tests on changes.

The dependency graph is committed in `package-lock.json` (npm lockfile v3); GitHub Actions uses `npm ci` to verify it exactly. A green CI run demonstrates typecheck, unit tests and structural profile-validation command at its recorded commit. This remains **structural validation only**, not semantic execution readiness. Consult the relevant GitHub Actions run and Jira ticket before claiming milestone acceptance.
