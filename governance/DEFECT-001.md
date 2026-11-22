# DEFECT-001 — No Finding Left Behind

**Status:** Founder-approved engineering principle (22 November 2026).  
**Scope classification:** SUPPORTING under [PROGRESS-001](./PROGRESS-RULE.md).  
**Applies to:** Every potential issue detected or reported through UACEE, including engine faults, LLM findings, runtime failures, fixture defects and evaluation anomalies.

## Rule

Every potential issue must be acknowledged, traceable through investigation, and reach a documented disposition. No finding may silently disappear. Severity guides triage urgency and safeguards; it does not decide whether a finding deserves investigation. Correlated or repeated observations may be deduplicated while preserving references to each observation.

**Detection ≠ Cause ≠ Verification ≠ Disposition.**

## Required distinctions

1. **Detection source:** Which observer raised it? E.g., UACEE adapter, LLM output, automated CI, human operator.
2. **Suspected origin:** Which component may be responsible? E.g., UACEE, model, runtime, environment, fixture, or UNKNOWN. This is a *hypothesis*, not a verified diagnosis.
3. **Verification state:** REPORTED, INVESTIGATING, CONFIRMED, DISPROVED, or INCONCLUSIVE. Do not collapse DISPROVED into INCONCLUSIVE.
4. **Disposition:** Remediated and retested, disproved with evidence, explicitly risk-accepted by an authorised human, or open for further investigation. Every disposition retains evidence and ownership.

Use immutable observation/evidence references and preserve the history of attribution changes. A finding asserted by an LLM is a *claim to investigate*, not proof that the underlying code has a defect. Where credible potential harm is severe, apply proportionate containment or escalation before verification completes.

## Current practical application to SCRUM-13

- The reported 15-second REQUEST_UNAVAILABLE result is an adapter-reported issue; a timeout is plausible but not independently isolated from other fetch errors.
- The 64-token Qwen response had empty final content and `finish_reason=length` with 63 reasoning tokens; output-budget exhaustion is supported by direct local diagnostic evidence.
- Existing adapter code accepts nonempty content without inspecting `finish_reason`, a code-review concern requiring a regression test and correction.
- The operator-reported 256-token real inference returned `SMOKE_COMPLETED_NOT_EVALUATED`; this is not accuracy, readiness or FROM→TO replacement evidence.

## Scope guardrail

DEFECT-001 establishes an evidence and triage rule, **not** a mandate to build a full defect-management subsystem under SCRUM-13. Track present work in Jira, implementation in GitHub, and learning in the journal. A richer automated finding registry should be proposed only when the core benchmark/evaluation pipeline needs it and PROGRESS-001 allows it.

**Human authority:** Never automatically merge code, close findings, waive risk or declare GO from model output.
