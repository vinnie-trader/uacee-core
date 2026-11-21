# Evaluation Profile v1.0 — Implementation and validation plan

**Status: SCHEMA DRAFT COMMITTED; NOT YET VERIFIED OR APPROVED.**

This machine-readable JSON Schema establishes the FROM→TO comparison contract. Its structural validation **must not** be confused with execution readiness or a defensible migration recommendation.

## First implementation checks
- Parse JSON Schema Draft 2020-12 with a standards-compatible validator (e.g. Ajv 2020), including date-time format support.
- Positive test: the example meets structural schema.
- Negative tests: missing TO, missing oracle, write access=true, bad metric bounds, incorrect field types, unexpected fields, duplicate fixtures.
- Semantic preflight: reject placeholder TO; verify exact model revision/runtime; validate actual endpoint, source rights, independent oracle and source hash, sandbox and memory fit.
- Capture a versioned, repeatable report and enforce non-deceptive outcomes: GO / CONDITIONAL GO / NO-GO / INSUFFICIENT EVIDENCE.
- **Thresholds in the example are proposals**, not approved production limits.

## Known gaps
The example's TO model is intentionally unselected; oracle and fixture files do not yet exist; source commit and harness version aren't pinned; exact model revision, quantization and runtime version require confirmation. Therefore the example is an *incomplete planning fixture*, **not READY**.

## Progress alignment
The contract exists solely to evaluate whether a TO model can replace FROM for the requested tasks. Local-versus-CI diagnostics is a possible later benchmark fixture, not the product.

Next: implement structural validator and semantic preflight, then build independently verifiable golden fixtures.
