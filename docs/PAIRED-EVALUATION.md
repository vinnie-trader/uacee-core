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

`verifySyntheticPairEvidence(value, pinnedRequest, approvedSyntheticPlan)` checks that the supplied plan permits the pinned request at its declared `asOf`. It recomputes strict scores from the pinned fixture and checks role/run/runtime/origin bindings, status, findings and trace. It returns false for admission-rejected envelopes. An incomplete record can pass verification. Discarded malformed payloads cannot be reconstructed or independently attested from their safe diagnostics.

Use `readSyntheticPairForComparison(value, pinnedRequest, pinnedPlan)` to read stored synthetic outcomes offline. Supply the request and plan independently of the stored evidence. A verified `COMPLETE` pair returns `ok: true`, `pairDigest`, and separate `fromVerdict` and `toVerdict` values (`PASS` or `FAIL`). Other inputs return `ok: false` with `PAIR_INCOMPLETE` for a verified incomplete pair or `EVIDENCE_INVALID` when verification fails. Failure results omit both verdicts and the digest. All results carry `origin: SYNTHETIC_TEST` and `replacementReady: false`.

Two valid plans for the same request can verify the same pair. The envelope binds the request digest and carries no binding to an exact historical plan. The embedded `pairDigest` checks internal consistency. Comparison with an original capture requires a trusted expected digest obtained independently of the stored evidence. A trusted expected pair digest covers canonical evidence fields. Byte-for-byte comparison requires an expected digest of the original serialized bytes.

Readback allows bounded output expansion (4 MiB, 2048 value occurrences, depth 16), because the output repeats the admitted evidence in the evaluation, provenance and scripted-evidence fields. These are output safety limits, not a relaxation of the input limits. Digests and successful readback are never signatures, authenticated grants or proof of live execution.

## Approved fixture

The test fixture is `SYN-PAIR-001/v1`: `Reply with exactly OK`, expected literal `OK`, and `strict-exact-v1`. `OK` passes; `ok`, space-padded or newline-suffixed `OK`, and `NO` fail; timeout, incomplete-generation and unavailable evidence are inconclusive. This synthetic fixture does not establish the provenance or scientific validity of any research paper.

## Assurance boundary

CED-WO-001 originally changed only the evaluator, deterministic tests, and this description. AS-001 G1 separately authorises the synthetic CLI, subprocess tests, bounded CI path correction, and documentation/evidence reconciliation. Existing oracle logic, adapters, dependencies, schemas, research records, governance and Neo4j obligations remain unchanged. Independent review remains required before any merge; G2 and G3 are not approved.

The regression suite covers IA-01–IA-07 and PE01–PE18, including the exact input byte boundary, caller mutation, semantic tampering and both stop gates. Isolated subprocess tests use Node's test-only module mocking to force provenance rejection/exception in each role; no production callback or fault-injection option exists. Network instrumentation denies and counts fetch, HTTP(S), TCP, DNS and UDP entry points across representative admitted/rejected paths. These are synthetic engineering checks, not independent re-assurance, exhaustive security certification or real performance measurements.

## Synthetic CLI demonstration (AS-001)

Run from the repository root using existing dependencies:

```sh
npm run --silent demo:paired -- pass-pass --code-commit "$(git rev-parse HEAD)"
```

The command emits one JSON package on stdout. `--silent` removes npm's script banner when redirecting output. There are no input files, endpoint overrides, tool callbacks, model calls or automatic persistence. `--code-commit` is a required full lowercase SHA-1 **declaration supplied by the caller**; the CLI does not invoke Git or authenticate that declaration. No clock is consulted. The fixed historical `asOf` is simulated, not the process execution time.

| Scenario | Pair state | FROM / TO | Meaning |
|---|---|---|---|
| `pass-pass` | COMPLETE | PASS / PASS | Two scripted exact answers |
| `pass-fail` | COMPLETE | PASS / FAIL | TO preserves literal `OK\n`, which fails strict scoring |
| `timeout` | INCOMPLETE | INCONCLUSIVE / PASS | Scripted FROM timeout retains its code and permits TO |
| `integrity-stop` | INCOMPLETE | PASS / NOT_RUN | Scripted integrity gate stops TO |
| `authority-stop` | INCOMPLETE | PASS / NOT_RUN | Scripted authority gate stops TO; no real revocation check |
| `expired-plan` | REJECTED | NOT_RUN / NOT_RUN | Synthetic expiry equals `asOf`; neither role is consumed |
| `model-mismatch` | INCOMPLETE | PASS / REJECTED | TO has a scripted identity mismatch; malformed evidence is discarded from its role result |

Exit 0 means the demonstration was constructed and its expected readback checks succeeded, including for intentional REJECTED/INCOMPLETE scenarios. It is not a passing evaluation or readiness decision. Invalid arguments return 64 with a bounded JSON error on stderr and no echoed argument data. Unexpected internal failure returns 1. All synthetic outputs retain `replacementReady:false`.

The package carries the pinned request, an explicitly synthetic placeholder plan, fixed scripted inputs, evidence and readback results. `liveModelExecuted:false`, `scientificallyValidated:false`, `SCRIPTED_NO_MODEL`, `SCRIPTED_NOT_MEASURED` and a prominent notice qualify the package. Elapsed values are scripted zeros; empty usage does not imply measured zero token consumption. The generic nested adapter status `SMOKE_COMPLETED_NOT_EVALUATED` is the existing evidence contract, qualified by synthetic origin in every provenance record. The retained fixed scenario inputs are safe authored examples, not arbitrary rejected user payloads.

`checks.pairChecksumValid` checks the evidence envelope. `checks.pinnedReadbackValid` checks against the supplied request/plan and is deliberately false for `expired-plan`. It can be true for INCOMPLETE evidence without making that evidence eligible for a completed comparison. Neither check authenticates the surrounding package, plan, declared commit or real execution. The package has no signature or whole-package checksum. Keep independently trusted pinned inputs for any later admission; do not trust a package merely because it contains its own request and plan.

Two separate processes with identical arguments produce identical output bytes and `evidence.pairDigest`. The subprocess regression tests check this for all seven scenarios, plus mutation, argument redaction and network guards installed before application import but after the TypeScript loader's own local IPC initialization. These checks are bounded instrumentation, not OS-level isolation or exhaustive security assurance.

The fixture source reference is now `synthetic-fixture:SYN-PAIR-001/v1`; its expected literal `OK`, founder approval reference, strict scorer and all baseline assertions are preserved. This labelling correction changes newly computed synthetic fixture digests; it does not rewrite historical records.

See [assurance traceability](AS-001-ASSURANCE.md) and [sprint delivery](AS-001-DELIVERY.md) for results, limitations and independent acceptance gates.

## Replay a retained comparison

```sh
npm run --silent replay:paired -- pair.json bindings.json "$TRUSTED_PAIR_DIGEST"
```

Set `TRUSTED_PAIR_DIGEST` to the independently retained canonical pair digest. Supply the raw evidence object in the first local file and independently retained `{"request": …, "plan": …}` in the second. The request includes the pinned fixture and oracle. Use trusted local paths to regular UTF-8 JSON files, up to 4 MiB for the pair (the library output budget) and 1 MiB for the bindings. Ordinary OS path resolution applies, including symlinks and network-mounted files. The CLI provides no filesystem sandbox; choose trusted local storage for offline replay. The command reads locally and prints one JSON line to stdout.

A verified complete comparison exits 0 and returns the canonical digest and both verdicts, including a legitimate FAIL. All results carry `origin: SYNTHETIC_TEST` and `replacementReady: false`. Failure output contains only those labels, `ok: false` and a code. Exit 64 means `USAGE_INVALID`; exit 65 means `INPUT_INVALID`, `EVIDENCE_INVALID` or `DIGEST_MISMATCH`; exit 66 means the reader verified incomplete evidence (`PAIR_INCOMPLETE`).

The canonical digest covers the library's evidence fields. JSON formatting can change without changing that digest. Verify an independently retained hash of the file bytes separately if exact serialization matters. Treat the digest as an integrity comparison only. It authenticates neither a grant nor the identity of the historical plan; multiple valid plans may verify the same pair. Obtain the trusted digest and bindings independently of the evidence being admitted.

For a single planned pair, request a denominator-labelled synthetic report:

```sh
npm run --silent replay:paired -- --report pair.json bindings.json "$TRUSTED_PAIR_DIGEST"
```

The report checks the external digest before exposing accounting. A verified incomplete pair exits 66 with planned 1, matched 0, role-specific exclusions and null paired percentages and delta. Completed pairs exit 0 with matched 1, each role's pass percentage, and TO minus FROM in percentage points. A completed FAIL/FAIL has two zero percentages and zero delta. These fields describe one retained pair. The default three-argument replay contract still applies without the flag.

## Replay a retained synthetic suite

```sh
npm run --silent demo:multipair
npm run --silent replay:multipair -- manifest.json trusted.json evidence.json
```

The demo produces the scripted Firefly rehearsal. The replay command accepts three separate files:

| File | Contents |
| --- | --- |
| Manifest | A `proof-1` object with `comparisonId`, `fixtureSetId`, `fixtureSetRevision`, and ordered `slots`. Each slot contains the pinned single-pair `request` and `plan`. |
| Trusted metadata | An object with `manifestDigest` (SHA-256 of the exact manifest bytes, prefixed by `sha256:`), `receipts` (an array of `{pairId, digest}`), and `exclusions` (an array of `{pairId, reason}`). Source these independently of the submitted evidence. |
| Submitted evidence | An array of `{pairId, evidence}` envelopes. Each body uses the existing retained synthetic pair format. |

The manifest supports up to 64 unique fixtures with distinct pair and role run IDs and a consistent declared configuration for each role. Use trusted local paths to regular UTF-8 files. The limits are 512 KiB for the manifest, 64 KiB for the trusted metadata, and 16 MiB for the submitted evidence. Use JSON objects with unique member names. The CLI uses ordinary local filesystem path resolution.

The report lists each planned slot in manifest order. Rates are for matched pairs only, including legitimate FAIL/FAIL results. Zero matched pairs yields `matchedOnly: null`. `excluded` counts every unmatched slot and the report distinguishes:

- `VERIFIED_INCOMPLETE` with role-specific reasons. Verified scripted timeouts and image blocks use `TIMEOUT` and `BLOCKED_IMAGE`. Other inconclusive codes remain `INCONCLUSIVE`.
- `MISSING` for an absent body, with `MISSING_RECEIPT` or `MISSING_EVIDENCE` depending on whether there is a trusted receipt.
- `DECLARED_EXCLUSION` for a separately recorded reason: `BLOCKED_IMAGE`, `TIMEOUT`, `UNVERIFIED_INPUT`, `MISSING_RECEIPT`, or `AMBIGUOUS_ATTEMPT`. An unresolved attempt may be declared ambiguous only without a submitted body or trusted receipt. A duplicate submission is an input error.

Exit 0 means accounting succeeded. Exit 64 means invalid invocation. Exit 65 means input, binding or integrity validation failed. Failures expose one JSON code with the synthetic labels and no metrics or submitted values. Reports remain `SYNTHETIC_TEST` with `replacementReady: false`. The commands use scripted or retained evidence and make no model calls.
