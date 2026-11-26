# AS-001 — Phase C sprint delivery

**Engineering delivery accepted at G2 for the bounded synthetic evaluation scope. G3 remains unauthorised.**

G1: founder explicitly approved AC1–AC7 and autonomous in-scope design, implementation, investigation, testing, documentation and local commits in the AS-001 Sprint Authorisation conversation. No standing grant, merge authority or next sprint is inferred. This report is AI self-review; it does not declare independent acceptance or model readiness.

## Objective and completion

Deliver an assurance-ready, reproducible synthetic paired evaluation journey, close the bounded CI path gap, and reconcile evidence/documentation while preserving scientific and governance obligations. AC1–AC7 have local engineering deliverables; external assurance gates remain open. The detailed [acceptance matrix](AS-001-ASSURANCE.md#as-001-acceptance-traceability) maps each criterion to source, tests and evidence.

## Git and implementation

| Reference | Exact value / status |
|---|---|
| Repository | `vinnie-trader/uacee-core` |
| Branch | `feat/ced-wo-001-synthetic-paired-evaluation` |
| Approved starting head | `b90c92230f9394b73fb6f192a7c98fe89839a74e` |
| Earlier CED implementation | `d070a186b56c17ec2535b69d5e696b85cc442a62` |
| AS-001 implementation commit | `bcd1ccbf991da32d901139d39e9ae45186d8ec6e` — `SCRUM-7 AS-001: add reproducible synthetic paired CLI` |
| Documentation/evidence commit | The subsequent local `SCRUM-7 AS-001: record sprint evidence and assurance handover` commit containing this report; resolve from local Git history. Its exact final delivery SHA is supplied in the accompanying Phase C handover. A document cannot embed the hash of its own containing commit. |
| Remote main at Phase A refresh | `82cc8c9417270d38ff23a1b850528ac3f60d0f44` |
| Remote status | `git fetch --no-prune origin` succeeded without changing checkout; GitHub reported no open Core PRs, main unprotected and zero workflow runs at that exact main SHA. No sprint push, merge or deployment performed. |

The new CLI constructs seven authored scripts and calls the unchanged paired evaluator. It emits an explicit synthetic package, checks JSON readback, and requires a caller-declared full commit. All runs retain `replacementReady:false`. The suite adds twelve subprocess/integrity tests. Only two CI push paths were added. Existing dependency declarations, lockfile, schemas, adapters, scoring algorithms, core evaluation source and governance/research files are unchanged from the approved starting head.

## Decisions and rationale

1. **Thin fixed-scenario CLI:** reused the pure coordinator/scorer/provenance APIs rather than adding live orchestration, arbitrary file parsing or a second scoring algorithm. This keeps the journey bounded and reproducible.
2. **Explicit declarations:** the commit is supplied by the caller; the simulated timestamp is fixed; plan reviewer is visibly a synthetic placeholder. No shell/Git invocation, wall clock, authenticated authority or runtime attestation is added to the CLI.
3. **No performance fiction:** scripted elapsed values are zero and usage is empty, qualified as unmeasured. Packages and documentation explicitly deny live execution and scientific validation.
4. **Readback before output:** existing checksum and pinned semantic verification run after JSON serialization. Intentional admission rejection has valid envelope integrity and false pinned admission; INCOMPLETE records remain incomplete even if integrity passes.
5. **Test fidelity:** baseline assertions remain intact. The single original-test edit corrects the source label, which deliberately changes new synthetic fixture digests rather than modifying historical evidence.
6. **Instrumentation boundary:** initialize the TypeScript loader before application network guards; loader IPC is disclosed and excluded. No application bypass, counter reset or relaxed zero-call assertion was introduced.
7. **No runtime installation:** Node 22 was investigated through available installations and official capability documentation; execution remains unverified. Existing CI target and engine declaration were preserved.

## Files and components changed

| Area | Files / components |
|---|---|
| CLI | [demo-synthetic-pair.ts](../src/cli/demo-synthetic-pair.ts); `demo:paired` in [package.json](../package.json) |
| Tests | New [synthetic-pair-cli.test.ts](../tests/synthetic-pair-cli.test.ts); source-label-only correction in [paired-evaluator.test.ts](../tests/paired-evaluator.test.ts) |
| CI | [.github/workflows/profile-validation.yml](../.github/workflows/profile-validation.yml): add evaluation/adapters push paths only |
| Product/architecture documentation | [README](../README.md), [paired evaluation](PAIRED-EVALUATION.md), [architecture overview](ARCHITECTURE-OVERVIEW.md), [component catalogue](COMPONENT-CATALOGUE.md) |
| Findings | [Catalogue index](../defect-catalogue/README.md), [AS-001 findings](../defect-catalogue/AS-001.md), dated addendum to [SCRUM-13](../defect-catalogue/SCRUM-13.md) |
| Handover/learning | [Resume](../ops/UACEE-RESUME.md), [learning index](../learning/README.md), [LEARN-005](../learning/LEARN-005-SYNTHETIC-EVIDENCE.md) |
| Delivery/assurance | This report; [AC/IA/PE matrix and independent checklist](AS-001-ASSURANCE.md) |
| Evidence | [Full tests](evidence/AS-001/npm-test.txt), [typecheck](evidence/AS-001/typecheck.txt), [verification manifest](evidence/AS-001/verification.json), [synthetic packages](evidence/AS-001/scenarios.json), [environment/rework history](evidence/AS-001/environment-history.json), [measured telemetry](evidence/AS-001/telemetry.json) |

## Actual tests and verification

| Execution | Actual result | Evidence / limitation |
|---|---|---|
| Phase A restricted baseline | 110 tests: 89 pass, 21 fail | All reported loopback `listen EPERM`; transcript summary retained, not replaced by fabricated raw logs |
| Phase A permitted baseline, same code | 110 pass, zero fail/skip | Bundled runtime rerun, then normal Node 24.21.0/npm 11.19.0 suite and typecheck succeeded |
| First new CLI suite | 11/12 pass | Test preloader used invalid data-URL `createRequire` base; corrected |
| Second new CLI suite | 11/12 pass | Guards observed two tsx startup IPC calls; stack-traced and corrected instrumentation interval |
| Focused network test | 1/1 pass | All seven scenarios covered in that test; no application network attempts |
| Extended full suite | **122/122 pass**, zero fail/skip; runner duration **3863.464125 ms** | [Raw output](evidence/AS-001/npm-test.txt); 110 baseline + 12 new tests |
| TypeScript | Exit 0 | [Output](evidence/AS-001/typecheck.txt); editor diagnostics also reported no CLI/test errors |
| Baseline preservation | All nine baseline test files preserved except approved source-label substitution | Machine-checked against exact starting Git head; recorded in manifest |
| Separate-process package generation | 14 executions: each of seven scenarios twice, all exit 0, identical bytes and pair digests | Manifest and saved packages pinned to implementation commit; npm script entry separately exercised successfully |
| Scope check | Workflow is exactly the two approved additions; excluded source/dependency/governance/research paths unchanged | Manifest assertions succeeded |
| Planning profile | Structural validity and expected BLOCKED semantic result retained | Fresh Phase A checks plus unchanged existing regression assertions |
| Node 22 / clean install | **Not executed / unverified** | No installed Node 22 found in conventional locations checked; no runtime/dependency change authorised or performed |
| Remote sprint CI | **Not run** | No push authorised; historical [PR15 run](https://github.com/vinnie-trader/uacee-core/actions/runs/45501795538) does not cover sprint code |

The implementation commit was made after the recorded full suite, from the same tested code. A final verification at the documentation/delivery head is reported in the accompanying handover; evidence inside this commit is intentionally pinned to the implementation snapshot rather than falsely self-referencing an unknown future SHA.

## Findings, remediation and preserved obligations

[AS001-F01–F09](../defect-catalogue/AS-001.md) retain observations, detection source, provisional attribution, verification and dispositions. Local remediations cover the CI path gap, misleading paper label, stale documentation and two new test-harness defects. No new core evaluator defect was confirmed. Node compatibility and remote/independent assurance remain open. IA-01–07 have passing regression evidence but no independently issued closure decision.

Historical EXACT-002 remains strict FAIL for leading newlines, not an arithmetic failure or a new run. SCRUM-13's original observations and unknown timeout cause are retained. No Jira transitions occurred. SCRUM-36 scientific foundation acceptance remains deferred rather than waived; SCRUM-22 real Neo4j POC, CHRONOS v0.3 review, formal ERP authority/admission and integrated MVP acceptance remain outstanding. No new architecture or governance principle was adopted.

## Synthetic versus real evidence

All seven saved packages say `SYNTHETIC_TEST`, `SCRIPTED_NO_MODEL`, `liveModelExecuted:false`, `scientificallyValidated:false` and `replacementReady:false`. The fixed request timestamp and scripted metrics are labelled. Model IDs are visibly scripted placeholders. The plan is not an authenticated execution grant. Existing nested smoke-success status is a shared data contract, not a report of real inference. Real adapter behaviour is exercised only against deterministic loopback mock HTTP servers in regression tests. No live model or generated code was executed.

Repeatability proves deterministic engineering behaviour for these authored inputs. Digests detect covered changes relative to retained values; they do not authenticate the surrounding package, verify scientific methodology or attest that a declared model/commit ever ran. Even pinned semantic readback requires independently trusted inputs for any later use.

## Telemetry

- G1 execution start observed by clock tool: **2026-11-25 23:12:53 UTC**.
- Report verification cutoff and elapsed duration: **2026-11-25T23:24:58.214Z, 725 seconds (12 min 5 sec) from the observed start**. This window excludes the subsequent documentation commit and final exact-head audit; final elapsed delivery time is reported in the accompanying handover.
- Implementation: one thin CLI, twelve new tests, two CI path additions, one test metadata label correction, bounded evidence/documentation reconciliation. Core evaluator source was not changed.
- Rework: two confirmed new test-harness defects corrected with the original zero-call assertion retained. Phase A's 21 permission failures are environmental observations, not 21 remediated implementation defects.
- Human interventions after G1: **0** at report cutoff. Material scope/security escalations: **0**. G2/G3 still require human decisions at the delivery boundary.
- Permission handling: elevated tool execution was required to access the normal Git/Node environment and allow mock-server loopback listening. No approval-review rejection or additional human reply was observed. Prompt latency and cumulative approval overhead were not instrumented.
- Additional system runtimes/dependencies installed: **0**. Pushes, merges, deployments, live model calls and Jira closures: **0**.
- Token/credit consumption and billing: **unavailable**; no reliable per-sprint telemetry exposed. No estimate is substituted.
- Actual test runner durations above describe engineering tests, not synthetic model performance or total sprint duration.

## Independent handover, lessons and next objective

Use the [G2 checklist](AS-001-ASSURANCE.md#independent-assurance-checklist--g2-remains-pending): obtain the original assurance report, review exact diffs/heads, independently run clean Node 22 verification, inspect synthetic labelling and tamper resistance, verify scope and preserve scientific obligations. Remote CI requires separately authorised push; merge requires G3 and actual merge-SHA verification. Main protection remains outside sprint scope.

[LEARN-005](../learning/LEARN-005-SYNTHETIC-EVIDENCE.md) records why checksum integrity, pinned consistency, actual execution and scientific validity are distinct; it proposes five Knowledge Bank questions without inventing learner answers or scores.

Proposed next sprint, after G2 acceptance: design a bounded live paired exact-text slice with explicit FROM/TO configurations, independent oracle, runtime/model attestation requirements, separate run authority and preserved failures. Do not execute it under AS-001. This delivery stops at the approved milestone.

## R01 follow-up — 26 November 2026

This report remains the original AS-001 delivery record. Separately assigned IA-002 found AS001-IA002-F01; human G2 acceptance is withheld. The authorised R01 correction and fresh evidence are documented in the [R01 remediation report](AS-001-R01-DELIVERY.md). The original evidence directory is unchanged. Engineering correction does not close the independent finding or confer G2/G3 authority. Original approval/mandate recovery has an explicitly disclosed completeness limitation in [original records](AS-001-ORIGINAL-RECORDS.md).

Loyalty · Truth · Honour. Live Long and Prosper.

## Founder G2 acceptance addendum — 26 November 2026

This original delivery record is supplemented by the Founder decision recorded at `2026-11-26T18:36:00Z`: **G2 APPROVED — BOUNDED SYNTHETIC EVALUATION SCOPE** for AS-001 against AC1–AC7, subject to the documented residual risks and limitations.

Final candidate evidence supplied by the Founder and authenticatedly retrieved by Superman through the ChatGPT GitHub connector:

| Field | Verified value |
|---|---|
| Feature HEAD | `b488286fee147e7ea677fe76ed8161a47604affd` |
| GitHub Actions run / job | `45868732613` / `140078277240` |
| Actual PR merge-ref checkout | `d1c12531a6a94ba944403982863700efe4796b0e` |
| Base SHA | `82cc8c9417270d38ff23a1b850528ac3f60d0f44` |
| Runtime | Node `22.23.5`, npm `10.9.9` |
| Outcomes | Clean install, typecheck, profile validation, semantic preflight and 127/127 regression passed; zero failures, skips or cancellations |

This is PR merge-ref evidence, not post-merge main verification. G2 does not establish production readiness, scientific validity, model replacement readiness or merge authority. Residual risks C01–C08 remain open as documented risks and future improvement opportunities. G3 remains **NOT AUTHORISED**. No merge, push, deployment, new implementation, dependency change or live inference is authorised.

The next decision boundary is recorded in [AS-001-G3-DECISION-BRIEF](AS-001-G3-DECISION-BRIEF.md).
