# uacee-core
Independent AI/LLM Feasibility &amp; Transition Assurance Engine

## Unified v2 Engine Quickstart (FROM → TO + THANOS v2 Report)

Run a complete serial `FROM → TO` comparison (preflight, deterministic/executable coding oracles, Wilson 95% CI, exact McNemar p-value, acceptance gates, SHA-256 evidence seal, and offline **THANOS v2** HTML report) in one command:

```sh
# 1. Instant offline mock demo (zero model RAM required)
npm run uacee:run -- --plan examples/plans/sample-v2-plan.json --out output/v2-demo --mock
open output/v2-demo/thanos-report.html

# 2. Real 10-case Code & Reasoning Suite (5 executable Python oracles + JSON Schema + reasoning)
#    Edit `from.baseUrl` / `to.baseUrl` (and `allowRemote: true` + `apiKeyEnv` in gitignored `.env` for cloud APIs)
npm run uacee:run -- --plan examples/plans/uacee-coding-suite-v2.json --out output/live-run --pause-between-arms
open output/live-run/thanos-report.html   # plus auto-generated thanos-report.pdf

# 3. Build the Consolidated Multi-Run Master Dashboard (HTML + landscape A4 PDF across all live runs)
npm run uacee:dashboard
open output/uacee-dashboard.html
```

- **Plans:** [sample-v2-plan.json](examples/plans/sample-v2-plan.json) (5-case smoke plan) · [uacee-coding-suite-v2.json](examples/plans/uacee-coding-suite-v2.json) (10-case executable coding &amp; reasoning suite)
- **Fail-closed by default:** Non-loopback endpoints require explicit `"allowRemote": true`, API keys are read only from `apiKeyEnv`, arms execute strictly serially (8 GB Apple Silicon friendly), and every advisory verdict (`GO` / `CONDITIONAL_GO` / `NO_GO` / `INSUFFICIENT_EVIDENCE`) retains `humanApprovalRequired: true`.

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
