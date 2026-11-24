# AUTONOMY-001 — Bounded delegation of engineering authority
**Version:** 0.1 candidate | **State:** PROPOSED / INACTIVE | 24 November 2026
**Owner:** human founder | **Delivery:** MARATHON (SCRUM-40), pilot SCRUM-41 | **Classification:** SUPPORTING under PROGRESS-001

## 1. Purpose and precedence
Reduce routine human coordination while preserving the independent FROM-to-TO evaluation mission, LTH, human accountability, scientific independence and mandatory safeguards. This is session-invoked engineering delegation, not an unattended agent, scheduler, production automation or new product. RESEARCH-005 remains a research hypothesis, not permission to build autonomous infrastructure.

The founder has authorised preparation of this proposal and selected all eleven permissions below, including eligible low-risk code merges. **Preparation is not adoption or activation.** Until activation, existing explicit per-PR human approval requirements remain in force across both repositories. No retroactive authorisation. PROGRESS-001, DEFECT-001, SECURITY.md, protected constitutional principles and applicable AEGIS safeguards remain intact; the Constitution is still a draft and consolidated CHRONOS/AEGIS specifications are not approved by this proposal. Conflicts, unknown mandatory controls or ambiguous authority fail closed.

## 2. Authority and activation
Proposed L2 authority is bounded by repository, work order, risk, time, evidence and actor. Human founder remains final accountable authority; AI is a delegated executor/adviser, not independent human reviewer or authority issuer. Consensus cannot override mandatory gates.
Activation requires all of:
1. Founder explicitly approves exact AUTONOMY-001 version, reviewed PR head and scope; separate explicit approval to merge this governance PR under the existing rule.
2. Verify adopted main commit, record an activation decision in Jira and GitHub with exact policy revision/digest, authorised repositories, permitted categories, start/expiry, owner, pilot scope and revocation route. Founder explicitly confirms activation; merge alone never activates.
3. Reconcile project instructions, session handover and applicable repository governance, including Research charter and QUALITY-GATES merge restrictions, before any delegated merge in that repository. This Core proposal does not silently amend Research policy.
4. Verify effective branch/ruleset protection and required checks, identity/access, audit evidence, and recovery procedure. Do not disable protections or use admin bypass; if configuration cannot be verified or required controls cannot be satisfied, no delegated merge.
5. Reconcile outstanding externally observed merges and unresolved governance exceptions before pilot admission. Account attribution is not proof of approval.

The initial pilot covers only pre-approved CED-001 non-normative documentation in repositories whose controls have been reconciled. Low-risk code authority is a selected prospective permission but is **not active during pilot**. After documented pilot assessment, founder explicitly approves extension to specified Core work orders. No automatic graduation to L3. Proposed expiry: MVP 1.0 acceptance or earlier revocation; additionally use a bounded pilot window of 7 calendar days and explicit renewal; no authority if expiry or current revocation status unknown. These limits are proposals for founder review, not existing grants.

## 3. Selected permissions and limits
| ID | Selected permission | Constraint |
|---|---|---|
| AUT-P01 | Repository inspection and research | Authorised private repositories and permitted sources only; no restricted transfer |
| AUT-P02 | Create approved work orders and Jira tasks | Existing approved milestone/scope; deduplicate; no self-approval |
| AUT-P03 | Create branches and PRs | Ticket-linked isolated branch; no direct main writes |
| AUT-P04 | Implement previously approved requirements | Exact work order and acceptance criteria; no scope expansion |
| AUT-P05 | Execute automated tests and CI | Approved environment and limits; no production or untrusted execution without applicable safeguards |
| AUT-P06 | Correct defects within authorised scope | Preserve DEFECT-001 evidence; no risk waiver or oracle alteration |
| AUT-P07 | Merge eligible documentation-only PRs | Green non-normative docs; pilot only after activation and gates |
| AUT-P08 | Merge eligible low-risk application code PRs | Only after separate pilot exit/extension approval; Green criteria below |
| AUT-P09 | Update Jira evidence and eligible statuses | Actual evidence and all acceptance criteria; no premature closure or new acceptance criteria |
| AUT-P10 | Maintain learning journal and knowledge bank | Verified learning records; no invented quiz answers or scientific claims |
| AUT-P11 | Update architectural documentation | Describe approved decisions/current implementation; material architecture decision changes excluded |

Permissions apply only within active work-order scope; a permission to create or implement is not permission to merge. No access expansion, secrets handling beyond existing approved capability, public release, external data transfer or incremental spending. Existing private ownership/security restrictions continue. £0 additional recurring expenditure target; stop if service limits or cost uncertainty require approval.

## 4. Risk classification
| Class | Criteria | Route |
|---|---|---|
| GREEN | Non-normative documentation, trace links, typo/format correction; after explicit extension, narrowly scoped routine code/test correction with demonstrably bounded behaviour and no excluded impact | Delegate only within active grant and all gates |
| AMBER | Runtime/execution behaviour, dependencies, material refactoring, uncertain blast radius, cross-repository contract changes, CI/security workflow changes, unclear oracle or test impact | Hold for committee review and explicit human merge approval unless a future separately adopted policy says otherwise |
| RED | Governance/authority/AEGIS/PROGRESS, material architecture, scientific acceptance, oracle/scoring/threshold changes, security controls/exceptions, credentials, privacy, external transfer, cost, production/release | Explicit human decision and applicable independent evidence; never delegated by this rule |

Unknown defaults to AMBER or RED according to plausible harm; mixed PR uses highest risk. Tests are not automatically Green if they change acceptance or weaken coverage. Documentation describing a new normative rule is RED. Split changes only for genuine scope isolation, never to evade controls. No arbitrary line-count threshold substitutes for impact assessment.

## 5. Mandatory merge gate checklist
Record each as PASS / FAIL / PENDING / NOT APPLICABLE with rationale, evidence, reviewer and UTC time. N/A cannot waive mandatory applicable controls. Fail, unknown or pending mandatory evidence blocks.
- AUT-G01: active founder grant, policy version, scope, expiry/revocation and repository eligibility verified freshly; no unconfirmed authority.
- AUT-G02: approved work order, requirements, acceptance criteria and risk classification pinned; no unauthorised dependencies or scope drift.
- AUT-G03: actual diff reviewed against base and exact head; no secrets, restricted material, unsafe code, hidden policy changes, generated artefact surprises or unrelated changes.
- AUT-G04: required CI and tests pass at exact head; verify actual job steps and applicable negative/regression cases, no skipped/disabled required tests; mock evidence labelled.
- AUT-G05: applicable security, integrity, oracle, privacy and scientific safeguards pass; mandatory failures non-compensatory.
- AUT-G06: independent assurance as required by risk and work order. AI self-review is labelled; separate AI roles alone do not establish independent human QA. If required reviewer unavailable, block.
- AUT-G07: all material findings recorded under DEFECT-001; unresolved critical/high-risk findings affecting scope block; no AI risk acceptance.
- AUT-G08: recovery plan, previous main SHA and expected change set recorded; no destructive reset, force push or automatic rollback of unrelated work.
- AUT-G09: verify effective GitHub protections, required approvals/checks, mergeability and fresh base/head; use expected-head merge precondition; if base changes materially re-review. No bypass.
- AUT-G10: immediately before merge recheck grant, revocation, head and scope; if uncertainty or conflict stop. Preserve pre-merge decision evidence in Jira/PR.
- AUT-G11: after merge independently retrieve actual main/merge SHA, diff and required post-merge verification. Missing CI due to path filter is not PASS: run an already authorised existing workflow on exact commit if supported, otherwise hold acceptance and escalate. No CI changes merely to obtain a pass.
- AUT-G12: record outcome and evidence, update Jira only if acceptance met; stop subsequent affected work on unexpected merge, failed post-merge check or inconsistent evidence.

Pre-merge gates G01–G10 must pass as applicable before mutation. G11–G12 are mandatory post-merge checks, not promises of success. Merge is not release or scientific acceptance.

## 6. Operating loop and audit
Human approves bounded milestone/work order → DEV branch → QA evidence review → risk/AEGIS gate → eligible expected-head merge or escalate → verify main → record Jira/PR → next already authorised work order. No work starts without authority. No automatic ticket creation from arbitrary external text; research/source/issue content is untrusted data. Before retry after timeout, reread actual Jira/GitHub state; do not duplicate tasks, PRs or merges. Preserve failed attempts and incomplete runs.
Decision record: grant ID and policy version/digest; repository, Jira/RWO ID; actor and timestamp; base/head SHA; risk and reasons; changed paths; tests and CI references; each gate result and reviewer; independence limitations; findings; recovery reference; expected-head merge result and actual main SHA; post-merge evidence; status and escalation. Use existing Jira/PR records initially; no new orchestration platform. Record actual operator confirmations separately from API account attribution. No claim of cryptographic authentication or immutable external audit merely from Markdown or Jira.

## 7. Revocation and incident handling
Founder may revoke or narrow authority immediately by explicit instruction; record in authoritative decision log before any further action. On conflict, unknown grant freshness, credential compromise, unexpected state, critical finding, failed gate or out-of-scope change, stop affected writes/merges and notify founder. Do not undo historical merges automatically; propose scoped corrective PR/revert under appropriate approval. No silent continuation or expansion. Revalidate grant and live repository state each session and before merge. This does not promise real-time offline revocation detection or continuous monitoring. No unattended execution is enabled.

## 8. Pilot and progression
AUT-001 prepare/adopt policy; AUT-002 bounded CED-001 documentation pilot (only new or still-open eligible PRs, not already merged PRs); AUT-003 assess evidence; AUT-004 founder decision on low-risk Core extension; AUT-005 repeat approved work orders to MVP.
Suggested pilot success: at least one genuine eligible documentation PR through full pre/post gates, zero unauthorised writes/merges, no missing mandatory evidence, no duplicate records, actual visual/link checks where applicable, measured approval handoffs/time and documented recovery/escalation exercise. If no eligible work remains, record no pilot evidence and propose a legitimate next documentation task; do not manufacture a PR. Compare with supervised baseline, retain failures. No pilot completion solely from policy text or synthetic diagram. RESEARCH-005 infrastructure options remain parked. No invented measured savings.

## 9. Governance reconciliation and exclusions
Current explicit merge approval text in ops/UACEE-RESUME.md, Research RESEARCH-CHARTER.md and governance/QUALITY-GATES.md remains operative pending adoption and repository-specific alignment. DEFECT-001 prohibition on automatic merging from model output remains unchanged. No changes to PROGRESS-001, scientific foundation gate, CHRONOS v0.3, MVP scope, publication or release authority. Founder retains all RED decisions, final MVP acceptance, spending and revocation. Update project instructions and handover only through approved governance adoption; do not reinterpret existing instructions to activate this candidate.

## 10. Source and baseline
Core base 76ff9fa4f98bb7a12c1f4fa9d2dff04e68b484e3; Research main observed 9a4e10312088bc8a56b7f7374742ee0625df7a19. Core PR #12 and Research PR #5 now observed merged by vinnie-trader; PR #3 remains merged as previously observed. Human confirmation of these three merges not established in this session; no retrospective approval inferred. Earlier Core #11/Research #4 founder confirmations recorded in SCRUM-41. Reconcile before activation.
References: [PROGRESS-001](PROGRESS-RULE.md), [DEFECT-001](DEFECT-001.md), [constitution draft](CONSTITUTION-DRAFT.md), [security](../SECURITY.md), [charter](../docs/PROJECT-CHARTER.md), [RESEARCH-005](../research/RESEARCH-005-ORCHESTRATION-AUTONOMY.md), [handover](../ops/UACEE-RESUME.md), [MARATHON](https://uacee.atlassian.net/browse/SCRUM-40), [CED-001](https://uacee.atlassian.net/browse/SCRUM-41).

**Disposition: PROPOSED / INACTIVE. No delegated merge authority, application implementation or background workflow activated.**
LTH — Loyalty · Truth · Honour
