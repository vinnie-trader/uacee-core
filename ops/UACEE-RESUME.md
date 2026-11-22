# UACEE — Session handover / resume protocol

**Updated:** 22 November 2026  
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
- Keep the [Learning Journal](../learning/README.md) and [Knowledge Bank](../knowledge-bank/README.md) (the latter may still be in a pending PR) current.

## Milestones verified before this handover

- **SCRUM-9 Done** — JSON Schema structural profile validator. GitHub PR #1 merged; post-merge CI https://github.com/vinnie-trader/uacee-core/actions/runs/44967691143.
- **SCRUM-10 Done** — fail-closed semantic preflight READY/WARNING/BLOCKED and deterministic tests. PR #2 merged; post-merge CI https://github.com/vinnie-trader/uacee-core/actions/runs/44968560938.
- **SCRUM-12 Done** — read-only loopback LM Studio model discovery, HTTP mock-server tests and discovery CLI. PR #3 merged; post-merge CI https://github.com/vinnie-trader/uacee-core/actions/runs/44969491262. Founder personally reported real Mac LM Studio `runtimeReachable:true`, `modelFound:true`, `executionReady:false`, `DISCOVERED_NOT_READY` for `qwen3.5-4b-mlx`. These are user-reported terminal results, documented in Jira; model revision/hardware/oracle have **not** been independently verified.
- **Knowledge Bank:** documentation PR #4 https://github.com/vinnie-trader/uacee-core/pull/4 created with four foundational quiz questions and separate answer key. **Check live PR status; not approved/merged at time of writing.**

## Current milestone: SCRUM-13

[Jira SCRUM-13](https://uacee.atlassian.net/browse/SCRUM-13): opt-in bounded local inference smoke test. Working branch `SCRUM-13-controlled-inference`. Scope: localhost-only `POST /v1/chat/completions`, fixed limited request, deterministic mock HTTP tests, model-ID matching, latency/token evidence, refusal/error paths. A successful smoke test proves neither execution readiness nor FROM→TO suitability. **Check live Jira / PR / CI; branch status can change after this note.**

## Current limitations and future work

- Actual hardware fit/context/provenance attestation, authoritative fixture rights and independent oracle verification remain unsatisfied.
- Real LM Studio inference on founder's Mac not yet witnessed for SCRUM-13.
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

> Resume UACEE engineering. Read `ops/UACEE-RESUME.md` from the `vinnie-trader/uacee-core` GitHub repository, then verify live Jira SCRUM-13 and GitHub PR/CI state. Apply PROGRESS-001 and our Learning-First workflow: first recap completed milestones, ask 3–5 questions with explanations, then continue the next approved milestone. Use What → Why → How → Evidence → Reflection. Keep Jira authoritative for work, GitHub authoritative for code, and never claim a mocked test is real model evidence. Do not merge without my explicit approval.
