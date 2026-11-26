# AS-001-R01 — User authority and reviewer instructions

Audit copies of user instructions in the present conversation. These preserve the instructions; they do not authenticate a grant independently or close G2/G3. Original AC1–AC7 and the available original G1/mandate excerpts are in [recovered original records](AS-001-ORIGINAL-RECORDS.md).

## AS-001-IA-002 — Reviewer Independence Precondition (verbatim user instruction)

Before undertaking assurance, establish whether this is a fresh conversation with no participation in the design or implementation of AS-001.

If you participated in its implementation, stop and report that reviewer independence is not established.

You are appointed as a separately assigned assurance agent.

Review the exact delivery commit:

aeafff0f1c182031d67af48e6c4023fec4427878

Do not inherit the original implementation agent's conclusions as established facts.

Execute the previously defined AS-001 independent assurance mandate.

Pay particular attention to:

- AC1–AC7 acceptance criteria.
- Preservation of the original 110 baseline tests.
- Independent reproduction of all seven synthetic scenarios.
- Evidence digest and tamper verification.
- Network instrumentation boundaries.
- Unauthenticated wrapper metadata and commit declarations.
- Node 22 and clean-install verification limitations.
- Historical verdict and governance preservation.
Identify additional defects through your own review.

Record your model, reasoning effort, session separation and verification environment where reliably available.

Do not modify, commit, push, merge or deploy anything.

G2 and G3 remain under explicit human authority.

Stop upon delivery of the independent assurance report.

## UACEE — AS-001-R01 Remediation Work Order (verbatim user instruction)

### Decision
G2 acceptance remains withheld following separately assigned assurance AS-001-IA-002.

G3 merge authorisation remains unapproved.

### Confirmed defect
AS001-IA002-F01 — Unknown-field validation bypass.

Proposed severity: Medium.

Disposition: Acceptance-blocking.

The field validator incorrectly uses truthiness to determine whether an unknown property was found. An empty property name escapes rejection and can also mask subsequent unknown properties.

Independent assurance reproduced the defect across admission, role consumption and evidence readback boundaries.

### Authorised remediation

1. Independently reproduce AS001-IA002-F01 against delivery commit aeafff0f1c182031d67af48e6c4023fec4427878.
2. Establish the root cause and inspect equivalent validation logic for the same defect pattern.
3. Implement a narrowly scoped correction.
4. Add meaningful regression tests covering:

- Empty unknown property names.
- Empty properties followed by other unknown properties.
- Request and plan admission.
- Role configuration and scripted evidence.
- Output evidence checksum verification.
- Pinned semantic readback.
- Preservation of valid input behaviour.
5. Verify that all 122 existing tests and their acceptance expectations remain preserved.
6. Execute the complete regression suite and typecheck.
7. Reproduce all seven synthetic scenarios and regenerate affected evidence where required, preserving historical evidence and commit lineage.
8. Update the defect catalogue, assurance traceability and delivery handover.
9. Preserve the original approved AC1–AC7, G1 authorisation, additional assurance conditions and independent assurance mandate in accessible version-controlled records.
10. Produce a self-contained remediation report for a separate assurance agent.

### Governance restrictions

- No live model execution.
- No readiness declaration.
- No unauthorised dependencies or runtime installations.
- No push, merge or deployment.
- No branch protection changes.
- No weakening of existing tests or acceptance requirements.
- No automatic independent defect closure.
- Maintain replacementReady:false.
Record actual execution telemetry where available.

Explicitly disclose unavailable telemetry, residual limitations and Node 22 compatibility status.

Local remediation commits are authorised.

Stop after remediation delivery and provide the exact new HEAD for independent retesting.

G2 and G3 remain exclusively under human authority.

Ethos: Loyalty, Truth and Honour.

Motto: Live Long and Prosper.
