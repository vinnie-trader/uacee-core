# SCRUM-7 — Versioned scoring policies (retrospective analysis)

**Status:** Proposed in PR; tests/CI and human review required. This module does NOT perform model inference, make network requests, or change the existing exact evaluator.

The first real approved EXACT-002/v1 run was completed on Git commit `1c54989b317965b81b1e9aab99e28021807334db`. Operator evidence: model `qwen3.5-4b-mlx` returned `"\\n\\n42"` (two leading newlines). The original `strict-exact` verdict is **FAIL / ANSWER_MISMATCH** and remains intact in SCRUM-7 Jira comment 10017 and the original execution evidence.

`rescoreRecordedExactFixture(fixture, execution)` returns `kind: RETROSPECTIVE_RESCORE`, `originalExact` from the unchanged exact scorer, and separate `judgments`. No output is overwritten. These judgments are *analysis of previously observed evidence*, not another real Qwen run.

## Scoring dimensions and immutable policies

| Policy | Specification | Result for prior `"\\n\\n42"` |
|---|---|---|
| `strict-exact-v1` | Byte-equivalent JS string comparison, including boundary whitespace | FAIL |
| `trim-boundary-whitespace-v1` | Trim Unicode boundary whitespace from observed and expected, compare remaining strings exactly | PASS (retrospective) |
| `unsigned-integer-v1` | Trim boundary whitespace, require canonical non-negative decimal integer `0` or `[1-9][0-9]*`, compare with BigInt | PASS (retrospective) |

The integer policy **does not** accept extra text, internal whitespace, leading zeros, negative values, fractions, units or partial numeric parsing. It is intentionally narrow rather than a general semantic judge.

## Evidence governance

- If the existing exact scorer reports invalid fixture, unapproved oracle metadata or execution failure, **every** policy reports `INCONCLUSIVE`. A model timeout is not a wrong numeric answer.
- `originalExact` retains the existing historical strict result and its fixture digest and raw evidence.
- These retrospective results do **not** replace the original strict verdict, prove arithmetic capability beyond this one example, or establish TO replacement readiness.
- Policy identity is versioned. Changing a policy definition requires a **new** policy ID and review; old benchmark data must not be silently rescored.
- A future run may use predeclared policies, but this module alone is not an execution protocol, oracle verification system, or new human-approved live benchmark.

## Verification

Run `npm run typecheck` and `npm test`. New deterministic tests include historical preservation, numeric/whitespace acceptance, mismatches, refusal of malformed expected numeric data, and blocked/unapproved evidence. CI is mock/synthetic only; no new real model execution is claimed.
