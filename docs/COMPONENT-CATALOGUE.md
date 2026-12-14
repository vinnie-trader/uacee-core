# UACEE Core — Component catalogue
**SCRUM-41 / CED-001; AS-001 | v0.3 local reconciliation | 25 November 2026 | Independent review pending**
Companion: [Master architecture overview](ARCHITECTURE-OVERVIEW.md). Historical source baseline: 317ec5b04961df40bb7df716d56dfa291b59fb91. AS-001 implementation baseline: `bcd1ccbf991da32d901139d39e9ae45186d8ec6e`, following CED-WO-001 `b90c922`. The 25 November 2026 AS-001 record covers local verification. Row 009 records later main CI. Independent committee acceptance remains pending. Status annotations are shorthand only. Implementation, governance and assurance are independent; the matrix below controls interpretation. IDs are documentation identifiers, not runtime identifiers.

## Independent status matrix
| Component IDs | Implementation | Governance | Assurance |
|---|---|---|---|
| 001–009 | Implemented at pinned source baseline | Existing merged code; acceptance scope varies by Jira item | Recorded CI; operator-reported live discovery/inference for 003–004 only |
| 010 | Not implemented | Existing UI requirement; deferred | No implementation evidence |
| 011 | Synthetic coordinator and CLI implemented locally; live orchestration outstanding | CED-WO-001 and AS-001 G1; G2/G3 pending | At the AS-001 checkpoint, 122 local tests and typecheck passed. Live execution and remote CI for that sprint head were unverified. |
| 012–015 | Not implemented | Proposed or outstanding scope; specific work orders and design approval required | No implementation evidence |
| MARATHON / human governance | Not a runtime component | Established coordination / human authority | Jira creation verified; not scientific assurance |
The table deliberately does not infer approval or eligibility from implementation, tests or a merged document.

## Implemented components
| ID / responsibility | Inputs → outputs / dependencies | Source and tests | Specification / work |
|---|---|---|---|
| CORE-COMP-001 Structural validation (I) | Unknown profile → ValidationResult; Ajv 2020 and formats, draft JSON schema; executionReady false | [profile-validator.ts](../src/validation/profile-validator.ts), [schema](../schemas/evaluation-profile-v1.schema.json), [tests](../tests/profile-validator.test.ts) | [Schema validator](SCHEMA-VALIDATOR.md), [profile draft](EVALUATION-PROFILE-v1-DRAFT.md), [SCRUM-9](https://uacee.atlassian.net/browse/SCRUM-9), PR #1 |
| CORE-COMP-002 Semantic preflight (I) | Profile + optional probes → status, findings, verified checks, executionReady scoped to preflight; depends on 001 | [semantic-preflight.ts](../src/validation/semantic-preflight.ts), [tests](../tests/semantic-preflight.test.ts) | [Semantic preflight](SEMANTIC-PREFLIGHT.md), [SCRUM-10](https://uacee.atlassian.net/browse/SCRUM-10), PR #2 |
| CORE-COMP-003 Runtime discovery (I) | Local LM Studio configuration → model/runtime probe results for 002; read-only loopback HTTP | [lmstudio-discovery.ts](../src/adapters/lmstudio-discovery.ts), [unit](../tests/lmstudio-discovery.test.ts), [integration](../tests/lmstudio-preflight-integration.test.ts) | [Discovery](LMSTUDIO-DISCOVERY.md), [SCRUM-12](https://uacee.atlassian.net/browse/SCRUM-12), PR #3 |
| CORE-COMP-004 Bounded inference (I) | Explicit model ID, prompt and limits → InferenceEvidence including completion/error, latency and optional token usage; loopback POST, no tools | [lmstudio-smoke.ts](../src/adapters/lmstudio-smoke.ts), [tests](../tests/lmstudio-smoke.test.ts) | [Controlled inference](CONTROLLED-INFERENCE.md), [SCRUM-13](https://uacee.atlassian.net/browse/SCRUM-13), PR #5 |
| CORE-COMP-005 CLI entry points (I) | Operator arguments → separate validation/preflight/discovery/smoke results; fixed synthetic demo → paired evidence | [validate](../src/cli/validate-profile.ts), [preflight](../src/cli/preflight-profile.ts), [discovery](../src/cli/discover-lmstudio.ts), [smoke](../src/cli/smoke-lmstudio.ts), [synthetic demo](../src/cli/demo-synthetic-pair.ts), [CLI tests](../tests/synthetic-pair-cli.test.ts), [scripts](../package.json) | [Paired evaluation](PAIRED-EVALUATION.md), SCRUM-9/10/12/13/7, AS-001 |
| CORE-COMP-006 Independent exact evaluator (I) | ExactFixture with declared oracle + InferenceEvidence → EvaluationRecord; runExactFixture optionally calls 004 with explicit authorisation | [exact-evaluator.ts](../src/evaluation/exact-evaluator.ts), [tests](../tests/exact-evaluator.test.ts) | [Independent exact evaluation](INDEPENDENT-EXACT-EVALUATION.md), [SCRUM-7](https://uacee.atlassian.net/browse/SCRUM-7), PR #8 |
| CORE-COMP-007 Retrospective scoring (I) | Fixture, recorded inference and versioned policy selection → original strict assessment plus separate judgments; depends on 006 | [scoring-policies.ts](../src/evaluation/scoring-policies.ts), [tests](../tests/scoring-policies.test.ts) | [Scoring policies](SCORING-POLICIES.md), SCRUM-7, PR #9 |
| CORE-COMP-008 Evidence provenance (I) | EvaluationRecord + caller-declared origin, role, time, commit and runtime → deterministic envelope or rejection; digest verification; depends on 006 | [evidence-provenance.ts](../src/evaluation/evidence-provenance.ts), [tests](../tests/evidence-provenance.test.ts) | [Evidence provenance](EVIDENCE-PROVENANCE.md), SCRUM-7, PR #10 |
| CORE-COMP-009 Automated assurance (I) | Pinned source and dependencies → typecheck, unit tests and planning-profile assertions; GitHub Actions | [workflow](../.github/workflows/profile-validation.yml), [tests](../tests), [CI run](https://github.com/vinnie-trader/uacee-core/actions/runs/45277457814) | SCRUM-9/10/12/13/7; see row 009 below for committed push filters and main CI evidence |

## Component limitations and evidence
| ID | Limitation / observed evidence |
|---|---|
| 001 | Shape validation does not establish readiness, oracle independence or runtime suitability. |
| 002 | Semantic checks only verify supplied probes; missing required evidence blocks; READY is not replacement suitability. |
| 003 | Operator-reported Qwen discovery, not hardware/revision attestation. Mock-server tests are not live discovery evidence. |
| 004 | Operator-reported bounded live response on 22 November; no fresh local run; a completion is not correctness. |
| 005 | Separate commands; synthetic paired CLI only. No automated live paired CLI. |
| 006 | Exact text only; approval fields are not authenticated. PASS/FAIL/INCONCLUSIVE per fixture, replacementReady false. No untrusted generated-code execution. |
| 007 | strict-exact-v1, trim-boundary-whitespace-v1 and unsigned-integer-v1; do not change original judgement, do not retrospectively alter acceptance rules. |
| 008 | SHA-256 detects changes relative to digest; not authentication, execution attestation, persistent registry or paired-run proof. Role/origin are declarations. |
| 009 | AS-001 recorded 122/122 local tests and a passing typecheck. The [12 December main job at `1003e78`](https://github.com/vinnie-trader/uacee-core/actions/runs/49021441937/job/150783780849) passed 190/190 offline unit tests, typecheck, planning-profile validation and the expected `BLOCKED` preflight on Node 22.23.5 and npm 10.9.9. The [committed push filters](https://github.com/vinnie-trader/uacee-core/blob/1003e7840f507914e8cde8c38c04b7ab23a8f36f/.github/workflows/profile-validation.yml#L3-L18) include `src/evaluation/**` and `src/adapters/**`. Pull requests have no path filter. A push confined to either directory remains unverified as an independent trigger. |

## Proposed / outstanding responsibilities
| ID | Function | Input → output / dependency | Status / Jira / evidence required |
|---|---|---|---|
| CORE-COMP-010 Configuration UI | Human selects FROM/TO and workload | profile → validated config via 001–003 | P, SCRUM-11 currently deferred; accessible UI tests |
| CORE-COMP-011 Paired orchestration | Pure synthetic sequential coordinator implemented; live execution outstanding | pinned synthetic request/plan + scripts → separate scored/provenance records and readback; no call to 004 | [Coordinator](../src/evaluation/paired-evaluator.ts), [tests](../tests/paired-evaluator.test.ts), [CLI](../src/cli/demo-synthetic-pair.ts), [assurance](AS-001-ASSURANCE.md); G2 pending, actual runs require separate scope |
| CORE-COMP-012 Independent code oracle | Safely execute and assess generated code | approved code fixture + isolated output → independently verified results | P, SCRUM-7; validated sandbox and oracle, security/failure tests |
| CORE-COMP-013 ERP admission | Validate approved declarative research evaluation package independently | pinned package/authority/revocation/rules → admission or explicit block | P, SCRUM-7/22/36; authenticated approval and compatibility tests |
| CORE-COMP-014 Comparative assessment/reporting | Workload-specific statistical and risk comparison | paired evidence + predefined criteria → advisory recommendation | P, SCRUM-8; uncertainty, noncompensatory gates, insufficient evidence path |
| CORE-COMP-015 Evidence preservation | Authenticity, durable evidence and recovery | records/manifests/authority → verified preservation and restore | P, SCRUM-7/35; independently tested trust and recovery, no claim from digest alone |

Components 012–015 have no implementation here. Component 011 implements only the synthetic slice described above. The eventual advisory taxonomy remains a separate SCRUM-42 decision; no synthetic output is a GO/NO-GO recommendation. Committee release decisions remain separate.

## CED-F001/F002 — Formal evaluation admission versus existing APIs
A candidate ERP must pass scoped, authenticated human approval bound to exact content before it becomes an approved immutable ERP. Core independently verifies integrity, authority, current eligibility/revocation, approved workload, oracle and applicable mandatory policy; failure or unknown required evidence blocks admission. Passing admission is not run authority: a separately authorised RWO and pinned ECM are required. Candidate experimental runs are separately scoped, never formal release evidence by default. Existing validateProfile/preflightProfile APIs and separately invoked discovery/smoke commands do not implement this admission workflow. scoreExactFixture takes fixture and inference evidence; rescoreRecordedExactFixture takes the fixture, recorded inference and policy choices, not simply an EvaluationRecord. Provenance wrapping additionally requires declared metadata. No automatic invocation is implied.

## Cross-cutting controls and dependencies
- Human authority, PROGRESS-001, DEFECT-001 and learning-first workflow: [governance](../governance), [handover](../ops/UACEE-RESUME.md), [knowledge bank](../knowledge-bank). AEGIS consolidated specification pending; applicable safeguards cover all responsibilities, not only approval: input/oracle validation, admission, execution, evidence preservation, reporting and release. Mandatory failures block progression; human approval cannot waive them.
- Research Lab interfaces are proposed; Core has no live CHRONOS dependency. METRON and MNEMOSYNE are proposed logical responsibilities, not deployed services.
- MARATHON: [SCRUM-40](https://uacee.atlassian.net/browse/SCRUM-40); maps maintained under [SCRUM-41](https://uacee.atlassian.net/browse/SCRUM-41). No new implementation or merge permission.
- D: RAG, GraphRAG, universal platform and app generation remain parked. Preserve existing [idea register](../research/IDEA-REGISTER.md) identifiers.

## Documentation review provenance
Historical record: Core PR11 merged at 6a38d564cf56f81c9da55f6f94620df37102515a, founder confirmed; Research PR4 likewise. Research PR3 human confirmation was pending at that authoring checkpoint; see CED-001 reconciliation for subsequent records. No consolidated v0.3 approval inferred. CED-F001–008 review record: SCRUM-41. AS-001 recorded the two push-path corrections locally at that checkpoint. Row 009 records their subsequent verification in the committed workflow.

## Maintenance checklist
For each material component change record actual source and test references, Jira acceptance criteria, pinned commit/run evidence, functional dependencies, status, limitations and outstanding independent review. Update both maps and catalogue; distinguish actual inference from synthetic tests. Link PR for human review when separately authorised; never merge without explicit approval. AS-001 test evidence is linked above; no model execution occurred.

LTH — Loyalty · Truth · Honour
