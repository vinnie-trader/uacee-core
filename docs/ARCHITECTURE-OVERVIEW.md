# UACEE — Master architecture overview
**CED-001 / SCRUM-41; AS-001 | v0.3 local reconciliation | 25 November 2026 | Independent review pending**

Mission: independently evaluate whether a TO model/runtime/hardware configuration can replace FROM for a defined workload. UACEE is the sole active product. MARATHON coordinates delivery; it is not runtime software. [PROGRESS-001](../governance/PROGRESS-RULE.md) remains authoritative. CED-002 approved bounded synthetic progress; AS-001 G1 authorises the present synthetic delivery slice, not scientific or integrated acceptance.

AS-001 local implementation: `bcd1ccbf991da32d901139d39e9ae45186d8ec6e`, based on CED-WO-001 `b90c92230f9394b73fb6f192a7c98fe89839a74e`. Fresh Phase A fetch found remote main `82cc8c9417270d38ff23a1b850528ac3f60d0f44` and no open Core PRs. At the 25 November 2026 AS-001 checkpoint, no sprint changes had been pushed. Local implementation status below supersedes historical snapshot statements; historical remote CI is not evidence for the local implementation. [Sprint report](AS-001-DELIVERY.md), [traceability](AS-001-ASSURANCE.md).

## Evidence and status legend (independent dimensions)
For each responsibility, distinguish implementation (implemented / not implemented / not applicable), governance (agreed direction / merged documentation / proposed / deferred / unresolved) and assurance (recorded CI / operator reported / not verified). A and P annotations below describe governance or future scope, not software state. No merged document alone confers scientific acceptance.
- **I — Implemented:** source exists at the indicated baseline; distinguish historical main/CI from current local tests. Not production readiness.
- **A — Approved scope/documentation:** human-agreed direction or merged requirements, not implemented or acceptance-tested.
- **P — Proposed:** candidate design or outstanding capability, including consolidated CHRONOS v0.3.
- **D — Deferred/parked:** not authorised for immediate implementation. Where an existing requirement conflicts with proposed deferral, the existing requirement stands until separately amended.
Governance, implementation and scientific assurance are separate dimensions. A merged document may still have stale draft wording; a merged PR is not a scientific approval.

## Pinned baseline
| Source | Revision / evidence |
|---|---|
| Core main | [317ec5b04961df40bb7df716d56dfa291b59fb91](https://github.com/vinnie-trader/uacee-core/tree/317ec5b04961df40bb7df716d56dfa291b59fb91) |
| Core CI | [45277457814](https://github.com/vinnie-trader/uacee-core/actions/runs/45277457814), successful typecheck, unit tests, structural validation and blocked planning-profile assertion |
| Research historical baseline | [7ac69f405a1bf630c6a7ec9645f7d66b0298d6ce](https://github.com/vinnie-trader/uacee-research/tree/7ac69f405a1bf630c6a7ec9645f7d66b0298d6ce), governance and UX documentation only |
| CHRONOS draft | [PR #3](https://github.com/vinnie-trader/uacee-research/pull/3), merged at ff77c1058ec2a311ed08b15008be0cf2a0d2ad9a, unchanged head 8e7f1f98060f30482fe6c3ced3d18e1c7e6939fe, v0.2; merge authority reconciliation pending; v0.3 not approved |
| Delivery | [MARATHON SCRUM-40](https://uacee.atlassian.net/browse/SCRUM-40), [CED-001 SCRUM-41](https://uacee.atlassian.net/browse/SCRUM-41), [CED-002 SCRUM-42](https://uacee.atlassian.net/browse/SCRUM-42) |

## Top-to-bottom logical responsibility map
```mermaid
flowchart TD
  H["Committee review; human final accountable authority [A]"]
  G["AEGIS: mandatory safeguards [A principles / P consolidated controls]"]
  M["MARATHON: Jira delivery coordination [A]"]
  H --> G
  H --> M
  subgraph R["Research Lab — supporting UACEE"]
    E["EPISTEME: ingestion and candidate extraction [P]"]
    C["CHRONOS: JSON/Git knowledge, provenance, snapshots [P]"]
    U["URO / CRR / RRR: ontology, canonical representation, rules [P]"]
    S["SYNCHRONOS: consistency and reconciliation [P]"]
    O["MORPHOS: schema evolution [P]"]
    N["NEXUS: change and impact [P]"]
    T["THANOS: six-pillar visual intelligence [A requirements / P software]"]
    E --> C
    U --- C
    S --- C
    O --- C
    N --- C
    C --> T
  end
  H -. scoped review .-> C
  C --> ERP["Candidate evaluation release package [P]"]
  ERP --> AP{"Scoped human approval and exact digest verified? [P]"}
  H -. accountable authorisation .-> AP
  AP -->|Yes| AE["Approved immutable ERP [P]"]
  AP -->|No or unknown| HOLD["Blocked / review required [P]"]
  subgraph K["Core — independent evaluation boundary"]
    A["Profile schema and semantic preflight [I]"]
    B["LM Studio discovery and bounded inference [I]"]
    F["Exact-answer oracle, retrospective scoring, provenance [I]"]
    AD{"Independent Core admission: integrity, authority, oracle, eligibility? [P]"}
    X["Separately authorised execution: pinned ECM, live paired runs, code benchmarks [P]"]
    Y["Statistical/risk comparison and advisory reporting [P]"]
    A -. operator-controlled workflow .-> B
    B --> F
    X --> Y
    F -. evidence building blocks .-> X
  end
  AE --> AD
  AD -->|Pass; separate run authority| X
  AD -->|Fail or unknown| HOLD
  Y --> D["Human decision: separate from recommendation [A principle / P workflow]"]
  Y -. candidate feedback .-> C
  G -. governs every Research responsibility .-> R
  G -. governs admission, execution and reporting .-> K
  G -. mandatory gate .-> AP
  G -. mandatory gate .-> AD
  M -. coordinates .-> R
  M -. coordinates .-> K
  Z["METRON: measurement / MNEMOSYNE: recovery [P]"]
  Z -. cross-cutting .-> R
  Z -. cross-cutting .-> K
```

This is a conceptual responsibility/dependency map, not a running pipeline. Core already operates without the Lab. The proposed formal ERP admission boundary must not be confused with the existing draft profile validator. THANOS is a read/inspection interface, not an approval authority or mandatory transit point for Core. No automatic feedback promotion, no silent provider switch. AEGIS controls are non-compensatory; approval cannot override mandatory failures. The consolidated control catalogue and v0.3 remain pending. JSON-first is proposed as a bounded implementation strategy; current SCRUM-22 still calls for real Neo4j POC. Do not silently waive it.

## Current Core functional map
```mermaid
flowchart TD
  P["Operator-supplied evaluation profile"]
  V["validateProfile: Ajv structural checks"]
  S["preflightProfile: semantic checks"]
  D["createLmStudioDiscoveryProbes: model/runtime checks"]
  P --> V
  P --> S
  V -. structural validation invoked by preflight .-> S
  D --> S
  S --> R["READY / WARNING / BLOCKED; scoped preflight only"]
  O["Explicit operator authorisation + approved fixture"]
  O --> X["runExactFixture"]
  X --> B["smokeInference: bounded localhost POST"]
  B --> F["InferenceEvidence"]
  F --> Q["scoreExactFixture: deterministic exact-text oracle"]
  O --> Q
  O -. fixture input .-> T
  F -. recorded inference input .-> T
  Q --> E["EvaluationRecord: PASS / FAIL / INCONCLUSIVE"]
  SYN["Fixed scripted inputs + synthetic plan [I local]"] --> PAIR["runSyntheticPair: pure sequential FROM/TO [I local]"]
  DEMO["Synthetic CLI: seven fixed scenarios [I local]"] --> PAIR
  PAIR --> SE["SYNTHETIC_TEST evidence + pinned readback; replacementReady false"]
  E --> H["createProvenanceRecord / verifyProvenanceDigest"]
  E -. retained original judgement; not sole input .-> T["rescoreRecordedExactFixture"]
  H --> Z["Evidence envelope; replacementReady false"]
  T --> U["Separate retrospective judgments; replacementReady false"]
  META["Separate operator workflows; no automatic preflight-to-run transition"]
  META -. explanatory only .-> R
  META -. explanatory only .-> O
```
The diagram shows functional relationships, not a single live pipeline. The actual code exposes separate validation, preflight, discovery and smoke CLI commands plus evaluation libraries. AS-001 adds a synthetic-only CLI using the pure paired coordinator and existing scorer/provenance functions, with no preflight-to-live transition. Retrospective scoring is a distinct operation on fixture/evidence; the arrow from EvaluationRecord represents the retained original judgement, not its sole API input. Fixture approval fields are declared, not authenticated. Digest checks are not signatures. Preflight READY is not replacement approval. See [component catalogue](COMPONENT-CATALOGUE.md).

## Delivery boundaries
| Milestone | Jira | State |
|---|---|---|
| Baseline maps and reconciliation | SCRUM-41 | Documentation candidate; reconciliation pending |
| MVP scope and architecture | SCRUM-42,14,22,36 | Pending committee decisions |
| Scientific foundation | SCRUM-22,23,24,37 | Outstanding |
| Paired evaluation | SCRUM-7,13 | Synthetic coordinator and CLI implemented locally under CED-WO-001 / AS-001 G1; G2 pending; live paired execution outstanding |
| First critical research journey | SCRUM-24,26,37 | Outstanding |
| Visualisation | SCRUM-21,27,35 | Requirements merged; POC and browser acceptance outstanding |
| Integrated acceptance | SCRUM-43,7,8,35,36 | Outstanding |

Deferred/parked: universal research platform, RAG/GraphRAG, application generation; cloud provisioning and paid inference require separate approval. Neo4j deferral is a proposed revision to current requirements, not an approved waiver. No public release authorised.

## Current documentation baseline and controls
Refinement bases: Core main [6a38d56](https://github.com/vinnie-trader/uacee-core/tree/6a38d564cf56f81c9da55f6f94620df37102515a), Research main [ff77c10](https://github.com/vinnie-trader/uacee-research/tree/ff77c1058ec2a311ed08b15008be0cf2a0d2ad9a). Core PR #11 and Research PR #4 merges personally confirmed by founder; Research PR #3 merge independently observed, human confirmation pending. No source implementation inferred. AEGIS applies to ingestion, interpretation, promotion, reconciliation, migration, provider selection, package approval, independent admission, execution, reporting, preservation and release; mandatory applicable failures block progression. AI review is advisory, not independent human QA. Candidate experiments require their own scoped RWO and do not constitute formal replacement assessment. See Research component map for R1–R12 traceability (separate documentation PR).

## Assurance and maintenance
Historical evidence: operator reported 74/74 tests on PR10; historical main CI was retrieved as successful. AS-001 freshly verified the local baseline at 110/110 and the extended suite at 122/122, with typecheck passing on Node 24.21.0. [Evidence](evidence/AS-001/verification.json) distinguishes source commits and environment restrictions. Operator-reported live Qwen smoke/scoring is not paired or code-generation evidence; no live inference was performed in AS-001. At that checkpoint, Node 22 execution and remote CI for the sprint head were unverified.

On 12 December 2026, the [post-merge main job](https://github.com/vinnie-trader/uacee-core/actions/runs/49021441937/job/150783780849) checked out `1003e7840f507914e8cde8c38c04b7ab23a8f36f`, verified Node 22.23.5 and npm 10.9.9, passed typecheck and all 190 offline unit tests with zero failures or skips, validated the planning profile, and confirmed its semantic preflight returned `BLOCKED`. The [SCRUM-6 receipt](https://uacee.atlassian.net/browse/SCRUM-6?focusedCommentId=11040) records the browser evidence separately. The [committed workflow](https://github.com/vinnie-trader/uacee-core/blob/1003e7840f507914e8cde8c38c04b7ab23a8f36f/.github/workflows/profile-validation.yml#L3-L18) includes `src/evaluation/**` and `src/adapters/**` in its push filters and has no path filter on pull requests. A push confined to either directory has yet to be independently verified as a trigger. [F007](https://uacee.atlassian.net/browse/SCRUM-41?focusedCommentId=10243) remains open for signed-in desktop diagram legibility. [CED-001 committee acceptance](https://uacee.atlassian.net/browse/SCRUM-41?focusedCommentId=10032) remains pending. Preserve idea IDs, scientific gates and separate merge approval.

LTH — Loyalty · Truth · Honour
