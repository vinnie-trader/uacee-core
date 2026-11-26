# AS-001 — Assurance traceability and G2 checklist

Status: Final assurance record with Founder G2 acceptance for the bounded synthetic evaluation scope. G1 approval is the founder's explicit AS-001 Sprint Authorisation in the delivery conversation. G3 Merge Authorisation remains separate and unauthorised. No Jira issue is closed by this document.

Baseline: `b90c92230f9394b73fb6f192a7c98fe89839a74e`, CED-WO-001 assurance-fix commit. The original implementation commit is `d070a186b56c17ec2535b69d5e696b85cc442a62`; their parent is remote main `82cc8c9417270d38ff23a1b850528ac3f60d0f44` as freshly fetched in Phase A. AS-001 implementation commit: `bcd1ccbf991da32d901139d39e9ae45186d8ec6e`.

## Original assurance findings

These are the seven findings represented by the baseline regression names. A standalone original independent assurance report was not available in the inspected repository/Jira records. Passing regressions support the listed corrections; they do not constitute an independent closure decision or prove the absence of other findings.

| Finding | Correction in unchanged paired evaluator | Passing regression in [paired tests](../tests/paired-evaluator.test.ts) | Residual boundary |
|---|---|---|---|
| IA-01 | Descriptor-only snapshot rejects accessors and proxies before reading values | `IA-01 rejects throwing identity accessors`; `IA-01 rejects array and hidden accessors` | Bounded plain-data boundary, not general hostile-code isolation |
| IA-02 | Semantic role validation occurs at consumption; valid FROM survives bad TO; stop gates bypass TO | `IA-02 malformed TO preserves FROM` | Whole-input structural/resource checks still precede admission |
| IA-03 | Canonical request/pair projection and normalized evidence fix nested key order | `IA-03 canonical digests ignore insertion order` | Existing provenance tuple algorithm unchanged |
| IA-04 | Aggregate serialized-byte budget includes escaping, keys and punctuation | `IA-04 enforces escaped serialized bytes`; exact-byte PE17 boundary | Resource bounds apply to JSON-compatible inputs |
| IA-05 | Fixed diagnostic paths/messages avoid reflecting invalid data | `IA-05 diagnostics never reflect unknown keys`; PE17 role-key redaction | Deliberately discarded malformed input is not independently reconstructible |
| IA-06 | Nested digest/semantic consistency checked before pinned readback admission | `IA-06 outer checksum cannot admit`; PE11 checksum-consistent forgery | Hashes are not signatures; trusted pinned request/plan still required |
| IA-07 | Active-ancestor cycle tracking allows repeated acyclic references and counts each occurrence | `IA-07 shared acyclic evidence`; PE17 expansion bound | No durable evidence registry or authentication |

## Predetermined CED-WO-001 acceptance

All references below are test-name prefixes in [paired-evaluator.test.ts](../tests/paired-evaluator.test.ts). All original 110 tests remain; only the misleading test source label changed from `approved-paper-fixture` to `synthetic-fixture`. Expected `OK`, approval reference, strict scoring and every assertion are unchanged. [Verification manifest](evidence/AS-001/verification.json) records byte-for-byte baseline preservation with that single permitted substitution.

| ID | Required behaviour | Regression evidence |
|---|---|---|
| PE01 | PASS/PASS, COMPLETE, never replacement-ready | `PE01 valid pair` |
| PE02 | Wrong case, padding and newline remain FAIL with raw text | `PE02–PE04`; `PE02 approved exact truth table` |
| PE03 | FROM timeout remains INCONCLUSIVE and TO proceeds | `PE03/04/08 ordinary FROM blocked outcomes` |
| PE04 | Unavailable retains code; no invented OOM diagnosis | `PE03/04/08 ordinary FROM blocked outcomes` |
| PE05 | Both permissions and validity boundaries before consumption | `PE05 both permissions`; `PE05–PE10` |
| PE06 | Fixture/oracle mutation rejects stale digest | `PE06 stale oracle/fixture` |
| PE07 | Wrong model rejects role; malformed FROM stops TO | `PE05–PE10`; `IA-02` for TO |
| PE08 | Incomplete/invalid generation stays inconclusive or rejected, never PASS | `PE03/04/08`; `PE17 malformed TO usage and completion` |
| PE09 | Distinct run IDs; same config permitted; invalid role/commit/time/ports/limits reject | `PE05–PE10`; `PE09 invalid role identities`; `PE09/17 valid numeric endpoints` |
| PE10 | Live/unknown origin rejected | `PE06 stale oracle/fixture and PE10 non-synthetic origins` |
| PE11 | Nested and pair integrity; pinned strict rescore defeats checksum-consistent forgery | `IA-06`; all `PE11` tests |
| PE12 | Caller mutations cannot alter retained originals; returned-copy mutation detected | `PE12 caller mutations`; `PE11 recomputes` |
| PE13 | Determinism, configuration binding and existing provenance hash preserved | `PE13 deterministic`; `IA-03`; `PE13 provenance hashing` |
| PE14 | Invalid oracle rejected; packaging rejection/exception retains valid evidence in each role | `PE14 invalid provenance`; `PE14 provenance packaging rejection and exception` |
| PE15 | Both gates preserve FROM, TO NOT_RUN and explicit stop trace | `PE15 all stop gates`; `IA-02` |
| PE16 | Scripted metrics explicitly synthetic, no comparative performance claim | `PE16 synthetic elapsed/token metadata`; new CLI boundary assertions |
| PE17 | Unknown keys, accessors, cycles, proxies, bounds, depth/nodes and malformed evidence fail safely | all `PE17`, `IA-01`, `IA-04`, `IA-05`, `IA-07` |
| PE18 | Never replacement-ready; zero instrumented application network calls | `PE18 actual network instrumentation`; new CLI network-denial test |

## AS-001 acceptance traceability

| AC | Implementation/evidence | Engineering disposition |
|---|---|---|
| AC1 | This IA/PE matrix, [findings](../defect-catalogue/AS-001.md), baseline preservation manifest | Prepared; independent closure pending |
| AC2 | [CLI](../src/cli/demo-synthetic-pair.ts), `demo:paired` script and seven predetermined scenario tests | Implemented and locally tested |
| AC3 | JSON readback, [scenario packages](evidence/AS-001/scenarios.json), separate-process exact-byte/digest repeatability and tamper tests | Verified locally for all seven scenarios |
| AC4 | Original 110 tests plus 12 new [CLI tests](../tests/synthetic-pair-cli.test.ts); [raw full-suite output](evidence/AS-001/npm-test.txt), [typecheck](evidence/AS-001/typecheck.txt) | 122 passed, zero failed/skipped; no live model calls |
| AC5 | [Workflow](../.github/workflows/profile-validation.yml) adds only evaluation/adapter push paths; manifest checks exact two-line addition | Corrected locally; remote execution unverified |
| AC6 | Updated maps, handover, paired docs, defect catalogue and [learning note](../learning/LEARN-005-SYNTHETIC-EVIDENCE.md) | Reconciled locally, historical evidence retained |
| AC7 | Local commits, [Phase C report](AS-001-DELIVERY.md), evidence manifest and checklist below | Delivered for G2; no push/merge/deploy |

## Runtime investigation

Normal local runtime: Node `v24.21.0`, npm `11.19.0`. No Node 22 executable was found in the checked conventional Homebrew, nvm, mise or fnm installation locations. No runtime/dependency installation or version change was attempted. This is not an exhaustive search of the machine.

The workflow retains `node-version: '22'`. Static review found no newly introduced API requiring Node 24. The existing provenance fault-injection test uses `mock.module` and starts its child with `--experimental-test-module-mocks`. [Official Node 22 documentation](https://nodejs.org/download/release/v22.21.0/docs/api/cli.html#--experimental-test-module-mocks) records the flag from 22.3.0. At original delivery, Node 22 execution was unverified; the Founder-authorised closure update independently records Node 22.23.5 typecheck and full-suite execution. A fresh lockfile install and the full declared Node >=20 range remain unverified. The broad engine declaration is retained, not newly certified. Do not skip the fault-injection test to obtain a pass.

## Independent assurance checklist — G2 remains pending

- [ ] Obtain the original assurance report where available; reconcile every finding, including ones absent from IA-labelled tests.
- [ ] Review the final delivery head and base, all diffs, G1 scope and commit lineage. Final exact delivery SHA is supplied in the accompanying handover; implementation evidence is pinned above.
- [ ] Confirm baseline assertion preservation, strict literal `OK` and historical EXACT-002 FAIL evidence. Confirm the fixture source-label change appropriately creates new synthetic digests.
- [ ] Independently run a clean dependency install and full checks on an approved Node 22 environment; retain exact version, commit, stdout and exit status.
- [ ] Inspect the synthetic labels, placeholder plan, declared commit/time/metrics and absence of live execution. Verify complete/incomplete/rejected cases and independent pinned inputs.
- [ ] Repeat all seven CLI cases in separate processes, verify evidence digests/readback, and attempt semantic and checksum tampering.
- [ ] Review the instrumentation boundary: TypeScript loader startup is outside the guarded application interval; guards are not an OS sandbox or exhaustive certification.
- [ ] Review the exact two workflow path additions. After separate push authorisation, verify remote CI at the exact reviewed implementation/delivery head. After any authorised merge, verify the actual merge SHA independently.
- [ ] Keep SCRUM-13, scientific foundation/SCRUM-36, Neo4j/SCRUM-22, CHRONOS v0.3 and integrated acceptance obligations open unless separately accepted by their authorised owners.
- [ ] Record residual risks and explicit G2 decision. Obtain a separate exact-head G3 authorisation before merge. No branch protection or delegated authority activation is implied.

## R01 remediation addendum — 26 November 2026

The tables above preserve the original delivery self-review. IA-002 subsequently confirmed AS001-IA002-F01 and the human withheld G2. R01 corrects the shared unknown-field validator with an explicit undefined comparison. [Five new regression tests](../tests/paired-unknown-fields.test.ts) cover empty/masking keys at request/fixture/oracle, configuration, plan/permission, script/role/evidence, output checksum and pinned readback boundaries, plus unchanged valid controls and stop gates. The four defect groups fail before the fix and pass afterward. All ten original test files (122 tests) are byte-identical to delivery. [Raw full-suite output](evidence/AS-001-R01/npm-test.txt): 127 passed, zero failed/skipped; [typecheck](evidence/AS-001-R01/typecheck.txt): exit 0.

| Original criterion | R01 evidence / retained limitation |
|---|---|
| AC1 | F01 reproduced, root cause identified, correction/tests/catalogue linked; independent closure pending |
| AC2 | Same seven authored CLI scenarios; CLI source unchanged |
| AC3 | Seven fresh packages, each repeated in separate processes; original seven packages also reproduced with their original commit declaration; hashes in [manifest](evidence/AS-001-R01/verification.json). Historical evidence unchanged |
| AC4 | 122 original tests unchanged plus five new regressions; full suite/typecheck pass on Node 24.21.0; network tests retained; Node 22 and clean install unverified |
| AC5 | Workflow unchanged by R01; original two-path correction preserved; remote exact-head CI remains unverified |
| AC6 | Additive defect/traceability/delivery/handover records; historical FAIL and governance obligations retained |
| AC7 | Local source commit plus evidence/documentation commit; [self-contained report](AS-001-R01-DELIVERY.md); separate agent must independently retest exact final HEAD |

The full original AC1–AC7 table was recovered from the archived planning response and copied into [original records](AS-001-ORIGINAL-RECORDS.md). Original G1/additional-condition and original mandate user messages are only available as API-truncated excerpts; full archival of those remains incomplete. [Current authority records](AS-001-R01-AUTHORITY.md) preserve the complete later IA-002 instruction and R01 work order. No missing condition is waived or reconstructed as an original.

R01 is engineering self-verification. The remediator previously performed IA-002 in this conversation and is no longer independent for R01 assurance. G2 remains withheld, G3 unapproved; only an authorised human can dispose of those gates. The original checklist remains applicable. No readiness claim, live model, push, merge, deployment, dependency/runtime installation or governance activation occurred.

## Founder-authorised assurance-closure update — 26 November 2026

This additive section records the bounded closure work authorised by the Founder. Historical delivery, R01 and raw evidence records are preserved unchanged except for the syntax correction explicitly identified below.

### Closure findings

| Finding | Verified position | Disposition |
|---|---|---|
| IA-F01 | Founder acknowledgement is recorded for the independently verified technical remediation. Node 22.23.5 typecheck and the complete 127-test suite passed; the focused F01 suite passed 5/5. Historical defect and retest evidence remain in [R01 verification](evidence/AS-001-R01/verification.json), [F01 tests](../tests/paired-unknown-fields.test.ts) and the defect catalogue. | Technical remediation acknowledged; no automatic defect closure or G2 approval |
| IA-F02 | The publication derivative manifest had one trailing comma in `transformations`, making it invalid JSON. The comma was removed. All four recorded source/derivative SHA-256 pairs were independently recomputed and matched their recorded values. | Corrected and machine-parseable; historical raw evidence preserved |
| IA-F03 | Superman directly retrieved authenticated GitHub Actions metadata and logs through the ChatGPT GitHub connector and supplied them to Codex. Run `45856920394`, job `140037615555`, PR #16 completed successfully on Node `22.23.5` / npm `10.9.9`; clean install, typecheck, 127/127 regression, profile validation and semantic blocking assertion passed. The job checked out merge ref `refs/remotes/pull/16/merge` at `a41c7054acc8a921dd3b60ef0988e229e420a9ce`, with feature head `30cf4eb68b865737be1a2821df6747522c9914c1` and base `82cc8c9417270d38ff23a1b850528ac3f60d0f44`. This is authenticated evidence supplied by Superman, not directly retrieved by Codex. | Verified for PR merge-ref CI; no standalone feature-head or post-merge-main claim |
| IA-F04 | The unavailable original records are precisely: the complete Founder G1/additional-assurance-condition message and the complete original independent-assurance mandate. Only API-truncated excerpts are preserved in [original records](AS-001-ORIGINAL-RECORDS.md). | Founder accepted this as a disclosed residual historical archival limitation; no reconstruction, authentication or retrospective grant |

### Updated AC1–AC7 position

| AC | Assurance-closure position |
|---|---|
| AC1 | Prospectively ratified for AS-001: technical traceability and F01 retest are independently verified; complete original authority records remain unavailable. |
| AC2 | Pass for the bounded synthetic scope: all seven authored scenarios were independently reproduced; this is not live inference. |
| AC3 | Pass after correction for the recorded derivative set: manifest parses and all four source/derivative hash pairs match. |
| AC4 | Pass for executed regression scope: Node 22 typecheck and 127/127 tests pass; no live model execution occurred. Historical baseline-preservation evidence remains separately attributed. |
| AC5 | Pass for authenticated PR merge-ref coverage: run `45856920394`, job `140037615555`, checked out `refs/remotes/pull/16/merge` at `a41c7054acc8a921dd3b60ef0988e229e420a9ce` and passed all required checks. This is not standalone raw feature-head CI and not post-merge main CI. |
| AC6 | Pass for the authorised reconciliation scope: records are updated and historical evidence preserved; the IA-F04 archival limitation remains disclosed. |
| AC7 | Prospectively ratified for AS-001: delivery, independent technical verification and authenticated PR merge-ref CI are recorded; merge authority remains pending. |

### Initial Founder decision boundary — superseded by G2 acceptance below

Founder had approved the prospective ratification for AS-001 only at this earlier boundary. The subsequent G2 acceptance is recorded below. G3 remains **NOT AUTHORISED**. No merge, push, deployment, live inference, dependency change, repository-protection change or new sprint is authorised by this update. The ratification does not reconstruct historical authority or establish scientific replacement readiness.

LTH — Loyalty · Truth · Honour.

## Founder G2 acceptance — 26 November 2026

At `2026-11-26T18:36:00Z`, the Founder approved G2 for AS-001's bounded synthetic evaluation scope against AC1–AC7, subject to the documented residual risks and limitations. The decision was supplied directly by the Founder; no approval reference was provided and none is fabricated.

The final candidate evidence supplied by the Founder is authenticated CI evidence retrieved by Superman through the ChatGPT GitHub connector: feature head `b488286fee147e7ea677fe76ed8161a47604affd`, run `45868732613`, job `140078277240`, actual PR merge-ref checkout `d1c12531a6a94ba944403982863700efe4796b0e`, base `82cc8c9417270d38ff23a1b850528ac3f60d0f44`, Node `22.23.5`, npm `10.9.9`, 127/127 regression, zero failures/skips/cancellations, clean dependency installation, planning-profile validation and semantic-preflight assertion all passing. This evidence is attributed to Superman's authenticated retrieval, not direct Codex retrieval.

G2 acceptance is limited to AS-001's bounded synthetic evaluation scope. It does not establish production readiness, scientific validity, model replacement readiness, branch protection, post-merge verification or merge authority. Residual risks C01–C08 remain open as risks and future improvement opportunities, not newly confirmed implementation defects. G3 remains **NOT AUTHORISED**. The [G3 decision brief](AS-001-G3-DECISION-BRIEF.md) records the next decision boundary.
