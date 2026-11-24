# UACEE Core — Component catalogue
**SCRUM-41 / CED-001 | v0.2 | 24 November 2026 | Proposed documentation**
Companion: [Master architecture overview](ARCHITECTURE-OVERVIEW.md). Source baseline: 317ec5b04961df40bb7df716d56dfa291b59fb91. Status annotations are shorthand only. Implementation, governance and assurance are independent; the explicit matrix below controls interpretation. IDs below are proposed documentation identifiers, not runtime identifiers.

## Independent status matrix
| Component IDs | Implementation | Governance | Assurance |
|---|---|---|---|
| 001–009 | Implemented at pinned source baseline | Existing merged code; acceptance scope varies by Jira item | Recorded CI; operator-reported live discovery/inference for 003–004 only |
| 010 | Not implemented | Existing UI requirement; deferred | No implementation evidence |
| 011–015 | Not implemented | Proposed or outstanding scope; specific work orders and design approval required | No implementation evidence |
| MARATHON / human governance | Not a runtime component | Established coordination / human authority | Jira creation verified; not scientific assurance |
The table deliberately does not infer approval or eligibility from implementation, tests or a merged document.

## Implemented components
| ID / responsibility | Inputs → outputs / dependencies | Source and tests | Specification / work |
|---|---|---|---|
| CORE-COMP-001 Structural validation (I) | Unknown profile → ValidationResult; Ajv 2020 and formats, draft JSON schema; executionReady false | [profile-validator.ts](../src/validation/profile-validator.ts), [schema](../schemas/evaluation-profile-v1.schema.json), [tests](../tests/profile-validator.test.ts) | [Schema validator](SCHEMA-VALIDATOR.md), [profile draft](EVALUATION-PROFILE-v1-DRAFT.md), [SCRUM-9](https://uacee.atlassian.net/browse/SCRUM-9), PR #1 |
| CORE-COMP-002 Semantic preflight (I) | Profile + optional probes → status, findings, verified checks, executionReady scoped to preflight; depends on 001 | [semantic-preflight.ts](../src/validation/semantic-preflight.ts), [tests](../tests/semantic-preflight.test.ts) | [Semantic preflight](SEMANTIC-PREFLIGHT.md), [SCRUM-10](https://uacee.atlassian.net/browse/SCRUM-10), PR #2 |
| CORE-COMP-003 Runtime discovery (I) | Local LM Studio configuration → model/runtime probe results for 002; read-only loopback HTTP | [lmstudio-discovery.ts](../src/adapters/lmstudio-discovery.ts), [unit](../tests/lmstudio-discovery.test.ts), [integration](../tests/lmstudio-preflight-integration.test.ts) | [Discovery](LMSTUDIO-DISCOVERY.md), [SCRUM-12](https://uacee.atlassian.net/browse/SCRUM-12), PR #3 |
| CORE-COMP-004 Bounded inference (I) | Explicit model ID, prompt and limits → InferenceEvidence including completion/error, latency and optional token usage; loopback POST, no tools | [lmstudio-smoke.ts](../src/adapters/lmstudio-smoke.ts), [tests](../tests/lmstudio-smoke.test.ts) | [Controlled inference](CONTROLLED-INFERENCE.md), [SCRUM-13](https://uacee.atlassian.net/browse/SCRUM-13), PR #5 |
| CORE-COMP-005 CLI entry points (I) | Operator arguments → validation/preflight/discovery/smoke results; delegates to 001–004 | [validate](../src/cli/validate-profile.ts), [preflight](../src/cli/preflight-profile.ts), [discovery](../src/cli/discover-lmstudio.ts), [smoke](../src/cli/smoke-lmstudio.ts), [scripts](../package.json); library tests and CI planning-profile assertions; no separately identified CLI test suite | [README](../README.md), SCRUM-9/10/12/13 |
| CORE-COMP-006 Independent exact evaluator (I) | ExactFixture with declared oracle + InferenceEvidence → EvaluationRecord; runExactFixture optionally calls 004 with explicit authorisation | [exact-evaluator.ts](../src/evaluation/exact-evaluator.ts), [tests](../tests/exact-evaluator.test.ts) | [Independent exact evaluation](INDEPENDENT-EXACT-EVALUATION.md), [SCRUM-7](https://uacee.atlassian.net/browse/SCRUM-7), PR #8 |
| CORE-COMP-007 Retrospective scoring (I) | Fixture, recorded inference and versioned policy selection → original strict assessment plus separate judgments; depends on 006 | [scoring-policies.ts](../src/evaluation/scoring-policies.ts), [tests](../tests/scoring-policies.test.ts) | [Scoring policies](SCORING-POLICIES.md), SCRUM-7, PR #9 |
| CORE-COMP-008 Evidence provenance (I) | EvaluationRecord + caller-declared origin, role, time, commit and runtime → deterministic envelope or rejection; digest verification; depends on 006 | [evidence-provenance.ts](../src/evaluation/evidence-provenance.ts), [tests](../tests/evidence-provenance.test.ts) | [Evidence provenance](EVIDENCE-PROVENANCE.md), SCRUM-7, PR #10 |
| CORE-COMP-009 Automated assurance (I) | Pinned source and dependencies → typecheck, unit tests and planning-profile assertions; GitHub Actions | [workflow](../.github/workflows/profile-validation.yml), [tests](../tests), [CI run](https://github.com/vinnie-trader/uacee-core/actions/runs/45277457814) | SCRUM-9/10/12/13/7; CI push-path coverage gap below |

## Component limitations and evidence
| ID | Limitation / observed evidence |
|---|---|
| 001 | Shape validation does not establish readiness, oracle independence or runtime suitability. |
| 002 | Semantic checks only verify supplied probes; missing required evidence blocks; READY is not replacement suitability. |
| 003 | Operator-reported Qwen discovery, not hardware/revision attestation. Mock-server tests are not live discovery evidence. |
| 004 | Operator-reported bounded live response on 22 November; no fresh local run; a completion is not correctness. |
| 005 | Separate commands; no automated end-to-end paired CLI. |
| 006 | Exact text only; approval fields are not authenticated. PASS/FAIL/INCONCLUSIVE per fixture, replacementReady false. No untrusted generated-code execution. |
| 007 | strict-exact-v1, trim-boundary-whitespace-v1 and unsigned-integer-v1; do not change original judgement, do not retrospectively alter acceptance rules. |
| 008 | SHA-256 detects changes relative to digest; not authentication, execution attestation, persistent registry or paired-run proof. Role/origin are declarations. |
| 009 | Successful CI at exact baseline; 74/74 local tests reported on PR #10 branch, not rerun. Push paths omit src/evaluation/** and src/adapters/**; pull_request remains unfiltered. No CI configuration changed. |

## Proposed / outstanding responsibilities
| ID | Function | Input → output / dependency | Status / Jira / evidence required |
|---|---|---|---|
| CORE-COMP-010 Configuration UI | Human selects FROM/TO and workload | profile → validated config via 001–003 | P, SCRUM-11 currently deferred; accessible UI tests |
| CORE-COMP-011 Paired orchestration | Controlled sequential comparison | two configs + same approved fixture/oracle → separate records via 004/006/008 | P, SCRUM-7, proposed CED-WO-001; synthetic tests then separately authorised actual runs |
| CORE-COMP-012 Independent code oracle | Safely execute and assess generated code | approved code fixture + isolated output → independently verified results | P, SCRUM-7; validated sandbox and oracle, security/failure tests |
| CORE-COMP-013 ERP admission | Validate approved declarative research evaluation package independently | pinned package/authority/revocation/rules → admission or explicit block | P, SCRUM-7/22/36; authenticated approval and compatibility tests |
| CORE-COMP-014 Comparative assessment/reporting | Workload-specific statistical and risk comparison | paired evidence + predefined criteria → advisory recommendation | P, SCRUM-8; uncertainty, noncompensatory gates, insufficient evidence path |
| CORE-COMP-015 Evidence preservation | Authenticity, durable evidence and recovery | records/manifests/authority → verified preservation and restore | P, SCRUM-7/35; independently tested trust and recovery, no claim from digest alone |

No proposed component has an implemented source/test path yet. Do not invent one. UACEE's existing handover permits eventual CONDITIONAL GO; consolidated v0.3 proposes a narrower advisory taxonomy. Resolve during SCRUM-42, not in this catalogue. Committee release decisions remain separate.

## CED-F001/F002 — Formal evaluation admission versus existing APIs
A candidate ERP must pass scoped, authenticated human approval bound to exact content before it becomes an approved immutable ERP. Core independently verifies integrity, authority, current eligibility/revocation, approved workload, oracle and applicable mandatory policy; failure or unknown required evidence blocks admission. Passing admission is not run authority: a separately authorised RWO and pinned ECM are required. Candidate experimental runs are separately scoped, never formal release evidence by default. Existing validateProfile/preflightProfile APIs and separately invoked discovery/smoke commands do not implement this admission workflow. scoreExactFixture takes fixture and inference evidence; rescoreRecordedExactFixture takes the fixture, recorded inference and policy choices, not simply an EvaluationRecord. Provenance wrapping additionally requires declared metadata. No automatic invocation is implied.

## Cross-cutting controls and dependencies
- Human authority, PROGRESS-001, DEFECT-001 and learning-first workflow: [governance](../governance), [handover](../ops/UACEE-RESUME.md), [knowledge bank](../knowledge-bank). AEGIS consolidated specification pending; applicable safeguards cover all responsibilities, not only approval: input/oracle validation, admission, execution, evidence preservation, reporting and release. Mandatory failures block progression; human approval cannot waive them.
- Research Lab interfaces are proposed; Core has no live CHRONOS dependency. METRON and MNEMOSYNE are proposed logical responsibilities, not deployed services.
- MARATHON: [SCRUM-40](https://uacee.atlassian.net/browse/SCRUM-40); maps maintained under [SCRUM-41](https://uacee.atlassian.net/browse/SCRUM-41). No new implementation or merge permission.
- D: RAG, GraphRAG, universal platform and app generation remain parked. Preserve existing [idea register](../research/IDEA-REGISTER.md) identifiers.

## Documentation review provenance
Core PR #11 merged at 6a38d564cf56f81c9da55f6f94620df37102515a, founder confirmed. Research PR #4 likewise confirmed. Research PR #3 subsequently observed merged at ff77c1058ec2a311ed08b15008be0cf2a0d2ad9a with unchanged head; human confirmation pending at authoring. No consolidated v0.3 approval inferred. CED-F001–008 review record: SCRUM-41. Existing CI push-path omissions remain open; no CI edits.

## Maintenance checklist
For each material component change record actual source and test references, Jira acceptance criteria, pinned commit/run evidence, functional dependencies, status, limitations and outstanding independent review. Update both maps and catalogue; distinguish actual inference from synthetic tests. Link PR for human review; never merge without explicit approval. No new test or runtime execution was performed to create this document.

LTH — Loyalty · Truth · Honour
