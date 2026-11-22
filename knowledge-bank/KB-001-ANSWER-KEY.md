# KB-001 — Facilitator Answer Key and Learning Notes

**Version:** 1.0  
**Corresponding learner questions:** [KB-001-FOUNDATIONS.md](./KB-001-FOUNDATIONS.md).

## Answers and explanations

| Question | Correct answer | Explanation | Supporting milestone |
|---|---|---|---|
| Q1 | **B** | SCRUM-9 checks a profile's JSON Schema structure. SCRUM-10 separately verifies required evidence and safety conditions before execution can be considered. Structural validity alone is insufficient. | SCRUM-9, SCRUM-10 |
| Q2 | **C** | The LM Studio discovery adapter performs a case-sensitive match against IDs returned by the local `/v1/models` API. This does not prove inference quality, revision, quantisation, hardware fit, or overall readiness. | SCRUM-12 |
| Q3 | **A** | A local HTTP mock server makes adapter success/error cases repeatable in CI without the test depending on one person's workstation. Real workstation verification is a separate evidence layer. | SCRUM-12 |
| Q4 | **C** | SCRUM-10 uses a **fail-closed** semantic preflight. Missing, failed or throwing mandatory adapters return BLOCKED; optional telemetry gaps can produce a WARNING, but the current policy does not mark such profiles execution-ready. | SCRUM-10 |

## Facilitator guidance

After scoring, ask the participant to explain one example in which an apparently valid profile remains **BLOCKED**. A strong answer might mention the placeholder TO model, no independently verified oracle, unconfirmed fixture rights or unavailable runtime adapter.

If Q1 is missed, revisit the difference between **data-shape validation** and **readiness verification**, then ask the learner to restate that distinction. This is a learning opportunity, not a failure label.

## First-session observation

During the first UACEE learning session (22 November 2026), the founding participant reported initially making a mistake on **Q1**, then understanding and correcting it. The participant reported completing the check; no independently verified numeric score was recorded. This observation motivates revisiting Q1 in a future session. Do not treat the observation as a performance assessment.

## Evidence and limitations

These questions reflect the UACEE implementation at creation and its documented limitations. Passing this quiz is not evidence that a real LLM is production-ready. Learner answers and personal results should not be stored in the repository without express permission.
