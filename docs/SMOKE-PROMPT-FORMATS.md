# Smoke runner prompt formats

`npm run smoke:lmstudio -- URL MODEL "Short prompt"` preserves the original request bytes, response shape and exit codes. This entry point has always sent a single user message to the local chat-completions route. It does not read the historical 47-case raw-completion archive.

`--format exact-replay` before URL selects that same serializer explicitly and adds a format-provenance record. Its request hash covers the actual UTF-8 POST body including whitespace. Render, tokenizer and runtime template fields remain unknown on this path. Older receipts have no format record. Embedders can supply the optional local recordFormat sink to capture digest-only provenance even on an unflagged invocation without changing the result shape.

`--format native-chat` before URL takes one JSON array containing a user turn and an optional preceding nonblank system turn. Example (synthetic input):

    npm run smoke:lmstudio -- --format native-chat http://127.0.0.1:1234 "Granite Syn" '[{"role":"system","content":"Be brief."},{"role":"user","content":"Hello"}]'

The standalone CLI returns BLOCKED before transport until a trusted native adapter is installed in the embedding runner. This patch supplies in-memory Qwen and Granite adapters in tests only. The local URL, response validation, timeout, zero temperature and smoke token limits still apply. Exact Replay on this command describes the Core smoke request only.

A native integration must independently pin the model and runtime artifacts, template, canonical role/content digest and expected per-input rendering and fit; observe the same session's effective system text, UTF-8 rendering and token count; and bind submission to the inspected session, endpoint and unchanged body. An implicit system prompt must be explicitly included in the canonical conversation or the adapter blocks. Hashes identify the source, actual request, effective system text and rendering without adding private text to provenance. A null token digest means only a token count was witnessed. Native support for images, other role sequences and other runtimes requires separate fixtures and verification.

The maintained benchmark API, `runExactFixture`, accepts the same optional format on its request. Native mode derives the user turn from the validated fixture's exact prompt and accepts an optional explicit system string. The runner checks the existing human authorization and approved oracle first. The optional format receipt is nested under execution; fixture identity, exact scoring and past receipts keep their existing contracts. A wrapped historical prompt cannot be converted to native input implicitly.
