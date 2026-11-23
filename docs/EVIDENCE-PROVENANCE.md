# SCRUM-7 — Evidence provenance envelope v1

**Scope:** An additive, pure packaging function for an existing `EvaluationRecord`. It does not execute inference, invoke a scoring policy, modify historical results, write files, fetch GitHub metadata, or decide FROM-to-TO readiness.

`createProvenanceRecord(input)` returns a `schemaVersion: "1.0"`, `kind: "EVALUATION_EVIDENCE"` record (or fails closed). The record contains:

- Explicit role `FROM` or `TO` (a declared label, not evidence that both sides were run).
- Explicit origin `SYNTHETIC_TEST` or `OPERATOR_REPORTED_LIVE`; neither is independently authenticated.
- Caller-supplied UTC timestamp, full 40-character source commit SHA, and declared `lmstudio-smoke-v1` runtime configuration: loopback endpoint, exact model ID, temperature 0, timeout, max output tokens.
- The **unmodified** scored `EvaluationRecord`: fixture ID/version/digest, oracle source/approval references, strict verdict, raw observed and expected text, underlying bounded inference metadata including token usage where available.
- `recordDigest` (SHA-256 over an explicit ordered JSON array of provenance fields and the existing evaluation payload), `replacementReady: false`.

`verifyProvenanceDigest(record)` recomputes the hash and detects accidental or deliberate changes *relative to the stored digest*. A SHA-256 digest is **not** a signature, a trusted timestamp, a verifier of real model execution, or proof of oracle independence. An adversary can replace a record and recompute its digest. For auditable long-term storage, an externally secured manifest, approved identity/signature process, append-only storage, and verification of the referenced code commit are later tasks.

## Evidence boundaries

- The caller must supply actual run metadata; the helper does **not** invent model IDs, timestamps, approval references, or commits.
- The module prevents a successful recorded inference from being bound to a different declared model ID. It rejects malformed/non-local endpoints, missing fixture digests, invalid provenance fields, and successful verdicts without verified completed inference. It permits valid **INCONCLUSIVE** records so timeouts remain visible.
- The loopback URL is kept as noncredential runtime metadata; only local `http://127.0.0.1:PORT/` form is allowed. Do not add API tokens, secrets or private prompts to provenance metadata beyond intentionally approved fixture contents.
- Current scoring policies (strict exact / trimmed / unsigned integer) are **not** silently applied to the package. Existing EXACT-002 strict FAIL must remain unchanged. Policy-specific retrospective assessments require a separately versioned, linked artifact in a future slice.
- Synthetic tests construct responses shaped like the earlier EXACT-002 run. **They are synthetic**, even if the text resembles previously captured operator evidence; never relabel them as newly live-tested Qwen evidence.

## Verification and next stages

The proposed tests check deterministic digests, changing fields, tampering, exact model binding, fail-closed invalid metadata, inconclusive executions, and distinguishing declared origin from actual execution. Run `npm run typecheck` and `npm test` on the PR branch and verify CI before founder merge.

This is a provenance *envelope*, not yet an evidence registry, persistent artifact store, provenance authentication layer, FROM/TO paired benchmark, statistical evaluation, or GO engine. The original approved EXACT-002 evidence remains in the Jira record without retrospective modification.
