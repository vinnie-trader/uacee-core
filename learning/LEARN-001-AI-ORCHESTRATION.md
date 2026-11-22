# LEARN-001 — Human-governed AI orchestration with Jira and GitHub

**Date:** 2026-11-22  
**Scope:** UACEE internal engineering delivery and learning  
**PROGRESS classification:** SUPPORTING; bounded engineering workflow for delivering the core FROM→TO evaluation MVP  
**Decision:** AI-assisted orchestration now; evaluate autonomous orchestration later.

## 1. Problem and goal

We want a human to approve a milestone, and ChatGPT to coordinate actionable work across Jira and GitHub **during an active working session**: understand requirements, inspect code, implement, review evidence and update ticket progress. The human retains scope, security and release authority.

This is **not yet** an unattended autonomous controller, and must not displace the product mission: objective evidence for whether a candidate TO model/runtime/hardware setup can replace FROM.

## 2. Responsibility and authority

| Actor/system | Responsibility | Authoritative record |
|---|---|---|
| Human product owner | Decide priorities, approve significant changes, accept risks and release | Approved decisions and explicit approvals |
| ChatGPT | Explain, plan and invoke permitted Jira/GitHub operations in the active conversation; validate tool responses; report unknowns | Not a persistent system-of-record |
| Jira Cloud (`uacee.atlassian.net`, project **UACEE CORE**, key **SCRUM**) | Requirements, acceptance criteria, assignments, dependencies, delivery status | Jira issues |
| GitHub (`vinnie-trader/uacee-core`) | Source, schemas, tests, review, commits and CI evidence | Git history and CI run results |
| ChatGPT Space | Exploratory notes and discussion | Not authoritative for code or ticket status |
| `learning/` and `research/` in GitHub | Durable learning and explicitly unverified research | Version-controlled documents |

**Single-source-of-truth principle:** exactly one authoritative home per artefact. Other systems link to it instead of maintaining competing copies.

## 3. Architecture, explained

Human → ChatGPT orchestration → [Jira connector + GitHub connector] → inspect results → next permitted action.

Jira ↔ GitHub may also exchange *development linkage* (commit/PR/branch issue references). That integration alone does not cause ChatGPT to run, implement tickets, or truthfully close issues. MCP/connectors expose operations to an AI client, but do not automatically provide a scheduler, event listener, durable state or autonomous task executor.

An *autonomous* future system would additionally require verified event triggers, persistent execution, bounded permissions, idempotency, checkpoints, error handling, observability and human approval gates.

## 4. Worked example: SCRUM-9

[Jira SCRUM-9](https://uacee.atlassian.net/browse/SCRUM-9) — Evaluation Profile v1.0 validator. Parent Epic: [SCRUM-5](https://uacee.atlassian.net/browse/SCRUM-5).

**Observed/verified during chat:**
- Atlassian connector could list the actual project and its existing starter tickets.
- We created four scoped Epics [SCRUM-5](https://uacee.atlassian.net/browse/SCRUM-5) through [SCRUM-8](https://uacee.atlassian.net/browse/SCRUM-8) and implementation tasks [SCRUM-9](https://uacee.atlassian.net/browse/SCRUM-9), [SCRUM-10](https://uacee.atlassian.net/browse/SCRUM-10), [SCRUM-11](https://uacee.atlassian.net/browse/SCRUM-11).
- We committed TypeScript validator, command-line interface, 13 unit-test cases, CI workflow and documentation to GitHub.
- We moved SCRUM-9 to **In Progress** and posted a checkpoint comment.
- The existing schema remained present and unchanged on inspection after Jira–GitHub authorisation.

**NOT YET VERIFIED:**
- Successful dependency installation, TypeScript typecheck and automated test execution.
- A passing GitHub Actions run linked to an exact commit.
- A committed `package-lock.json`, branch protection, PR review or actual release eligibility.
- Automatic Jira–GitHub development linking: user authorised integration, but ticket's Development section has not yet been independently confirmed.

**Important:** A structurally valid profile is **not** execution-ready. Placeholder TO, unverified oracle or unpinned model revision must be handled by [SCRUM-10](https://uacee.atlassian.net/browse/SCRUM-10).

## 5. Delivery lifecycle we are learning

1. **Read:** Fetch Jira ticket, acceptance criteria, dependencies and current status.
2. **Plan:** Check PROGRESS rule and inspect actual repository state.
3. **Implement:** Prefer issue-linked branch `SCRUM-9-profile-validator` and commits referencing `SCRUM-9`; inspect diffs and avoid unrelated changes.
4. **Verify:** Run typecheck, unit tests, CI; retain run URL, SHA, results, limitations and failures.
5. **Review:** Require human approval for significant architecture, security, merge or releases.
6. **Synchronise:** Comment with real GitHub evidence, transition In Progress → In Review → Done only when exit criteria met.
7. **Learn:** Update this journal with observed results and reproducible commands.

Suggested gating: ticket creation → To Do; active implementation → In Progress; reviewable PR with passing CI → In Review; reviewed and merged code with acceptance evidence → Done. Exact status transitions depend on the Jira workflow.

## 6. First hands-on exercise

Open the [SCRUM-9 ticket](https://uacee.atlassian.net/browse/SCRUM-9) and [GitHub Actions](https://github.com/vinnie-trader/uacee-core/actions) side by side.

- Inspect requirements, acceptance criteria, current status and Development area in Jira.
- Check whether the **Profile schema validation** workflow has a run, whether it passed and which commit SHA it tested.
- On a machine with Node/npm: `npm install`, `npm run typecheck`, `npm test`, `npm run validate:profile -- examples/evaluation-profile.template.json`.
- Record the actual output, any failures and the exact commit; **do not report tests as passed before running them**.

Reference: [validator documentation](../docs/SCHEMA-VALIDATOR.md).

## 7. Four questions for each lesson

**What?** What changed?  
**Why?** How does it support UACEE?  
**How?** Which tools/commands were used?  
**Evidence?** What was observed and what remains unverified?

## 8. Next learning topics

MCP tool calls and consent boundaries; commits vs branches vs PRs; GitHub Actions; verification gates; idempotent Jira updates; event/webhook triggers for a possible later controlled autonomous orchestrator. See [research note](../research/RESEARCH-005-ORCHESTRATION-AUTONOMY.md).

## 9. CI debugging exercise — 22 November 2026

**Incident:** GitHub Actions [run 44965512881](https://github.com/vinnie-trader/uacee-core/actions/runs/44965512881) failed on commit `8d73b83`. Dependency install succeeded, but TypeScript `npm run typecheck` stopped with TS2351 (Ajv constructor), TS2349 (ajv-formats callable) and TS7006 (implicit-any validation error). Unit tests did **not** run in that failed job.

**Diagnosis:** NodeNext + CommonJS module export compatibility. Ajv and ajv-formats default imports resolved to module namespaces. The first repair selected `.default` exports and explicitly typed Ajv errors. CI then found TS2769: schema JSON typed as `unknown` cannot be passed to `compile`; the second repair declares the parsed document as Ajv `AnySchema`.

**Practice:** read CI job logs → identify the earliest failing gate → make a minimal change on a `SCRUM-9` branch → open [PR #1](https://github.com/vinnie-trader/uacee-core/pull/1) → check new CI run → only merge on verified success. Upgraded checkout/setup-node actions to v5 to address the separate non-blocking Node.js 20 runtime deprecation warning.

**Evidence status at this entry:** PR changes committed; new CI result must be independently checked. No claim that unit tests passed or SCRUM-9 is complete.
