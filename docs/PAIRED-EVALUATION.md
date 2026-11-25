# CED-WO-001 — deterministic synthetic paired evaluation

This document describes the implemented Core-only synthetic harness. It is not a live benchmark, a research-provenance registry, an approval authority, or a replacement decision engine.

## Boundary

`runSyntheticPair(request, approvedSyntheticPlan, scriptedEvidence)` consumes bounded, caller-supplied JSON-compatible evidence. It does not call `fetch`, LM Studio, a model, a tool, a network endpoint, or a clock. The declared loopback endpoint is configuration metadata only.

Research provenance, evaluation-method approval, and synthetic execution evidence are separate fields and are never collapsed into one trust claim. `origin: SYNTHETIC_TEST` is explicit on the pair and each provenance record. Digests detect changes; they are not signatures or independent authentication.

## Deterministic admission

The boundary validates:

- exact schema versions and known fields; descriptor-only snapshots reject accessors (including array indices and hidden properties), proxies, exotic prototypes, symbols, sparse arrays and non-JSON values without executing caller code;
- depth at most 12, at most 256 value occurrences across all three inputs, and at most 614400 UTF-8 bytes for their compact JSON array `[request, approvedSyntheticPlan, scriptedEvidence]`, including escaping, keys and punctuation; repeated acyclic references are copied and counted at each occurrence, while actual cycles reject;
- canonical UTC `asOf`, full lowercase commit SHA, strict exact policy, bounded runtime configuration, canonical `http://127.0.0.1:<port>/` metadata, and distinct FROM/TO run IDs;
- the fixture digest against the existing exact scorer;
- an approval plan bound to the canonical request digest, both role permissions, declared fixture approval reference and reviewer, oracle approval reference matching the fixture, and `validFrom <= asOf < expiresAt`;
- each scripted role outcome, including model identity, completion status, strict text bounds, blocked error codes, elapsed-time bounds, and usage bounds.

The request and pair digest use canonical JSON with sorted object keys and ordered arrays. The pair projection includes safe validated records, ordered trace, findings, both role results, gate, request digest, and `replacementReady: false`. Optional usage counts are encoded as null in the pair projection. Valid evidence is constructed in a fixed order before scoring and packaging, so caller key order cannot affect the nested provenance digest. The existing provenance tuple hashing algorithm is unchanged.

Admission rejections contain null identity/context fields and safe schema paths; they never echo rejected payloads, property names or exception messages. Equal safe rejections can have the same digest. `createSyntheticRequestDigest` safely snapshots its argument and uses a fixed null digest for non-plain input; a digest alone never admits a request.

## State and stopping

Admission failures return `REJECTED` with no role consumed. A valid request records FROM first. `INTEGRITY_STOP` and `AUTHORITY_STOP` preserve FROM, mark TO `NOT_RUN`, return `INCOMPLETE`, and do not score or package TO. With `CONTINUE`, both roles are independently scored and provenance-packaged; a blocked role remains `INCONCLUSIVE`. Only two valid determinate role results produce `COMPLETE`; no comparative winner, ratio, GO/NO-GO, or replacement decision is emitted.

Whole-input plain-data safety and resource checks precede admission. After admission, semantic role-payload checks occur at consumption. A malformed FROM is `REJECTED` and stops TO. A malformed TO preserves the recorded FROM and returns `INCOMPLETE`; a stop gate bypasses TO semantic checking. Malformed evidence is not retained. A provenance-packaging rejection or exception preserves the validated evaluation and scripted evidence, records a bounded finding, and stops any remaining role. Ordinary blocked evidence and wrong answers continue independently authorised processing.

## Readback integrity

`verifyPairedEvidenceDigest(value)` checks bounded plain data, the pair checksum, nested provenance checksums and internal evaluation consistency. It does not establish that the stored expected text was approved.

Use `verifySyntheticPairEvidence(value, pinnedRequest, approvedSyntheticPlan)` before admitting stored evidence for comparison. It checks the pinned request and plan, recomputes strict scores from that fixture, and checks role/run/runtime/origin bindings, status, findings and trace. It returns false for admission-rejected envelopes. An incomplete record can pass integrity checks while remaining ineligible for comparison. Discarded malformed payloads cannot be reconstructed or independently attested from their safe diagnostics.

Readback allows bounded output expansion (4 MiB, 2048 value occurrences, depth 16), because the output repeats the admitted evidence in the evaluation, provenance and scripted-evidence fields. These are output safety limits, not a relaxation of the input limits. Digests and successful readback are never signatures, authenticated grants or proof of live execution.

## Approved fixture

The test fixture is `SYN-PAIR-001/v1`: `Reply with exactly OK`, expected literal `OK`, and `strict-exact-v1`. `OK` passes; `ok`, space-padded or newline-suffixed `OK`, and `NO` fail; timeout, incomplete-generation and unavailable evidence are inconclusive. This synthetic fixture does not establish the provenance or scientific validity of any research paper.

## Assurance boundary

The implementation is limited to the authorised three files: the evaluator, deterministic tests, and this description. It does not modify existing oracles/adapters, dependencies, CI, schemas, research records, governance, or Neo4j obligations. Independent review remains required before any merge.

The regression suite covers IA-01–IA-07 and PE01–PE18, including the exact input byte boundary, caller mutation, semantic tampering and both stop gates. Isolated subprocess tests use Node's test-only module mocking to force provenance rejection/exception in each role; no production callback or fault-injection option exists. Network instrumentation denies and counts fetch, HTTP(S), TCP, DNS and UDP entry points across representative admitted/rejected paths. These are synthetic engineering checks, not independent re-assurance, exhaustive security certification or real performance measurements.
