# SCRUM-10 — Semantic preflight (v1)

## Purpose

After structural JSON Schema validation (SCRUM-9), evaluate evidence of whether a FROM → TO comparison can **safely start**. This is **not** proof that a candidate model is suitable for migration; comparative evaluation is later work.

## How to use

```bash
npm ci
npm run typecheck
npm test
npm run preflight:profile -- examples/evaluation-profile.template.json
```

The planning template should produce **BLOCKED** and exit status **2**. That is an **expected successful negative test**: its TO model, revision, fixtures, oracle and provenance are not ready.

The library API is `preflightProfile(profile, probes)` in `src/validation/semantic-preflight.ts`. The caller supplies authenticated, authorised, real probe implementations for: model availability, runtime endpoint reachability, hardware/model context fit, fixture existence and rights, independently validated oracle, sandbox, and conditional MCP/network permissions. The library **never substitutes simulated successes**. Without the mandatory adapters it **blocks**, even for fully populated JSON. Only tests inject controlled probe doubles.

## Stable outputs

- `status: READY | WARNING | BLOCKED`, `executionReady: boolean`, `schemaValid: boolean`.
- `findings[]` with stable `code`, `severity`, `path`, `message`; `verifiedChecks[]` identifies successfully invoked probes.
- **BLOCKED** when a mandatory check is absent/fails, a placeholder is present, rights unconfirmed, sandbox unverified, unsafe/unpinned provenance or malformed schema.
- **WARNING** for optional telemetry failure. WARNING does **not** set `executionReady=true`.
- **READY** requires all required evidence and probes to succeed, with no warning.

## Security and limitations

Probes are an integration contract, **not yet implemented runtime adapters**. A passing test uses explicit test doubles and does not confirm availability of any real LLM, authorised dataset, filesystem sandbox or independent oracle. The CLI has **no live probes**, so it fails closed. Real adapter integration, actual fixture/oracle content and bounded execution belong to later tickets.

The profile's `repository_write=false` and `sandbox_required=true` are enforced structurally by SCRUM-9. A host must enforce permissions at runtime; merely asserting permission in an adapter is not a security boundary.

## Acceptance evidence

Look for GitHub Actions `verify` (typecheck, tests, structural validation and expected BLOCKED preflight). Do not mark Jira Done until CI is independently verified on the merged commit.

## Optional local semantic receipt

```bash
npm run --silent preflight:profile -- tests/fixtures/local-preflight/placeholder.json --receipt preflight-receipt.json
```

Supply a new filename in a trusted local directory. The CLI hashes the same UTF-8 input bytes it checks, including whitespace. Standard output still contains the semantic result. On successful export, standard error gives the SHA-256 of the complete receipt; retain that digest separately. Exit codes remain 0 for READY, 1 for WARNING and 2 for BLOCKED. An export or input error exits 3. On an export error after preflight, the semantic result is still printed. Omitting the option creates no receipt.

The versioned JSON includes the input byte count and digest, UTC start/end of the check, empty adapter list, semantic exit, findings, verified checks and stdout digest. The checker identifies the actual local CLI, helper, validators, schema, package and lockfile by content hash and records Node and package versions. The profile body and input filename are omitted. The identity describes the repository's npm source entry point under stable local files; it does not attest the whole machine, the entire installed dependency tree or a Git commit. The receipt grants no execution authority.

To reopen a receipt, pass its bytes, the original input bytes and the separately retained receipt digest to `reopenPreflightReceipt` in `src/cli/preflight-receipt.ts`. It returns the saved semantic result without evaluating the profile or invoking probes. A different serialization of the same input fails the byte check. An exported profile or schema validation response lacks the semantic receipt type. The external digest must come from a trusted capture; a hash sent alongside an untrusted replacement cannot authenticate it.

Receipt publication uses a private temporary file and an exclusive hard link in the destination directory. Existing files and symlinks are preserved. Use a local filesystem that supports hard links. The operator controls retention and the parent directory.
