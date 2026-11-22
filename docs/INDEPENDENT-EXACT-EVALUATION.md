# SCRUM-7 — Independent exact-answer evaluation (first vertical slice)

**Status:** Proposed implementation, awaiting PR review and CI verification. **Not** a FROM-to-TO GO engine.

The initial scorer is deliberately narrow: it compares the model's **completed final text** against a **separately declared, reviewer-approved expected string**, using exact byte-equivalent JavaScript string comparison (no automatic trim, fuzzy matching or LLM judge). It distinguishes a *completed but incorrect* answer from a *blocked or unverified* execution.

## Fixture shape

```json
{
  "schemaVersion": "1.0",
  "fixtureId": "EXACT-001",
  "fixtureVersion": "1",
  "taskType": "exact-text",
  "prompt": "Reply with exactly OK",
  "expectedText": "OK",
  "oracle": {
    "sourceRef": "approved-fixture-repository/EXACT-001/v1",
    "approvedBy": "HUMAN_REVIEWER_ID",
    "approvalRef": "REVIEW_RECORD_REFERENCE"
  }
}
```

**This is an illustrative format, not an already approved fixture.** Before any real scored run, a human must validate the expected result and replace the example approval fields with genuine approved provenance. Currently the code checks *presence* of approval fields, **not authenticity, rights or authority**. Those external checks remain open prerequisites for a trusted benchmark. Do not fabricate approval identifiers.

## Library API

`scoreExactFixture(fixture, evidence)` performs pure deterministic scoring from an independently defined fixture and a previously captured `InferenceEvidence`. It performs no network request.

`runExactFixture(fixture, {baseUrl, modelId, timeoutMs, maxOutputTokens}, true)` is an explicit, human-initiated call. It validates fixture/approval fields before the adapter sends one bounded POST to an exact loopback LM Studio endpoint, using the previously verified security limits and fixed `temperature:0`. Passing `false` means **no HTTP request**.

The result is an `EvaluationRecord` with `verdict`, `reason`, exact `observedText` and `expectedText`, declared oracle source/approval references, a SHA-256 digest covering canonical fixture fields, and original bounded inference evidence. Digest identity detects fixture modifications **but does not verify that the oracle is independent**.

Outcomes:

| Condition | Verdict | Reason |
|---|---|---|
| Completed response exactly matches expected text | PASS | EXACT_MATCH |
| Completed response differs, including whitespace | FAIL | ANSWER_MISMATCH |
| No approved oracle fields | INCONCLUSIVE | ORACLE_UNAPPROVED |
| Invalid fixture / unsupported version | INCONCLUSIVE | FIXTURE_INVALID |
| HTTP/model/timeout/length failure | INCONCLUSIVE | EXECUTION_BLOCKED |
| Success-shaped but unverified completion | INCONCLUSIVE | EXECUTION_NOT_VERIFIED |
| No explicit run authorisation | INCONCLUSIVE | NOT_AUTHORISED |

An execution error is not an incorrect completed answer. A PASS is **one fixture's observed result only**. `replacementReady` is always `false`; no FROM-vs-TO assertion, statistical confidence, latency fitness or GO decision is made.

## Verification and remaining work

`npm run typecheck` and `npm test` should be run on the PR branch and checked in GitHub Actions. Mock-server tests verify the integration contract but **do not execute a real model**. A real user-authorised fixture run, with verified oracle provenance and recorded commit SHA/model identity/settings, is required before claiming live scored evidence.

Future SCRUM-7 work: independently verified oracle provenance, structured fixture registry, FROM and TO paired runs, repeatability, broader failure taxonomy and benchmark aggregation. SCRUM-8 owns comparative decisions.
