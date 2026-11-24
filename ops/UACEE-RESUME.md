# UACEE — Session handover / resume protocol

**Updated:** 24 November 2026  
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

## Current milestone: CED-WO-001 / SCRUM-7
Core main at preparation: ab499d7a2dbda37df589a5f080b2b811c0c57b8c (PR14 merged with explicit founder approval). PR14 exact-head CI 45500667628 passed; no main-SHA run found. Research main 9a4e10312088bc8a56b7f7374742ee0625df7a19, documentation only. See [CED-001 reconciliation](../docs/CED-001-RECONCILIATION.md) and [paired design](../docs/CED-WO-001-PAIRED-EVALUATION-DESIGN.md). CED-002 D01–D06 decisions recorded [SCRUM-42](https://uacee.atlassian.net/browse/SCRUM-42?focusedCommentId=10036); D05 retains Neo4j POC. SCRUM-36 foundation acceptance deferred, not waived. No application implementation authority yet.
AUTONOMY-001 v0.2 adopted; [AUT-GRANT-001](../governance/AUT-GRANT-001.md) inactive. Supervised L1 only, every PR requires explicit founder approval of exact head and reviewed base. L1.5 inactive, L2 blocked; no self-authorisation. [MARATHON merge evidence](https://uacee.atlassian.net/browse/SCRUM-40?focusedCommentId=10037). Main unprotected. No unattended workflows.
SCRUM-13 remains In Review; prior operator-reported Qwen inference is not independent attestation or paired evidence. LM Studio closed by operator; synthetic next slice requires no model runtime. PE01–18 unexecuted; founder oracle/acceptance and three-file scope approval pending. Postmerge CI: human workflow_dispatch on main while actual merge SHA is current; verify exact SHA and successful jobs before recording assurance. Do not confuse PR CI with main CI.
 
## Current limitations and future work

- Actual hardware fit/context/provenance attestation, authoritative fixture rights and independent oracle verification remain unsatisfied.
- Prior live inference operator-reported only; no fresh local checkout/runtime verification.
- Comparative benchmark execution, evidence capture and formal comparative decision remain future milestones under SCRUM-7 / SCRUM-8.
- No autonomous workflows are running. ChatGPT operates session by session with human approval.

## Session start protocol (Learning-First rule)

1. Read this handover and **verify live** Jira and GitHub statuses rather than trusting the snapshot.
2. Give an honest concise recap: What, Why, How, Evidence, outstanding risks.
3. Ask 3–5 learner questions drawn from the [Knowledge Bank](../knowledge-bank/README.md), and explain mistaken answers without treating quizzes as professional competence tests.
4. Introduce the next engineering concept and ask the human for architectural decisions only where necessary.
5. Implement on a ticket-linked branch, test through CI, produce a PR for human review; do **not** merge without explicit user approval.
6. On human-approved merge, verify CI on the **actual main merge SHA**, record evidence in Jira, then close the ticket if acceptance is met.
7. Update learning and research records, plus this handover when meaningful decisions or milestone states change.

## Resume prompt for a new conversation

> Resume UACEE engineering. Read `ops/UACEE-RESUME.md` from the `vinnie-trader/uacee-core` GitHub repository, then verify live Jira SCRUM-40/41/42/7/13/36 and GitHub PR/CI state. Apply PROGRESS-001 and our Learning-First workflow: first recap completed milestones, ask 3–5 questions with explanations, then continue the next approved milestone. Use What → Why → How → Evidence → Reflection. Keep Jira authoritative for work, GitHub authoritative for code, and never claim a mocked test is real model evidence. Do not merge without my explicit approval.
