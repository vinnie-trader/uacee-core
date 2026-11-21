# UACEE — Operational Readiness Backlog

**Purpose:** Track operational hardening work without disrupting the primary FROM → TO LLM feasibility MVP. Apply [PROGRESS-001](../governance/PROGRESS-RULE.md): only promote operational work when the current delivery stage, a risk, or a milestone warrants it.

## Current position (21 November 2026)

The founder considers the **current project storage and backup arrangements reasonably sufficient for the present development stage**. UACEE has a private GitHub repository for versioned project artefacts and a separate ChatGPT workspace. This is a **provisional risk acceptance**, **not a claim that an independent backup or restore test has been completed**.

## Deferred operational readiness items

| ID | Work item | State | Trigger for promotion | Completion evidence |
|---|---|---|---|---|
| OPS-001 | Configure independently stored encrypted backups of Git repository including history | BACKLOG — deferred | Larger codebase, additional collaborators, external pilots, or increased data/IP exposure | Encrypted backup available outside GitHub; recovery credentials accessible |
| OPS-002 | Export and maintain approved copies of critical ChatGPT Space pages | BACKLOG — deferred | Increased reliance on workspace records or upcoming commercial/pilot activity | Versioned, readable copies of constitution, roadmap, decisions and specifications |
| OPS-003 | Perform clean-machine repository and document restoration drill | BACKLOG — deferred | Before external pilot or significant production investment | Dated documented restoration with integrity checks and gaps |
| OPS-004 | Review account recovery, MFA and backup key custody | BACKLOG — deferred | Additional contributors or elevated confidentiality requirements | Owner-approved checklist and tested recovery arrangements |
| OPS-005 | Define backup cadence, ownership, retention and operational incident response | BACKLOG — deferred | Operational workload rises or commercial readiness phase | Documented policy and evidence of at least one successful cycle |

## Decision

**OPS-DEC-001 — Accept present coverage for current MVP phase.** We will not stop Evaluation Profile Schema v1.0 or the first FROM → TO feasibility experiment to implement the deferred items above. Revisit them on the triggers noted, and certainly before an external design-partner pilot involving sensitive assets.

Related plan: [Recovery Plan](RECOVERY-PLAN.md).
