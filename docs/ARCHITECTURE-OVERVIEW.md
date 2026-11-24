# UACEE — Master architecture overview
**CED-001 / SCRUM-41 | v0.1 | 24 November 2026 | Documentation candidate for committee review**

Mission: independently evaluate whether a TO model/runtime/hardware configuration can replace FROM for a defined workload. UACEE is the sole active product. MARATHON coordinates delivery; it is not runtime software. [PROGRESS-001](../governance/PROGRESS-RULE.md) remains authoritative; proposed dual-track refinement is not approved.

## Evidence and status legend
- **I — Implemented:** source exists at pinned Core main; recorded CI succeeded. Not production readiness.
- **A — Approved scope/documentation:** human-agreed direction or merged requirements, not implemented or acceptance-tested.
- **P — Proposed:** candidate design or outstanding capability, including consolidated CHRONOS v0.3.
- **D — Deferred/parked:** not authorised for immediate implementation. Where an existing requirement conflicts with proposed deferral, the existing requirement stands until separately amended.
Governance, implementation and scientific assurance are separate dimensions. A merged document may still have stale draft wording; a merged PR is not a scientific approval.

## Pinned baseline
| Source | Revision / evidence |
|---|---|
| Core main | [317ec5b04961df40bb7df716d56dfa291b59fb91](https://github.com/vinnie-trader/uacee-core/tree/317ec5b04961df40bb7df716d56dfa291b59fb91) |
| Core CI | [45277457814](https://github.com/vinnie-trader/uacee-core/actions/runs/45277457814), successful typecheck, unit tests, structural validation and blocked planning-profile assertion |
| Research main | [7ac69f405a1bf630c6a7ec9645f7d66b0298d6ce](https://github.com/vinnie-trader/uacee-research/tree/7ac69f405a1bf630c6a7ec9645f7d66b0298d6ce), governance and UX documentation only |
| CHRONOS draft | [PR #3](https://github.com/vinnie-trader/uacee-research/pull/3), open head 8e7f1f98060f30482fe6c3ced3d18e1c7e6939fe, v0.2 |
| Delivery | [MARATHON SCRUM-40](https://uacee.atlassian.net/browse/SCRUM-40), [CED-001 SCRUM-41](https://uacee.atlassian.net/browse/SCRUM-41), [CED-002 SCRUM-42](https://uacee.atlassian.net/browse/SCRUM-42) |

## Top-to-bottom logical responsibility map
```mermaid
flowchart TD
  H["Human committee: final accountable authority [A]"]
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
  H -. separate approval .-> ERP
  subgraph K["Core — independent evaluation boundary"]
    A["Profile schema and semantic preflight [I]"]
    B["LM Studio discovery and bounded inference [I]"]
    F["Exact-answer oracle, retrospective scoring, provenance [I]"]
    X["Independent package admission, paired runs, code benchmarks [P]"]
    Y["Statistical/risk comparison and advisory reporting [P]"]
    A -. operator-controlled workflow .-> B
    B --> F
    X --> Y
    F -. evidence building blocks .-> X
  end
  ERP --> X
  Y --> D["Human decision: separate from recommendation [A principle / P workflow]"]
  Y -. candidate feedback .-> C
  G -. applies across .-> R
  G -. applies across .-> K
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
  V --> S
  D --> S
  S --> R["READY / WARNING / BLOCKED; scoped preflight only"]
  O["Explicit operator authorisation + approved fixture"]
  O --> X["runExactFixture"]
  X --> B["smokeInference: bounded localhost POST"]
  B --> F["InferenceEvidence"]
  F --> Q["scoreExactFixture: deterministic exact-text oracle"]
  O --> Q
  Q --> E["EvaluationRecord: PASS / FAIL / INCONCLUSIVE"]
  E --> H["createProvenanceRecord / verifyProvenanceDigest"]
  E -. separate retrospective workflow .-> T["rescoreRecordedExactFixture"]
  H --> Z["Evidence envelope; replacementReady false"]
  T --> U["Separate retrospective judgments; replacementReady false"]
  R -. no automatic execution link .-> O
```
The diagram shows functional relationships, not a single orchestrated CLI. The actual code exposes separate validation, preflight, discovery and smoke CLI commands plus evaluation libraries. Retrospective scoring is a distinct operation on fixture/evidence; the arrow from EvaluationRecord represents the retained original judgement, not its sole API input. Fixture approval fields are declared, not authenticated. Digest checks are not signatures. Preflight READY is not replacement approval. See [component catalogue](COMPONENT-CATALOGUE.md).

## Delivery boundaries
| Milestone | Jira | State |
|---|---|---|
| Baseline maps and reconciliation | SCRUM-41 | Documentation candidate; reconciliation pending |
| MVP scope and architecture | SCRUM-42,14,22,36 | Pending committee decisions |
| Scientific foundation | SCRUM-22,23,24,37 | Outstanding |
| Paired evaluation | SCRUM-7,13 | Proposed next slice; no implementation approval |
| First critical research journey | SCRUM-24,26,37 | Outstanding |
| Visualisation | SCRUM-21,27,35 | Requirements merged; POC and browser acceptance outstanding |
| Integrated acceptance | SCRUM-43,7,8,35,36 | Outstanding |

Deferred/parked: universal research platform, RAG/GraphRAG, application generation; cloud provisioning and paid inference require separate approval. Neo4j deferral is a proposed revision to current requirements, not an approved waiver. No public release authorised.

## Assurance and maintenance
Evidence: operator reported 74/74 tests on the PR #10 branch; current main CI steps independently retrieved as successful, count not independently rerun. Operator-reported live Qwen smoke is not a paired or code-generation evaluation. No current local checkout or runtime attestation. Existing CI push filter omits src/evaluation/** (PR trigger still exists); report as gap, not fixed here. Handover and Jira status reconciliation remain pending. Preserve existing idea register IDs. Update map and catalogue on material component changes; review against actual pinned source, tests and Jira, and obtain separate merge approval. Mermaid rendered appearance and link navigation require committee/browser review; no new application tests or live inference performed by this documentation change.

LTH — Loyalty · Truth · Honour
