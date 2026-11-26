# AS-001-R01 — Unknown-field validation remediation delivery

Date: 26 November 2026. Engineering self-verification only. AS001-IA002-F01 remains acceptance-blocking pending separate assurance and authorised human disposition. G2 remains withheld; G3 remains unapproved. No readiness or independent closure is declared.

## Scope and exact commit lineage

| Reference | SHA / meaning |
|---|---|
| Original sprint baseline | `b90c92230f9394b73fb6f192a7c98fe89839a74e` |
| Original implementation | `bcd1ccbf991da32d901139d39e9ae45186d8ec6e` |
| Original delivery / R01 starting head | `aeafff0f1c182031d67af48e6c4023fec4427878` |
| R01 source correction and five regression tests | `5674d4fbe6af050addf1b2757388e23bca835b69` |
| R01 documentation/evidence delivery | The subsequent `SCRUM-7 AS-001-R01: record remediation evidence and handover` commit containing this report; exact final HEAD is supplied in the accompanying delivery message. This file cannot contain its own commit hash. |

The starting checkout was clean and matched the required delivery SHA. R01 adds no dependency, runtime installation, scoring algorithm, live orchestration, workflow change, schema change or governance activation. The only production change is one expression in [the shared field validator](../src/evaluation/paired-evaluator.ts): `unknown !== undefined` replaces `unknown` as the condition for emitting `UNKNOWN_FIELD`. All prior 122 test declarations and assertions remain unchanged in their ten original files. [Five new test groups](../tests/paired-unknown-fields.test.ts) are additive.

## Reproduction, root cause and correction

Before modifying production code, an in-memory probe at original delivery `aeafff0...` added an empty key followed by `UNEXPECTED` to TO scripted evidence. Actual result: `COMPLETE`, no findings, pinned readback true. Adding an empty top-level output field also left checksum and pinned verification true without recomputing the digest. These were direct R01 observations, independently repeated from the IA-002 report.

`Object.keys(value).find(key => !allowedKeys.has(key))` returns `''` when an empty unknown key is encountered. The former truthiness check conflated this with the `undefined` no-match result. Since `.find()` stops at the first match, an empty key could mask additional unknown keys. Explicit comparison with `undefined` preserves every valid input and rejects every unknown property name, including the empty string, through the same helper.

Source inspection with `rg` for `.find(`, `.findIndex(`, `UNKNOWN_FIELD`, `Object.keys` and `allowedKeys` found this as the only production `.find()` validator. Usage validation uses boolean `.some()` and does not share the defect. The correction applies to all callers; no special-case allowlist or digest-algorithm change was introduced. This review is bounded to the repository source, not third-party dependencies.

## Regression evidence

| Test group | What it establishes |
|---|---|
| Admission matrix | Empty key alone and empty key preceding another unknown key reject at request, fixture, oracle, both role configurations, plan, both permissions and script-envelope boundaries; no role consumed; safe diagnostics |
| Role consumption | Both roles reject malformed script/evidence keys; malformed FROM stops TO; malformed TO preserves valid FROM; each stop gate still bypasses TO semantic consumption |
| Output verification | Empty and masking keys on pair and role output reject checksum and pinned verification, including role mutations with independently recomputed pair hashes |
| Pinned inputs | Malformed pinned request/plan reject even though the original evidence checksum remains valid |
| Valid controls | All seven original scenario states and synthetic/readiness boundaries remain unchanged |

Before the fix: 5 new groups ran, 4 failed and the valid control passed, exit 1. After the fix: 5/5 passed. These first runs are preserved as transcript-derived observations in the [manifest](evidence/AS-001-R01/verification.json), not fabricated raw log exports.

A subsequent evidence capture at source commit `5674d4f...` retained complete [typecheck output](evidence/AS-001-R01/typecheck.txt) and [full-suite output](evidence/AS-001-R01/npm-test.txt). Typecheck exit 0; full suite **127 passed, zero failed, skipped, cancelled or todo**, exit 0. Runner duration: 4744.820959 ms. Editor diagnostics reported no errors in the changed production/test files. All ten pre-existing test files and all six historical AS-001 evidence files were compared byte-for-byte against original delivery and matched.

The retained tests include IA01–07, PE01–18, strict literal `OK` scoring, provenance fault injection, semantic/checksum tampering, caller mutation, application network instrumentation and historical EXACT-002 strict FAIL. The new tests retain redaction and stop-gate expectations rather than weakening them.

## Seven-scenario reproduction and evidence integrity

[Fresh scenario packages](evidence/AS-001-R01/scenarios.json) declare source commit `5674d4f...`. Each scenario was invoked twice in separate CLI processes at that declaration: both exit 0 with identical output bytes and pair digests. A third process per scenario used original implementation declaration `bcd1ccbf...` and reproduced the corresponding saved historical package exactly. There were 21 evidence-generation CLI subprocesses. Digests change when the declared commit changes; unchanged safe admission rejections may share digests as designed.

| Scenario | Pair | FROM / TO | Pinned readback |
|---|---|---|---|
| pass-pass | COMPLETE | PASS / PASS | true |
| pass-fail | COMPLETE | PASS / FAIL (`OK` plus trailing newline retained) | true |
| timeout | INCOMPLETE | INCONCLUSIVE / PASS | true |
| integrity-stop | INCOMPLETE | PASS / NOT_RUN | true |
| authority-stop | INCOMPLETE | PASS / NOT_RUN | true |
| expired-plan | REJECTED | NOT_RUN / NOT_RUN | false |
| model-mismatch | INCOMPLETE | PASS / REJECTED | true |

All evidence checksum checks are true for valid generated envelopes. False pinned admission for the expired-plan scenario is intentional. INCOMPLETE integrity does not establish comparison eligibility. All packages retain synthetic labels, `liveModelExecuted:false`, `scientificallyValidated:false` and `replacementReady:false`.

The [manifest](evidence/AS-001-R01/verification.json) records commands, exit codes, file hashes, output hashes, pair digests, preservation inventories, environment and capture timing. The [capture script](evidence/AS-001-R01/reproduce.mjs) is reviewable and uses existing dependencies; running it rewrites only the R01 evidence files and should be done in an authorised disposable checkout for fresh evidence, not as a read-only inspection of the delivered checkout. Historical AS-001 evidence is never rewritten.

The surrounding package, approval/reviewer declarations, commit declaration and stored `checks` booleans remain unauthenticated. Consumers must recompute verification against independently trusted inputs. Application network guards run after loader initialization and are not an OS sandbox; their existing tests passed unchanged. No live model was executed.

## Original authority and R01 work-order coverage

[Original records](AS-001-ORIGINAL-RECORDS.md) now preserve the complete recovered AC1–AC7 planning table. Archived user turn 2 explicitly approves those criteria and begins the G1/additional conditions; archived user turn 3 begins the original independent mandate. Both user messages are truncated by the session API at 1000 characters, and only assistant responses support pagination. Their excerpts are preserved exactly and marked incomplete. The complete G1/additional conditions and original mandate have not been recovered; a human source-copy request remains unanswered at report preparation. No omitted condition has been invented, waived or certified satisfied. **R01 item 9 is therefore only partially fulfilled.**

[Authority records](AS-001-R01-AUTHORITY.md) preserve the complete current IA-002 instruction and R01 work order (headings nested for readability). R01 items 1–8 and 10 have engineering deliverables in this report, source, tests, fresh evidence, catalogue, traceability and handover; they remain subject to separate assurance. [AC traceability](AS-001-ASSURANCE.md#r01-remediation-addendum--26-november-2026) links R01 evidence without amending original acceptance criteria.

Historical EXACT-002 raw text and strict FAIL remain unchanged; retrospective policies are distinct. Initial AS-001 environmental failure/rerun history remains unchanged. SCRUM-13 disposition, SCRUM-36 scientific acceptance, SCRUM-22 real Neo4j POC, CHRONOS v0.3 and integrated acceptance remain outstanding. No Jira transitions or external messages were sent.

## Environment, telemetry and limitations

- macOS/Darwin arm64; Node v24.21.0 at `/usr/local/bin/node`, npm 11.19.0. Existing installed dependencies; no clean install performed. Lockfile/dependency declarations unchanged.
- Node 22 was not executed. Earlier conventional-location checks found no installed Node 22; no exhaustive search or compatibility certification is claimed. Full declared Node >=20 support remains unverified. Existing fault-injection tests were retained and executed, not skipped.
- Mock HTTP tests required permitted loopback execution. Git/runtime access used permitted execution because the restricted shell exposes an incomplete development environment. No runtime/dependency install, push, merge, deployment, branch-protection change or live model execution occurred.
- Capture start `2026-11-26T00:09:30.796Z`, finish `2026-11-26T00:09:39.154Z`, elapsed 8358 ms. Typecheck subprocess 836 ms; full-suite subprocess 4898 ms. These are engineering/capture durations, not model performance or total remediation duration.
- First clock-tool observation during R01 was `2026-11-26 00:06:14 UTC`, after initial inspection had begun. Exact overall work-order start and total duration are not reliably instrumented; no inferred total is substituted.
- Agent: Codex, GPT-6-based. Exact deployed model ID, reasoning-effort setting, token/credit/billing usage and permission-prompt latency unavailable. No independent measurement is invented.
- This conversation previously performed IA-002 and now implements R01 under explicit human authority. It cannot independently assure its own fix; the next reviewer must be separately assigned and have no participation in R01 implementation.
- Remote CI and Linux/Node 22 clean-install results are unverified. No human risk acceptance or independent F01 closure is inferred from local passes. Full original G1/mandate archival remains an explicit documentation gap.

## Separate-assurance handover

Use the exact final HEAD in the accompanying handover. Verify its parent is source commit `5674d4f...` and that the delivery commit changes only documentation/evidence. Independently inspect the one-line correction and all new tests, compare original test/evidence preservation against `aeafff0...`, reproduce the malformed inputs, rerun full checks and all seven CLI cases, verify saved hashes and tamper boundaries, and reconcile the full original authority texts when supplied.

Read-only retest commands (loopback permission required for the full suite):

```sh
git status --porcelain=v1
git rev-parse HEAD
git diff aeafff0f1c182031d67af48e6c4023fec4427878 -- src tests
npm run typecheck
npm test
node --import tsx --test tests/paired-unknown-fields.test.ts
node --import tsx src/cli/demo-synthetic-pair.ts pass-pass --code-commit "$(git rev-parse HEAD)"
```

Do not interpret exit 0 from the demonstrator as model success or replacement readiness. A new complete Node 22/clean-install run requires its own permitted environment; do not install runtimes under this handover. Independent assurance must report limitations and recommend human disposition, not grant G2/G3 itself.

R01 delivery stops here for separate assurance and human authority. Loyalty, Truth and Honour. Live Long and Prosper.
