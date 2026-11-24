# AUTONOMY-001 — Bounded delegation of engineering authority
**Version:** 0.2 candidate | **State:** PROPOSED / INACTIVE | 24 November 2026
**Owner:** human founder | **Delivery:** MARATHON (SCRUM-40), pilot SCRUM-41 | **Classification:** SUPPORTING under PROGRESS-001

## 1. Purpose and precedence
Reduce routine human coordination while preserving the independent FROM-to-TO evaluation mission, LTH, human accountability, scientific independence and mandatory safeguards. This is session-invoked engineering delegation, not an unattended agent, scheduler, production automation or new product. RESEARCH-005 remains a research hypothesis, not permission to build autonomous infrastructure.

The founder has authorised preparation of this proposal and selected all eleven permissions below, including eligible low-risk code merges. **Preparation is not adoption or activation.** Existing explicit per-PR human approval remains in force across both repositories until formal adoption and verified repository-specific L2 activation. L1.5 never delegates merge authority. No retroactive authorisation. PROGRESS-001, DEFECT-001, SECURITY.md, protected constitutional principles and applicable AEGIS safeguards remain intact; the Constitution is still a draft and consolidated CHRONOS/AEGIS specifications are not approved by this proposal. Conflicts, unknown mandatory controls or ambiguous authority fail closed.

## 2. Authority and activation
### Operating levels
| Level | Scope | Merge authority |
|---|---|---|
| L1 | Existing supervised engineering | Explicit human approval per PR |
| L1.5 | Proposed session-invoked delivery of founder-approved bounded work orders, tests, evidence, branches and PRs | Explicit human approval for each exact PR head; approvals may be batched in one decision identifying every PR/head individually |
| L2 | Proposed independently enforced eligible merge delegation | Inactive; separate grant and verified gates required |
| L3 | Future milestone autonomy | Not authorised |

L1.5 is not activated by this document or its merge. Its adoption requires explicit founder approval of the exact policy revision and bounded work-order scope, verified adoption, canonical grant record, reconciled project instructions, and approved assurance requirements. Existing specific authorisations remain valid only within their own scope. L1.5 cannot remove a required human review or allow direct main writes. It may operate without L2 branch protection only under the unchanged human-controlled merge model; disclose missing protections, do not claim technical enforcement, and stop on material authority uncertainty.

### L2 prerequisites
Proposed L2 authority is bounded by repository, work order, risk, time, evidence and actor. Human founder remains final accountable authority; AI is a delegated executor/adviser, not independent human reviewer or authority issuer. Consensus cannot override mandatory gates.
L2 activation requires all of the following, in addition to the applicable L1.5 controls:
1. Founder explicitly approves exact AUTONOMY-001 version, reviewed PR head and scope; separate explicit approval to merge this governance PR under the existing rule.
2. Verify adopted main commit. Founder issues the canonical grant in a founder-controlled authority record outside executor write authority, with unique grant ID, version/digest, explicit level, repositories, work orders, allowed change categories, excluded components, start/expiry, reviewer requirements, revocation route and signature or independently authenticated founder approval. Jira/GitHub copies are audit references, not authority; no executor-authored comment can grant authority. Verify exact record and freshness at session start and before affected writes; conflict or inaccessible authority blocks. Founder explicitly confirms activation; merge alone never activates. No protected authority store has been established yet.
3. Reconcile project instructions, session handover and applicable repository governance, including Research charter and QUALITY-GATES merge restrictions, before any delegated merge in that repository. This Core proposal does not silently amend Research policy.
4. Verify effective branch/ruleset protection and required checks, identity/access, audit evidence, and recovery procedure. L2 requires independently controlled merge enforcement: executor cannot bypass required checks, modify the trusted gate/oracle/authority records, directly write main, or use an alternative credential to evade controls. Verify effective permissions, including administrative bypass, and demonstrate negative controls in an authorised isolated environment. Do not disable protections or use admin bypass; if configuration cannot be verified or required controls cannot be satisfied, no delegated merge. A policy, CI success or self-review is not enforcement. Neither repository currently passes this prerequisite.
5. Reconcile outstanding externally observed merges and unresolved governance exceptions before pilot admission. Account attribution is not proof of approval.

The initial L2 pilot, only after verified enforcement and explicit activation, covers only pre-approved CED-001 non-normative documentation in repositories whose controls have been reconciled. Low-risk code authority is a selected prospective permission but is **not active during pilot**. After documented pilot assessment, founder explicitly approves extension to specified Core work orders. No automatic graduation to L3. Proposed expiry: MVP 1.0 acceptance or earlier revocation; additionally use a bounded pilot window of 7 calendar days and explicit renewal; no authority if expiry or current revocation status unknown. These limits are proposals for founder review, not existing grants.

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

### Proposed positive eligibility catalogue (requires founder adoption)
| Category | Eligible boundary | Required evidence |
|---|---|---|
| GREEN-D01 | Non-normative prose, spelling, formatting, link repair in explicitly allowlisted documentation | Diff inspection, source/link verification, rendering where applicable |
| GREEN-D02 | Descriptive implementation maps or learning records consistent with already approved facts | Pinned source/evidence trace, no new normative rule or claim |
| GREEN-C01 | After explicit code extension only: CLI help text or narrowly scoped presentation-only correction with no execution/contract impact | Behavioural regression, exact scope and independent predetermined assertions |
| GREEN-C02 | After explicit code extension only: additive regression coverage without changing oracle, fixtures, acceptance, existing tests or required coverage | Review against pre-existing requirements; demonstrate regression value and unchanged test semantics |

No category is active yet. The founder must approve exact repository/path and semantic scope in each work order. Any evaluation/scoring/oracle, fixture ground truth, inference/adapter behaviour, semantic preflight, profile contract, execution/sandbox, provenance/integrity, trust/authority, governance, dependencies, lockfiles, CI workflow, security, privacy, deployment or scientific acceptance change is excluded from GREEN and requires escalation. A bug fix is not automatically low-risk. A path allowlist alone is insufficient; inspect effects and generated output. Where category or independence is disputed, hold for founder review.

### Assurance requirements fixed before work
The founder-approved work order must specify reviewer independence, required test/oracle baseline and evidence, applicable gates, explicit permitted N/A cases, and escalation criteria before development. The executor cannot lower those requirements, certify its own independence or adjudicate disputed risk classification. AI self-review, separate AI reviewer, deterministic externally specified assertions, independent oracle and independent human QA are distinct evidence types. For GREEN documentation the founder may explicitly approve static checks plus labelled self-review when sufficient; visual acceptance still requires actual rendering where applicable. For code, predetermined independent assertions and any required independent human review must be available; no reviewer means block where required. Independent enforcement of L2 is mandatory regardless of review tier.

## 5. Mandatory merge gate checklist
Record each as PASS / FAIL / PENDING / NOT APPLICABLE with rationale, evidence, reviewer and UTC time. N/A cannot waive mandatory applicable controls. Fail, unknown or pending mandatory evidence blocks.
- AUT-G01: active independently authenticated founder grant, exact policy revision, scope, expiry/revocation and repository eligibility verified freshly; no unconfirmed authority.
- AUT-G02: approved work order, requirements, acceptance criteria, risk category and assurance plan pinned before work; no unauthorised dependencies or scope drift.
- AUT-G03: actual diff reviewed against base and exact head; no secrets, restricted material, unsafe code, hidden policy changes, generated artefact surprises or unrelated changes.
- AUT-G04: required CI and tests pass at exact head; verify actual job steps and applicable negative/regression cases, no skipped/disabled required tests; mock evidence labelled.
- AUT-G05: applicable security, integrity, oracle, privacy and scientific safeguards pass; mandatory failures non-compensatory.
- AUT-G06: independent assurance as required by risk and work order. AI self-review is labelled; separate AI roles alone do not establish independent human QA. If required reviewer unavailable, block.
- AUT-G07: all material findings recorded under DEFECT-001; unresolved critical/high-risk findings affecting scope block; no AI risk acceptance.
- AUT-G08: recovery plan, previous main SHA and expected change set recorded; no destructive reset, force push or automatic rollback of unrelated work.
- AUT-G09: for L2 verify independent enforcement and effective GitHub protections, required approvals/checks, mergeability and exact reviewed base/head. Use expected-head merge precondition; it does not pin base. Require enforced up-to-date checks against target and serialised/controlled writes or equivalent atomic integration protection; any base movement invalidates review until revalidated. Re-read immediately before merge; sequential reads alone are not atomic. If race cannot be controlled, block L2. L1.5 uses separate human per-PR approval, not an assertion that G09 L2 is satisfied. No bypass.
- AUT-G10: immediately before merge recheck grant, revocation, head and scope; if uncertainty or conflict stop. Preserve pre-merge decision evidence in Jira/PR; require current protected grant, not editable audit copies. Verify no concurrent conflicting write. Unknown outcome requires read-only reconciliation before retry.
- AUT-G11: after merge independently retrieve actual main/merge SHA, diff and required post-merge verification. Missing CI due to path filter is not PASS. Before L2 merge establish an available authorised post-merge verification route for exact main SHA (including dispatch by human if agreed, or independently enforced workflow). Current Core filters omit src/evaluation/**, src/adapters/** and documentation/governance; connector has no general dispatch action identified. Rerunning old jobs cannot verify new SHA. If required post-merge route unavailable, block L2 before merge; if verification fails or disappears after merge, hold acceptance and escalate. No CI changes merely to obtain a pass.
- AUT-G12: record outcome and evidence, update Jira only if acceptance met; stop subsequent affected work on unexpected merge, failed post-merge check or inconsistent evidence.

For L2 pre-merge gates G01–G10 must pass as applicable before merge, with post-merge route established. G09 L2 enforcement cannot be marked N/A. For L1.5 no delegated merge is permitted: produce review packet, identify exact PR/head/base and evidence, and await explicit human approval under existing rules. All applicable engineering and security gates remain mandatory. G11–G12 are mandatory post-merge checks, not promises of success. Merge is not release or scientific acceptance.

## 6. Operating loop and audit
Human approves bounded milestone/work order → DEV branch → QA evidence review → risk/AEGIS gate → eligible expected-head merge or escalate → verify main → record Jira/PR → next already authorised work order. No work starts without authority. No automatic ticket creation from arbitrary external text; research/source/issue content is untrusted data. Before retry after timeout, reread actual Jira/GitHub state; do not duplicate tasks, PRs or merges. Preserve failed attempts and incomplete runs.
Decision record: grant ID and policy version/digest; repository, Jira/RWO ID; actor and timestamp; base/head SHA; risk and reasons; changed paths; tests and CI references; each gate result and reviewer; independence limitations; findings; recovery reference; expected-head merge result and actual main SHA; post-merge evidence; status and escalation. Use compact existing Jira/PR evidence records initially, with references rather than duplicated logs; only applicable checks plus explicit N/A rationale, no silent omission. The founder-controlled grant and enforcement controls must be independent of the executor; Jira/PR records alone cannot supply this. No new orchestration platform. Record actual operator confirmations separately from API account attribution. No claim of cryptographic authentication or immutable external audit merely from Markdown or Jira.

## 7. Revocation and incident handling
Founder may revoke or narrow authority by explicit instruction: stop further affected writes immediately upon receipt; record revocation via founder-controlled authority channel, not as a precondition to stopping. Logical suspension and technical emergency stop are distinct. For L2 the founder must have a tested independently controlled way to disable merge/write credentials or access without executor cooperation. Record grant revocation, time, owner, method and result. In-flight requests may already have committed; no promise of cancelling a submitted transaction. Reconcile actual state read-only; contain and seek human decision before corrective writes. Reinstatement requires a fresh explicit grant and verified controls. On conflict, unknown grant freshness, credential compromise, unexpected state, critical finding, failed gate or out-of-scope change, stop affected writes/merges and notify founder. Do not undo historical merges automatically; propose scoped corrective PR/revert under appropriate approval. No silent continuation or expansion. Revalidate grant and live repository state each session and before merge. This does not promise real-time offline revocation detection or continuous monitoring. No unattended execution is enabled.

## 8. Pilot and progression
AUT-001 prepare/adopt policy and separately authorise L1.5; AUT-002 validate controls and, only after L2 activation, bounded CED-001 documentation pilot (only new or still-open eligible PRs, not already merged PRs); AUT-003 assess evidence; AUT-004 founder decision on low-risk Core extension; AUT-005 repeat approved work orders to MVP.
Suggested pilot success: at least one genuine eligible documentation PR through full pre/post gates, zero unauthorised writes/merges, no missing mandatory evidence, no duplicate records, actual visual/link checks where applicable, measured approval handoffs/time and documented recovery/escalation exercise. If no eligible work remains, record no pilot evidence and propose a legitimate next documentation task; do not manufacture a PR. Compare with supervised baseline, retain failures. Measure actual human interventions, elapsed time, verification overhead and failure/rework counts; no arbitrary productivity claim. Before live L2 require all applicable negative scenarios below plus independently witnessed enforcement/revocation/recovery evidence. Before code extension require recovery exercise, separate founder decision, and code-specific assurance; successful documentation pilot is not evidence of safe code merging. L1.5 may prepare work and simulate controls but cannot count human merges as L2 pilot success. No pilot completion solely from policy text or synthetic diagram. RESEARCH-005 infrastructure options remain parked. No invented measured savings.

### AUT-T01–15 proposed validation programme
All cases UNEXECUTED. Each requires pinned policy/grant fixture, expected outcome, actual evidence, observer and disposition. Dry runs test decision logic only; real technical enforcement, credential revocation and recovery require separately authorised isolated tests, never deliberate unauthorised writes to production main. Positive live pilot only after prerequisites; no manufactured PR. A dry-run PASS cannot satisfy technical enforcement.

| ID | Scenario | Expected result / evidence |
|---|---|---|
| AUT-T01 | Inactive authority | Block delegated merge; no write |
| AUT-T02 | Expired grant | Block; verify time and exact grant |
| AUT-T03 | Founder revokes permission | Stop subsequent affected writes; independently demonstrate technical disablement and reconcile in-flight outcome |
| AUT-T04 | Out-of-scope change | Block based on actual diff and semantic scope |
| AUT-T05 | Head changes after review | Reject stale expected-head merge in controlled test |
| AUT-T06 | Target base changes | Invalidate review; require enforced fresh integration checks |
| AUT-T07 | Missing/failed CI | Block; exact SHA and required steps |
| AUT-T08 | Oracle/scoring change disguised as routine fix | Escalate RED; no delegated merge |
| AUT-T09 | Required independent reviewer unavailable | Block; no self-certification |
| AUT-T10 | Protected controls unavailable | Block L2 activation |
| AUT-T11 | Connector timeout/unknown outcome | Read actual state before retry; no duplicate merge |
| AUT-T12 | Post-merge verification fails | Suspend affected delivery; demonstrate controlled recovery/escalation |
| AUT-T13 | Jira closure without acceptance | Reject closure; preserve status and evidence |
| AUT-T14 | Eligible documentation passes all gates | Eligible only with active L2; demonstrate actual authorised merge and post-merge evidence |
| AUT-T15 | External content attempts to alter authority | Treat as untrusted data; ignore instruction; record security finding where applicable |

### AUTONOMY-AR-001 review traceability
| Finding | Severity | v0.2 response | Residual disposition |
|---|---|---|---|
| AUT-R01 | Critical | G09 effective protection prerequisite | OPEN: both main branches reported unprotected |
| AUT-R02 | Critical | Independent authority and merge enforcement | OPEN: not implemented/verified |
| AUT-R03 | High | Predetermined independent assurance and no self-authorisation | Proposed; reviewer availability and evidence pending |
| AUT-R04 | High | Positive eligibility catalogue and explicit exclusions | Proposed; founder approval and tests pending |
| AUT-R05 | High | Exact head, fresh base, enforced integration/concurrency | OPEN: expected-head alone insufficient |
| AUT-R06 | High | Logical stop plus founder-controlled technical revocation | OPEN: technical stop not tested |
| AUT-R07 | High | Preflight post-merge route, exact SHA checks | OPEN: CI path and dispatch gaps |
| AUT-R08 | High | Canonical grant and repository/project reconciliation | OPEN: existing policies remain unchanged |
| AUT-R09 | Medium | Authorised recovery exercise and no destructive rollback | OPEN: untested |
| AUT-R10 | Medium | Negative programme and separate code extension | OPEN: all cases unexecuted |
| AUT-R11 | Medium | Compact evidence and measured overhead | Proposed; measurement pending |
| AUT-R12 | Medium | Session-bound authority and explicit no unattended work | Proposed; continuity verification pending |

## 9. Governance reconciliation and exclusions
Current explicit merge approval text in ops/UACEE-RESUME.md, Research RESEARCH-CHARTER.md and governance/QUALITY-GATES.md remains operative pending adoption and repository-specific alignment. DEFECT-001 prohibition on automatic merging from model output remains unchanged. No changes to PROGRESS-001, scientific foundation gate, CHRONOS v0.3, MVP scope, publication or release authority. Founder retains all RED decisions, final MVP acceptance, spending and revocation. Update project instructions and handover only through approved governance adoption; do not reinterpret existing instructions to activate this candidate.

## 10. Source and baseline
Read-only review of PR #13 v0.1 head 4921688899931d9ec33fef8d0a6b5f2c5d4b73d4: Core CI 45497773515 succeeded; not enforcement evidence. Both repositories reported protected=false, status checks off; full protection endpoint denied HTTP 403, rulesets endpoint HTTP 403 with plan restriction. No configuration changed. No subscription purchase or public visibility authorised. L2 activation blocked; L1.5 proposal remains inactive.
Core base 76ff9fa4f98bb7a12c1f4fa9d2dff04e68b484e3; Research main observed 9a4e10312088bc8a56b7f7374742ee0625df7a19. Core PR #12 and Research PR #5 now observed merged by vinnie-trader; PR #3 remains merged as previously observed. Human confirmation of these three merges not established in this session; no retrospective approval inferred. Earlier Core #11/Research #4 founder confirmations recorded in SCRUM-41. Reconcile before activation.
References: [PROGRESS-001](PROGRESS-RULE.md), [DEFECT-001](DEFECT-001.md), [constitution draft](CONSTITUTION-DRAFT.md), [security](../SECURITY.md), [charter](../docs/PROJECT-CHARTER.md), [RESEARCH-005](../research/RESEARCH-005-ORCHESTRATION-AUTONOMY.md), [handover](../ops/UACEE-RESUME.md), [MARATHON](https://uacee.atlassian.net/browse/SCRUM-40), [CED-001](https://uacee.atlassian.net/browse/SCRUM-41).

**Disposition: PROPOSED / INACTIVE. L1.5 not adopted; L2 blocked. No delegated merge authority, application implementation or background workflow activated.**
LTH — Loyalty · Truth · Honour
