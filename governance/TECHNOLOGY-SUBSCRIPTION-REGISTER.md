# UACEE — Technology, Subscription & Decision Register

**Register ID:** TECH-REG-001  
**Established:** 21 November 2026  
**Owner:** UACEE founder  
**Purpose:** Preserve an auditable inventory of every material subscription, application, service, framework, model and development tool considered or adopted for UACEE, including *why*, *when*, *by whom*, *cost/licence*, alternatives and review triggers.

**Scope:** Only UACEE project tools, not every product installed on a founder's personal machine or used at work. Do not transfer an employer's licences, data or infrastructure into UACEE.

## Lifecycle semantics

- **ACTIVE / CONFIRMED:** Usage and project relevance established; not necessarily a new paid purchase.
- **EXPERIMENTAL:** Used in a trial or previous POC; not a committed production dependency.
- **SELECTED / PENDING SETUP:** Direction agreed, but account, connection or configuration incomplete.
- **PROPOSED / DEFERRED:** Mentioned or recommended, not adopted.
- **REJECTED / RETIRED:** Not selected or no longer needed, with recorded rationale.
- **REVIEW REQUIRED:** Need to validate account, licensing, costs or actual project usage.

**Cost precision:** Do not infer subscription prices from product plans. Record *free tier available* separately from *account billed amount*. If unverified, use **UNKNOWN / VERIFY**. Record pricing currency, billing cycle, seat count and verification date when actual invoices/settings become available. **Paid ChatGPT subscription is confirmed by the founder**; dates and actual charge remain unverified.

**Subscription lifecycle & restrictions:** For every hosted subscription, SaaS app, paid licence or quota-limited free tier track **start/activation date, trial expiry (if any), billing interval, next renewal/charge date, contractual expiry/end date (if any), auto-renewal status, cancellation notice/deadline, plan restrictions, quotas, overage policy, verified price, payment owner, source and last-verified date**. Rolling subscriptions may have no fixed end date: distinguish **next renewal** from **expiry**. Unknown fields must explicitly say **NOT VERIFIED**. Canonical lifecycle ledger: [ops/SUBSCRIPTION-LIFECYCLE-LEDGER.md](../ops/SUBSCRIPTION-LIFECYCLE-LEDGER.md).

## Active project systems and decisions

| ID | Product or tool | Type | Status | Why selected / intended role | Alternatives or trade-offs | Billing / licence status | Decision |
|---|---|---|---|---|---|---|---|
| TECH-001 | GitHub private repository `vinnie-trader/uacee-core` | Source control, audit trail | **ACTIVE / CONFIRMED** | Durable machine-independent version history for charter, evaluation specs, decisions and later code | Local Git only risks device loss; other remote Git hosts possible | Current billing and plan **UNKNOWN / VERIFY**; private repository confirmed | DEC-TECH-001 |
| TECH-002 | ChatGPT Plus / ChatGPT Space — UACEE workspace | Research and project knowledge | **ACTIVE / CONFIRMED** | Maintain roadmap, research notes, decisions and deliberations alongside engineering | Markdown-only or separate wiki; avoid treating chats as sole backup | **ChatGPT Plus paid subscription (user-confirmed)**; next renewal **30 November 2026 (user-reported)**; billed amount, original start date and quota **TO VERIFY**; see [Subscription Ledger](../ops/SUBSCRIPTION-LIFECYCLE-LEDGER.md) | DEC-TECH-002 |
| TECH-003 | GitHub connection in ChatGPT | Repository editing/integration | **ACTIVE / CONFIRMED** | Supports remote edits and versioned project records without dependence on a single laptop | Manual Git/CLI | Connector-specific billing **UNKNOWN / VERIFY** | DEC-TECH-003 |
| TECH-004 | JSON Schema Draft 2020-12 | Evaluation profile contract standard | **ACTIVE / DRAFT ADOPTED** | Portable, independently checkable FROM→TO configuration structure | Ad-hoc JSON, proprietary schema, YAML-only | Standard/specification; validator implementation not yet selected or tested | DEC-TECH-004 |

## Experimental / candidate technologies (NOT assumed adopted for production)

| ID | Product or tool | Type | Status | Why considered / evidence | Alternatives or trade-offs | Billing / licence status | Decision |
|---|---|---|---|---|---|---|---|
| TECH-005 | LM Studio | Local inference runtime | **EXPERIMENTAL — baseline POC** | Previously used to run a local 4B Qwen coding evaluation and expose a local chat endpoint; meaningful baseline for comparing replacements | Ollama and other local runtimes | Product licensing and commercial-use terms **REVIEW REQUIRED** | DEC-TECH-005 |
| TECH-006 | Qwen 3.5 4B MLX | Candidate baseline model | **EXPERIMENTAL — FROM example** | Known local starting point on Mac M2 / 8GB; observed issues motivate independent evaluation | Other quantisations, models and hosted APIs | Exact checkpoint, version, model licence and commercial suitability **REVIEW REQUIRED** | DEC-TECH-006 |
| TECH-007 | Apple MacBook Air M2 / 8GB | Existing development/evaluation hardware | **EXPERIMENTAL — FROM machine** | Reuse available device and measure realistic constrained-hardware fit | Larger-RAM Mac or standalone inference box | Existing hardware; attributable cost not yet assessed | DEC-TECH-007 |
| TECH-008 | TypeScript / Node.js | Proposed implementation stack | **SELECTED DIRECTION — NOT YET IMPLEMENTED IN THIS REPO** | Familiarity, portability and strong support for validators, model adapters and test automation | Python-based engine; mixed-language stack | Open-source ecosystems; exact packages/licences must be reviewed | DEC-TECH-008 |
| TECH-009 | Playwright | Test automation for possible future UI | **PROPOSED** | Existing expertise and browser E2E support if local UI is built | Vitest-only API tests, Cypress | Package licence/version **VERIFY BEFORE ADOPTION** | DEC-TECH-009 |
| TECH-010 | Ollama | Alternative local runtime | **RESEARCH / POSSIBLE TO** | Useful as a controlled comparison runtime; avoid hard-coding to LM Studio | LM Studio or hosted endpoints | Licences, resource fit and costs **VERIFY** | DEC-TECH-010 |

## Pending / proposed services and interface components

| ID | Product or tool | Type | Status | Reason for consideration | Why not active now | Billing / licence status | Decision |
|---|---|---|---|---|---|---|---|
| TECH-011 | Jira Cloud | Work tracking | **SELECTED / PENDING SETUP** | Epics, tasks, dependencies and issue visibility for UI feature and milestones | Atlassian connection and Jira project not confirmed; GitHub Issues remains a viable lighter alternative | **Free tier discussed; actual tenant/plan, limits and billing not verified** | DEC-TECH-011 |
| TECH-012 | Atlassian ChatGPT integration | Jira/Confluence connector | **PROPOSED / NOT CONNECTED** | Allow creation and updates of Jira items from chat | Requires user account connection and project access | Connector charges/availability **UNKNOWN / VERIFY** | DEC-TECH-012 |
| TECH-013 | Local browser control panel | Product component | **PROPOSED / DEFERRED** | Help users select FROM/TO, run preflight, inspect evaluations | Core engine and CLI must work first; avoid UI-led scope drift | No vendor selected | DEC-TECH-013 |
| TECH-014 | React | Potential local UI framework | **PROPOSED / DEFERRED** | Familiar ecosystem for a small browser interface | No need to commit to frontend dependencies before backend works | Package and transitive licence review on adoption | DEC-TECH-014 |
| TECH-015 | Ajv (Draft 2020-12 validation) | Potential JSON Schema validator | **PROPOSED / NOT INSTALLED** | Standard validator option for TypeScript profile validation | Needs actual evaluation and tests; not yet a dependency | Licence/version/security review on selection | DEC-TECH-015 |

## Decision rationale and trade-off log

| Decision ID | Date | Disposition | Rationale | Reconsider when |
|---|---|---|---|---|
| DEC-TECH-001 | 2026-11-21 | ADOPT | Private GitHub chosen as durable, version-controlled home for technical artefacts and code | Security/commercial scaling requirements change |
| DEC-TECH-002 | 2026-11-21 | ADOPT | ChatGPT Space retained as collaborative research and working knowledge hub; not sole canonical code store | Need independent project knowledge export/integration |
| DEC-TECH-003 | 2026-11-21 | ADOPT | Connected GitHub editing supports controlled updates to private repository | Broader team or granular permissions required |
| DEC-TECH-004 | 2026-11-21 | DRAFT ADOPT | JSON Schema is machine readable and independently verifiable; automated validation is not yet complete | Proof-of-concept schema tests and review |
| DEC-TECH-005 | 2026-11-21 | POC CONTEXT | LM Studio used in earlier local evaluation; runtime is part of FROM profile, not a platform lock-in | First comparative run |
| DEC-TECH-006 | 2026-11-21 | POC CONTEXT | Qwen 3.5 4B MLX baseline is an observed starting point; exact identity requires pinning | First comparative run |
| DEC-TECH-007 | 2026-11-21 | POC CONTEXT | Existing 8GB M2 establishes practical low-memory baseline | Candidate hardware comparison |
| DEC-TECH-008 | 2026-11-21 | PROVISIONAL DIRECTION | TypeScript/Node aligns with current capabilities; no production engine chosen by evidence yet | First validator implementation |
| DEC-TECH-009 | 2026-11-21 | DEFER | Playwright useful for future UI tests, not a blocker for profile validation | UI feature approved for execution |
| DEC-TECH-010 | 2026-11-21 | RESEARCH | Evaluate Ollama if it helps answer FROM→TO feasibility | Define TO configuration |
| DEC-TECH-011 | 2026-11-21 | PENDING SETUP | Jira Cloud Free proposed to track Epics/features; no Jira issue or tenant verified | Jira account and project connected |
| DEC-TECH-012 | 2026-11-21 | PENDING CONNECTION | Atlassian connector would permit direct ticket creation from ChatGPT | User connects approved Jira instance |
| DEC-TECH-013 | 2026-11-21 | DEFER | Engine-first, UI-ready; no standalone dashboard product | Preflight engine can serve real results |
| DEC-TECH-014 | 2026-11-21 | DEFER | React is an option, not a technical commitment | Minimal interface implementation begins |
| DEC-TECH-015 | 2026-11-21 | RESEARCH | Ajv is one possible standards validator; implementation and selection require actual tests | Profile validation sprint |

## Mandatory fields for every new technology or subscription

Record **ID, vendor/product, purpose, category, status, responsible owner, decision date and reviewer, business justification, rejected alternatives, data exposure, IP/licence conditions, source link, billed plan/price/currency/cadence (or UNKNOWN), activation/start date, trial end, next payment/renewal date, contractual expiry (if one exists), auto-renewal, cancellation deadline and requirements, usage limits/restrictions/overage terms, dependencies, measurable evaluation criteria, review trigger and current decision reference**. Record proposed and actual costs separately. Do not enter credentials, payment details or personal identifying information.

## Change control

1. Before adoption or paid renewal, apply [PROGRESS-001](PROGRESS-RULE.md): how does this advance FROM→TO feasibility, necessary governance or an evidenced near-term product need?
2. Compare alternatives and the total cost of ownership (hosting, compute, storage, subscription, operational effort, tokens, licences and switching cost).
3. Obtain founder approval before any new paid subscription or increase in spend.
4. Distinguish **decision to evaluate** from **decision to adopt**; don't mark proposals as installed or purchased.
5. Log changes with evidence and Git commit history; review at milestones or when costs/terms change.

Related records: [Decisions](../docs/DECISIONS.md) · [Project charter](../docs/PROJECT-CHARTER.md) · [Operational readiness backlog](../ops/OPERATIONAL-READINESS-BACKLOG.md).
