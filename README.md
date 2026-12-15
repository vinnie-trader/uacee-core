# uacee-core (`v2.5.0`)
**Universal AI Code Evaluation Engine** — Independent, deterministic `FROM → TO` LLM replacement assurance with tamper-evident provenance, formal statistical gates, and offline **THANOS v2** HTML/PDF reporting.

[Read the M2 Air 8 GB Technical Case Study (HTML)](docs/UACEE-M2-Air-8GB-Case-Study.html) · [Download Case Study PDF](docs/UACEE-M2-Air-8GB-Case-Study.pdf) · [GENESIS-35 Research Repo](https://github.com/vinnie-trader/uacee-research)

## Why UACEE?
Leaderboards tell you a single score; **UACEE answers whether replacing Model A (`FROM`) with Model B (`TO`) is actually safe on your hardware**:
- **6 Deterministic Oracles (Zero LLM-as-a-Judge):** `exact-text`, `trimmed-text`, `regex`, Ajv `json-schema`, scrubbed-env Python `command`, and temp-workspace multi-file **`git-patch`** (supporting Aider-style `SEARCH/REPLACE` blocks + `git apply --recount`, with `editablePaths` immutable grader enforcement and symlink rejection; note: subprocess execution does not claim OS/container sandboxing).
- **Research-Backed Statistical Gates:** Wilson 95% CI, exact two-sided McNemar test, **`RP-018` TOST 90% CI Equivalence**, **`RP-024` Repeatability Stability**, and mandatory **`zeroSecurityRegressions`** hard-fail gating.
- **8 GB Apple Silicon Ready:** Strictly serial `FROM → TO` execution with hands-free **`--auto-swap`** (LM Studio `lms` CLI + Ollama `keep_alive: 0`) and opt-in SHA-256-verified **`--reuse-from`** baseline caching.
- **Tamper-Evident Audit Trail:** Automatically captures live Host & Runtime Provenance (OS, chip, RAM, Ollama/LM Studio versions, quantization, cloud `system_fingerprint`) sealed inside `evidenceDigest`, rendered to **THANOS v2** HTML/PDF and the **Consolidated Multi-Run Master Dashboard**.

## Quickstart (100% Standalone)

```sh
# 1. Instant offline mock demo (zero model RAM required)
npm run uacee:run -- --plan examples/plans/sample-v2-plan.json --out output/v2-demo --mock

# 2. Hands-free GENESIS-35 v1.0 Tiers (--auto-swap + auto Master Dashboard)
npm run uacee:tier1   # 10-case Core Classified baseline
npm run uacee:tier2   # 24-case GENESIS-35 Fast Screen (4 cases x 6 pillars, 2048 Goldilocks)
npm run uacee:tier3   # 108-case GENESIS-35 Deep Certification (all 35 papers)
npm run uacee:patch   # 3-case multi-file git-patch SWE-bench suite

# 3. Fast challenger sweep without duplicating plan JSONs (reuses verified FROM)
npm run uacee:run -- \
  --plan examples/plans/genesis-35/genesis-35-fast-screen-v2.json \
  --reuse-from output/tier2-fast-24/run-report.json \
  --to-model qwen2.5-coder:7b --to-provider ollama-native --to-url http://127.0.0.1:11434 \
  --repetitions 2 --auto-swap --out output/sweep-run

# 4. Rebuild Consolidated Multi-Run Master Dashboard (HTML + landscape A4 PDF)
npm run uacee:dashboard
```

- **Bundled Suites:** [examples/plans/genesis-35/](examples/plans/genesis-35/) (`10`, `24`, `108` cases) · [uacee-git-patch-suite-v2.json](examples/plans/uacee-git-patch-suite-v2.json) · [sample-v2-plan.json](examples/plans/sample-v2-plan.json)
- **Fail-closed by default:** Non-loopback URLs require `"allowRemote": true` (or `--allow-remote`), API keys are read strictly from gitignored `.env` via `apiKeyEnv`, and every advisory verdict (`GO` / `CONDITIONAL_GO` / `NO_GO` / `INSUFFICIENT_EVIDENCE`) retains `humanApprovalRequired: true`.

---

## Historical AS-001 synthetic baseline

The [synthetic paired CLI](docs/PAIRED-EVALUATION.md#synthetic-cli-demonstration-as-001) demonstrates seven fixed scenarios without executing a model. All results remain synthetic and `replacementReady:false`.

[AS-001 delivery report](docs/AS-001-DELIVERY.md) · [Assurance traceability and independent-review checklist](docs/AS-001-ASSURANCE.md)

## Runtime baseline

Local development and GitHub Actions use Node `22.23.5` with npm `10.9.9`. The project-scoped version is recorded in [.node-version](.node-version), and the package manager version is declared in [package.json](package.json). Use `npm ci --ignore-scripts --no-audit --no-fund` for a lockfile-based installation.

The durable local runtime is kept outside the repository at `$HOME/.local/share/uacee-core/node-v22.23.5-darwin-arm64`. After provisioning the official archive, activate it explicitly in a fresh terminal with:

```sh
source scripts/activate-node22.sh
node --version
npm --version
```

The activation script changes only the current shell's `PATH`; it does not modify global shell configuration or other projects. `.node-version` is declarative and does not activate a runtime by itself. GitHub Actions asserts both versions immediately after `actions/setup-node` and before `npm ci`.

The Node 22 baseline was verified with a clean install, typecheck, and 127 passing tests. See the separate [IA-004 verification record](docs/evidence/AS-001-IA-004/verification.json). Historical Node 24 evidence remains unchanged.
