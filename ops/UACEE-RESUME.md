# UACEE — Session handover / resume protocol

**Updated:** 26 November 2026 — AS-001 G2 acceptance / G3 decision boundary
**Purpose:** A durable starting point for new ChatGPT conversations. **Not a replacement** for freshly checking Jira, GitHub and CI.  
**Project:** Universal AI Code Evaluation Engine (UACEE)  
**Repository:** https://github.com/vinnie-trader/uacee-core  
**Jira:** https://uacee.atlassian.net (project key `SCRUM`)

## Product mission / boundaries

UACEE independently evaluates whether a proposed **TO** model/runtime/hardware configuration can replace a known **FROM** configuration for a defined workload. Ground decisions in independent, reproducible evidence and risk thresholds; eventual outcomes include GO / CONDITIONAL GO / NO-GO / INSUFFICIENT EVIDENCE. Follow the founder-approved [PROGRESS-001](../governance/PROGRESS-RULE.md) scope rule: prioritise the core evaluation engine, not generic CI infrastructure, speculative agents or a broad platform.

**Values:** Loyalty · Truth · Honour. AI **AND** HUMAN. Human product ownership and final merge approval.

## Sources of truth

- Jira: tickets, scope, owners, status, acceptance criteria.
- GitHub: code, specs, unit tests, PRs, CI run evidence, learning and research records.
- ChatGPT Project: working conversations, project-level instructions and reference files; memory is helpful but not a substitute for these authoritative sources.
- Keep the [Learning Journal](../learning/README.md) and [Knowledge Bank](../knowledge-bank/README.md)  current.

## Milestones verified before this handover

- **SCRUM-9 Done** — JSON Schema structural profile validator. GitHub PR #1 merged; post-merge CI https://github.com/vinnie-trader/uacee-core/actions/runs/44967691143.
- **SCRUM-10 Done** — fail-closed semantic preflight READY/WARNING/BLOCKED and deterministic tests. PR #2 merged; post-merge CI https://github.com/vinnie-trader/uacee-core/actions/runs/44968560938.
- **SCRUM-12 Done** — read-only loopback LM Studio model discovery, HTTP mock-server tests and discovery CLI. PR #3 merged; post-merge CI https://github.com/vinnie-trader/uacee-core/actions/runs/44969491262. Founder personally reported real Mac LM Studio `runtimeReachable:true`, `modelFound:true`, `executionReady:false`, `DISCOVERED_NOT_READY` for `qwen3.5-4b-mlx`. These are user-reported terminal results, documented in Jira; model revision/hardware/oracle have **not** been independently verified.
- **Knowledge Bank:** documentation PR #4 https://github.com/vinnie-trader/uacee-core/pull/4 created with four foundational quiz questions and separate answer key. Merged; recheck live state at session start.

## Current milestone: AS-001 delivery / SCRUM-7 — stop for G2

### 26 November 2026 EOD checkpoint — D04 candidate delivery

- **Active work order:** AS-001 / SCRUM-7 / CED-WO-001, candidate delivery boundary. G2 and merge remain human-controlled gates.
- **Completed:** Node.js `22.23.5` and npm `10.9.9` baseline; explicit CI runtime assertions; persistent project-scoped activation script; publication-safe D01–D03/D05–D06 evidence derivatives; append-only F06/F07 correction; local bounded verification recorded separately from historical Node 24 and provisional Node 22 evidence.
- **Engineering candidate:** branch `feat/ced-wo-001-synthetic-paired-evaluation`, SHA `84613baebdad75bc4f4abf529d3ca2c71035895c`; pushed to `origin`. This remains distinct from the later documentation commits.
- **Pull request:** [PR #16](https://github.com/vinnie-trader/uacee-core/pull/16), open and not merged.
- **Published and CI-covered delivery HEAD:** `ba9d2decf40dc47702184f4ee2080fdbe157dfa0`, following documentation checkpoint commit `68d218a9241e02cf3091d8344f81174ea90623c`. The documentation commits are distinct from the engineering candidate and, per strategic engineering partner inspection, modify only this resume file.
- **Historical CI:** PR validation associated with candidate `84613baebdad75bc4f4abf529d3ca2c71035895c` succeeded in [run 45852347215](https://github.com/vinnie-trader/uacee-core/actions/runs/45852347215). The historical logs record Node `v22.23.5`, npm `10.9.9`, clean lockfile installation, typecheck, 127/127 regression tests, profile validation, and the expected semantic-preflight exit 2 with `MODEL_UNSELECTED`. GitHub evaluated merge ref `3bf11a9fc1fa7762c9136f9dd8c5e41f5cdb501a`, not the raw candidate head alone.
- **Latest verified CI:** strategic engineering partner evidence records [run 45853341618](https://github.com/vinnie-trader/uacee-core/actions/runs/45853341618), job `140025154589`, checking out merge ref `55ba5e7fc11727870ee4ac4bb60e1d17a33ed5b1`. The checkout log records candidate `ba9d2decf40dc47702184f4ee2080fdbe157dfa0` merged into base `82cc8c9417270d38ff23a1b850528ac3f60d0f44`; Node `v22.23.5`, npm `10.9.9`, and 127/127 tests passed. This is candidate coverage through PR merge-ref execution, not standalone raw-head CI execution.
- **Evidence attribution:** Founder evidence verifies the local and remote feature branch at `ba9d2decf40dc47702184f4ee2080fdbe157dfa0`. Strategic engineering partner evidence verifies PR #16 status, the `68d218a9`/`ba9d2dec` diffs, and raw CI provenance above. Agent evidence records the repository inspection and the developer-tool discrepancy: `/usr/bin/git` could not run because the agent context lacked a usable `xcrun` under the selected developer directory; the root cause is unverified and no environment configuration was changed.
- **Open findings/limitations:** G3 remains unauthorised; raw post-standardisation evidence is intentionally private/untracked; synthetic evaluation is bounded evidence, not live-model evidence; no standalone raw-head CI execution, post-merge verification or live-model readiness is claimed; no merge or G3 self-approval.
- **Outstanding Founder decisions:** independent assurance review and explicit candidate-commit/merge decision for PR #16; separate G2 acceptance decision. Preserve all independent assurance obligations before any merge or readiness decision.
- **Exact next engineering action:** Stop at the G3 decision boundary. Any merge requires separate explicit Founder G3 authorisation and post-merge verification on the actual merge SHA.
- **Learning / Knowledge Bank checkpoint:** retain [LEARN-005](../learning/LEARN-005-SYNTHETIC-EVIDENCE.md) and [Knowledge Bank](../knowledge-bank/README.md) as the governing learning records; no unrelated governance infrastructure added.

**26 November 2026 R01 update:** IA-002 confirmed acceptance-blocking AS001-IA002-F01; G2 is withheld and G3 unapproved. Explicit human R01 authority permitted narrow remediation and local commits. Source correction: `5674d4fbe6af050addf1b2757388e23bca835b69`; all 122 prior tests unchanged, five new regressions, 127/127 pass and typecheck passes on Node 24.21.0. [R01 report](../docs/AS-001-R01-DELIVERY.md), [fresh evidence](../docs/evidence/AS-001-R01/verification.json), [original criteria and partial authority recovery](../docs/AS-001-ORIGINAL-RECORDS.md). Final exact delivery HEAD is supplied in the remediation handover and local Git history. Stop for separate assurance: this remediator previously performed IA-002 and must not sign off its own R01 fix. Node 22/clean install/remote CI and full original G1/mandate archival remain incomplete. No push, merge, deploy, live inference or subsequent sprint is authorised.

**26 November 2026 assurance-closure update (superseded by the final reconciliation below):** Founder acknowledged the independently verified F01 technical remediation. Independent Node 22.23.5 typecheck and 127/127 regression execution passed, including 5/5 focused F01 tests. IA-F02 was corrected by removing the trailing comma from the publication derivative manifest; the manifest now parses and all four recorded source/derivative hash pairs match. At that point, IA-F03 could not be directly retrieved in this Codex environment and was retained as supplied/report-level evidence. IA-F04 precisely identifies the unavailable complete G1/additional-condition message and complete original independent-assurance mandate; no authority was reconstructed. G2 remains HOLD and G3 remains NOT AUTHORISED.

**26 November 2026 final assurance reconciliation:** IA-F03 is now verified from authenticated GitHub evidence directly retrieved by Superman through the ChatGPT GitHub connector and supplied to Codex. Run `45856920394`, job `140037615555`, PR #16 concluded SUCCESS on Node `22.23.5` / npm `10.9.9`; clean dependency installation, typecheck, 127/127 regression, planning-profile validation and semantic-preflight blocking assertion all passed. The job checked out `refs/remotes/pull/16/merge` at `a41c7054acc8a921dd3b60ef0988e229e420a9ce`, combining feature head `30cf4eb68b865737be1a2821df6747522c9914c1` with base `82cc8c9417270d38ff23a1b850528ac3f60d0f44`. This is PR merge-ref CI, not standalone feature-head CI and not post-merge main CI; the evidence was supplied by Superman, not directly retrieved by Codex. IA-F04 remains a disclosed archival limitation. The [Founder ratification record](../docs/AS-001-FOUNDER-RATIFICATION-PROPOSAL.md) is approved prospectively for AS-001 only, with no fabricated approval reference or claim of independent authentication. G2 remains HOLD and G3 remains NOT AUTHORISED.

**26 November 2026 Founder ratification record:** At `2026-11-26T17:24:37Z`, the Founder approved prospective ratification for AS-001 only: the recovered AC1–AC7 scope, known recovered additional conditions, and explicit prospective requirements for Node 22 compatibility, reproducible runtime configuration and preservation of baseline acceptance assertions. IA-F01, IA-F02 and IA-F03 were accepted within their recorded evidence scope; IA-F04 was accepted as a disclosed residual historical archival limitation. No historical authority was reconstructed, authenticated or retrospectively granted. No commit, push, merge, deployment, dependency change, live inference or new sprint is authorised. The approval reference was not provided and is intentionally not fabricated. G2 remains HOLD; G3 remains NOT AUTHORISED.

**26 November 2026 Founder G2 acceptance:** At `2026-11-26T18:36:00Z`, the Founder approved G2 for AS-001's bounded synthetic evaluation scope against AC1–AC7, subject to residual risks C01–C08 and documented limitations. Final candidate evidence supplied by the Founder was authenticatedly retrieved by Superman through the ChatGPT GitHub connector: feature head `b488286fee147e7ea677fe76ed8161a47604affd`, run `45868732613`, job `140078277240`, PR merge-ref checkout `d1c12531a6a94ba944403982863700efe4796b0e`, base `82cc8c9417270d38ff23a1b850528ac3f60d0f44`, Node `22.23.5`, npm `10.9.9`, 127/127 pass with zero failures/skips/cancellations and all required checks passing. This is not post-merge main verification. G2 does not establish production readiness, scientific validity, model replacement readiness or merge authority. G3 remains NOT AUTHORISED; the [G3 decision brief](../docs/AS-001-G3-DECISION-BRIEF.md) is the next decision boundary. No merge, push, deployment, new implementation, dependency change or live inference is authorised.

Founder explicitly approved AS-001 G1, AC1–AC7 and bounded autonomous local engineering in the delivery conversation. Implementation, tests, documentation and local commits were authorised for that sprint. G2 is now accepted only for the bounded synthetic evaluation scope; G3 merge authorisation remains unapproved. This session instruction does not activate [AUT-GRANT-001](../governance/AUT-GRANT-001.md), L1.5/L2, unattended workflows, standing merge rights or future sprint work. Stop at the G3 decision boundary; no push, merge, deploy, paid services, live model execution, system-runtime/dependency changes, branch protection changes or automatic Jira closure.

Branch: `feat/ced-wo-001-synthetic-paired-evaluation`. CED-WO-001 baseline `b90c92230f9394b73fb6f192a7c98fe89839a74e` follows implementation `d070a186b56c17ec2535b69d5e696b85cc442a62`. AS-001 implementation commit `bcd1ccbf991da32d901139d39e9ae45186d8ec6e`; the subsequent documentation/evidence commit and final exact delivery head are identified in the accompanying delivery message and local Git history. [Phase C report](../docs/AS-001-DELIVERY.md), [AC/IA/PE traceability and G2 checklist](../docs/AS-001-ASSURANCE.md), [verification manifest](../docs/evidence/AS-001/verification.json).

Phase A `git fetch --no-prune origin` succeeded; clean branch was two commits ahead of remote main `82cc8c9417270d38ff23a1b850528ac3f60d0f44`. GitHub returned no open Core PRs and main unprotected. PR15 exact-head CI [45501795538](https://github.com/vinnie-trader/uacee-core/actions/runs/45501795538) succeeded; main-SHA query returned zero runs. Sprint commits remain local, with no remote CI claimed. Historical Research baseline `9a4e10312088bc8a56b7f7374742ee0625df7a19` was not refreshed in this sprint. Always refresh applicable sources before further authorised work.

Local baseline 110/110 and delivered suite 122/122 passed; typecheck passed on Node 24.21.0. Initial restricted baseline run had 21 loopback EPERM failures, all resolved by rerunning with permission; [history](../docs/evidence/AS-001/environment-history.json) preserves that distinction. Independent closure execution also passed Node 22.23.5 typecheck and the complete 127/127 suite, without installing dependencies. CLI/network checks are synthetic and bounded, not independent QA certification. PE01–18, IA01–07 and F01 regressions pass locally; IA-F03 is verified for authenticated PR merge-ref CI, while IA-F04 and the standalone feature-head/post-merge-main CI scope limitations remain open.

SCRUM-13 remains In Review; prior operator-reported Qwen smoke and EXACT-002 strict FAIL are preserved, not paired evidence or readiness. CED-002 D01–D06 decisions remain in [SCRUM-42](https://uacee.atlassian.net/browse/SCRUM-42?focusedCommentId=10036); D05 retains the real Neo4j POC and SCRUM-36 foundation acceptance is deferred, not waived. CHRONOS v0.3 and integrated MVP acceptance remain outstanding. After any separately authorised merge, verify CI on the actual merge SHA; PR CI is not postmerge CI.
 
## Current limitations and future work

- Actual hardware fit/context/provenance attestation, authoritative fixture rights and independent oracle verification remain unsatisfied.
- Prior live inference operator-reported only; current local code/tests verified, live model/runtime/hardware attestation not repeated.
- Comparative benchmark execution, evidence capture and formal comparative decision remain future milestones under SCRUM-7 / SCRUM-8.
- No autonomous workflows are running. ChatGPT operates session by session with human approval.

## Session start protocol (Learning-First rule)

1. Read this handover and **verify live** Jira and GitHub statuses rather than trusting the snapshot.
2. Give an honest concise recap: What, Why, How, Evidence, outstanding risks.
3. For supervised learning sessions, ask 3–5 questions drawn from the [Knowledge Bank](../knowledge-bank/README.md), without treating quizzes as competence tests. AS-001's explicit autonomous G1 scope used a [learning note](../learning/LEARN-005-SYNTHETIC-EVIDENCE.md) and proposed questions without interrupting delivery for a quiz; no learner answers or scores were fabricated.
4. Introduce the next engineering concept and ask the human for architectural decisions only where necessary.
5. Implement on a ticket-linked branch, test through CI, produce a PR for human review; do **not** merge without explicit user approval.
6. On human-approved merge, verify CI on the **actual main merge SHA**, record evidence in Jira, then close the ticket if acceptance is met.
7. Update learning and research records, plus this handover when meaningful decisions or milestone states change.

## Resume prompt for a new conversation

> Resume UACEE AS-001 at the G3 decision boundary. Read the local handover, AS-001 delivery report, assurance matrix and exact-head Git evidence; verify remote/Jira state read-only. G2 is accepted only for the bounded synthetic scope; G3 remains NOT AUTHORISED. Do not start another sprint or push/merge/deploy without explicit authority. Preserve scientific obligations and distinguish synthetic tests from real execution. Keep Jira authoritative for work and Git authoritative for implementation evidence. Report the current gate honestly.
