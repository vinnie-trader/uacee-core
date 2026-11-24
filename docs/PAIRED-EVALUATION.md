# CED-WO-001 — deterministic synthetic paired evaluation

This document describes the implemented Core-only synthetic harness. It is not a live benchmark, a research-provenance registry, an approval authority, or a replacement decision engine.

## Boundary

`runSyntheticPair(request, approvedSyntheticPlan, scriptedEvidence)` consumes bounded, caller-supplied JSON-compatible evidence. It does not call `fetch`, LM Studio, a model, a tool, a network endpoint, or a clock. The declared loopback endpoint is configuration metadata only.

Research provenance, evaluation-method approval, and synthetic execution evidence are separate fields and are never collapsed into one trust claim. `origin: SYNTHETIC_TEST` is explicit on the pair and each provenance record. Digests detect changes; they are not signatures or independent authentication.

## Deterministic admission

The boundary validates:

- exact schema versions, known fields, plain data, accessor/cycle/sparse-array rejection, bounded depth and node count, and the 600 KiB input budget;
- canonical UTC `asOf`, full lowercase commit SHA, strict exact policy, bounded runtime configuration, canonical `http://127.0.0.1:<port>/` metadata, and distinct FROM/TO run IDs;
- the fixture digest against the existing exact scorer;
- an approval plan bound to the canonical request digest, both role permissions, the fixture/oracle approval reference, reviewer, and `validFrom <= asOf < expiresAt`;
- each scripted role outcome, including model identity, completion status, strict text bounds, blocked error codes, elapsed-time bounds, and usage bounds.

The request and pair digest use canonical JSON with sorted object keys and ordered arrays. The pair projection includes safe validated records, ordered trace, findings, both role results, gate, request digest, and `replacementReady: false`.

## State and stopping

Admission failures return `REJECTED` with no role consumed. A valid request records FROM first. `INTEGRITY_STOP` and `AUTHORITY_STOP` preserve FROM, mark TO `NOT_RUN`, return `INCOMPLETE`, and do not score or package TO. With `CONTINUE`, both roles are independently scored and provenance-packaged; a blocked role remains `INCONCLUSIVE`. Only two valid determinate role results produce `COMPLETE`; no comparative winner, ratio, GO/NO-GO, or replacement decision is emitted.

## Approved fixture

The test fixture is `SYN-PAIR-001/v1`: `Reply with exactly OK`, expected literal `OK`, and `strict-exact-v1`. `OK` passes; `ok`, space-padded `OK`, and `NO` fail; timeout and unavailable evidence are inconclusive. This synthetic fixture does not establish the provenance or scientific validity of any research paper.

## Assurance boundary

The implementation is limited to the authorised three files: the evaluator, deterministic tests, and this description. It does not modify existing oracles/adapters, dependencies, CI, schemas, research records, governance, or Neo4j obligations. Independent review remains required before any merge.
