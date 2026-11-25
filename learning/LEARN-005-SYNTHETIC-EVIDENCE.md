# LEARN-005 — Repeatability, integrity and execution are different evidence

Date: 25 November 2026. Work: AS-001 / [SCRUM-7](https://uacee.atlassian.net/browse/SCRUM-7). Format: Understand → Implement → Verify → Reflect → Progress. No learner assessment was administered or scored during autonomous delivery.

## What and why

The synthetic pair coordinator existed, but lacked a small reproducible command-line journey and consolidated assurance handover. A fixed scenario CLI makes the core state machine inspectable without introducing live runtime authority, a new scorer or a general evidence platform.

## How

The [CLI](../src/cli/demo-synthetic-pair.ts) constructs a fixed synthetic request, placeholder plan and scripted evidence. It calls the existing pure evaluator, serializes the result, and verifies readback against the supplied pinned request/plan. The caller must declare a full commit; the CLI does not authenticate it. Fixed simulated time and scripted zero elapsed values are labelled distinctly from actual verification timestamps and test-process durations.

## Observations and evidence

- All seven scenarios repeat across separate processes with identical bytes and pair digests. See [verification](../docs/evidence/AS-001/verification.json) and [packages](../docs/evidence/AS-001/scenarios.json).
- The original 110 tests and assertions are retained; the only original-test edit corrects a misleading paper source label. The extended suite passes 122/122 locally.
- A valid checksum is not a signature. Even pinned semantic readback can only establish consistency with the caller's supplied inputs, not that those inputs were independently authorised.
- A valid INCOMPLETE record remains incomplete; an intentionally expired plan rejects both roles. Exit 0 from the demonstrator means the demonstration ran, not that the model passed.
- The restricted Phase A environment prevented mock servers from listening. A permitted rerun passed without code/assertion changes. Environmental failures remain evidence rather than being silently discarded.
- A test preloader first used an invalid data-URL `createRequire` base. After that correction, guards caught tsx's own local IPC startup calls. Stack inspection established the source; initializing the loader before application guards resolved the test-boundary error. No network assertion was weakened or counter reset.

## Uncertainty and reproduction

Use the commands in [paired evaluation](../docs/PAIRED-EVALUATION.md). Run the full suite in an environment permitting its loopback mock servers. Node 24.21.0 was executed; Node 22 remains unverified and must be independently checked on an approved environment. No real model, statistical method, trusted grant or durable storage is validated by these examples.

## Reflection and proposed Knowledge Bank additions

These are proposed discussion questions, not a completed quiz or new access gate:

1. Can a package authenticate its own declared commit and approval merely by including them and a checksum? Explain the need for independently trusted pinned inputs and authority.
2. Why can a record pass integrity checks while remaining INCOMPLETE or ineligible for a comparison?
3. What does repeatability across separate synthetic processes prove, and what does it leave unproven about a real model/runtime?
4. How would you distinguish a loopback permission failure from an adapter defect without weakening either test?
5. Why must network instrumentation state whether it covers loader startup, application execution or OS-level isolation?

Next exercise after human direction: independently reproduce the package/readback checks on Node 22 and review the G2 checklist. Proposed next engineering sprint: design a separately authorised live paired exact-text slice with explicit configurations, independent oracle, runtime bounds and preserved original evidence. Do not execute it under AS-001.
