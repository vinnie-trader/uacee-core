# UACEE Defect Catalogue

**Purpose:** Preserve and classify potential issues observed during UACEE implementation, inference, tests and evaluation. This is the **operational findings layer**, separate from the [Knowledge Bank](../knowledge-bank/README.md), which captures concepts, questions and learned understanding.

**Governing principle:** [DEFECT-001 — No Finding Left Behind](../governance/DEFECT-001.md). A model's statement is a reported claim, not an independently proven defect.

## Layer responsibilities

| Layer | Captures | Does not claim |
|---|---|---|
| Knowledge Bank (`knowledge-bank/`) | What we understand, explanations, assessments and reusable learning | That learning notes constitute defect evidence |
| Defect Catalogue (`defect-catalogue/`) | What went wrong or looked suspicious, reproduction/evidence links, suspected origin, investigation and disposition | That every finding is a confirmed software defect |
| Jira | Canonical issue ownership, workflow, priority and acceptance | Repository files replace issue tracking |
| GitHub PR/CI | Code changes, reviews, commits and test-run evidence | Mock CI equals real inference |

## Minimum finding fields

- **Finding ID** (stable and unique within the catalogue), **date**, **Jira reference**, and **run / evidence link**.
- **Observation:** What was actually seen; distinguish direct tests, operator-reported terminal output, mocked CI and hypotheses.
- **Detection source:** UACEE, LLM, CI or human operator.
- **Suspected origin:** UACEE, MODEL, RUNTIME, FIXTURE, ENVIRONMENT or UNKNOWN. Attribution must remain provisional until verified.
- **Severity and priority:** Separate impact from scheduling urgency, and record who determined them.
- **Verification state:** REPORTED, INVESTIGATING, CONFIRMED, DISPROVED or INCONCLUSIVE.
- **Disposition / owner:** Resolution, next investigation action, evidence refs and any authorised risk acceptance. Keep history when classification changes.

Report potentially serious issues promptly; never suppress findings because they are low severity. Link repeated observations to a common finding rather than silently dropping or duplicating them.

## Catalogue index

- [SCRUM-13 — Controlled LM Studio inference observations](./SCRUM-13.md)
- [AS-001 — Synthetic delivery and assurance findings](./AS-001.md)

## Boundaries

This is a **small, human-reviewed evidence catalogue**, not an automated issue tracker or defect-management platform. Do not put proprietary prompts, credentials, private chain-of-thought or unnecessary generated reasoning text here. Use links to Jira, GitHub and approved evidence; preserve provenance. Follow [PROGRESS-001](../governance/PROGRESS-RULE.md) by prioritising the core FROM→TO evaluation engine. New records do not automatically create Jira tickets or close findings.
