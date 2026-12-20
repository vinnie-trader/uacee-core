# uacee-core (`v3.3.1`)
**AI Model Change-Control & Release-Gating** — Before you swap a production LLM, agent, or quantization, UACEE runs your own real workload `FROM → TO` in an OS-kernel sandbox, blocks silent security regressions with textbook statistics, and issues a cryptographically signed `GO / NO_GO / INCONCLUSIVE` Audit Certificate.

[Teardown #001 (Local Router Audit)](docs/TEARDOWN-001-Local-Router-Migration.md) · [Free 48-Hour Design-Partner Audit](docs/UACEE-Design-Partner-Offer.md) · [M2 Air 8 GB Technical Case Study (PDF)](docs/UACEE-M2-Air-8GB-Case-Study.pdf) · [GENESIS-35 Calibration Suite](https://github.com/vinnie-trader/uacee-research)

## Why UACEE?
Prompt playgrounds help you tweak prompts; **UACEE is the cryptographically signed production release gate for swapping models**:
- **OS-Kernel Sandboxed Grading (`v3.0-A`):** Native macOS Seatbelt (`sandbox-exec`) and Linux Bubblewrap (`bwrap`) isolate untrusted model code with zero network access, out-of-tree read-only graders, and real `unittest` count verification (blocking `os._exit(0)` cheats).
- **Clustered Statistics & Honest `INCONCLUSIVE` Gates (`v3.0-B`):** Rao–Scott clustered Wilson 95% CI, Obuchowski + Newcombe paired 90% TOST CI, Durkalski–Obuchowski clustered McNemar (`r > 1`), mandatory `zeroSecurityRegressions`, explicit `INCONCLUSIVE` states, and Planned-vs-Graded Coverage Ledger.
- **Enterprise Trust & Signing (`v3.0-C`):** Operator-side remote endpoint policy (`--policy`), optional detached **Ed25519** attestation (`--sign-key`, `run-report.sig.json`), and SHA-256 + signature verification on dashboard import.
- **5-Minute Bring-Your-Own-Workload & GitHub PR Gate (`v3.1`):** Import your own `CSV`, `JSONL`, or OpenAI chat logs with automatic PII/secret redaction (`--redact-secrets`) and gate PR merges directly in GitHub Actions (`action.yml`).

## 5-Minute Bring-Your-Own-Workload Quickstart

```sh
# 1. Import your own JSONL / CSV / OpenAI logs into a validated RunPlan (auto-redacts secrets & PII)
npm run uacee:import -- \
  --in examples/byow/customer-support-tasks.jsonl \
  --out output/byow-plan.json \
  --from-model gpt-4o --to-model qwen2.5-coder:7b --redact-secrets

# 2. Run FROM -> TO evaluation (add --mock for instant offline verification, or omit for live endpoints)
npm run uacee:run -- --plan output/byow-plan.json --out output/byow-run --mock

# 3. Evaluate the CI / PR Release Gate (exits 0=GO, 1=NO_GO, 2=INCONCLUSIVE, 3=TAMPERED)
npm run uacee:gate -- --report output/byow-run/run-report.json --markdown-out output/byow-run/pr-summary.md
```

### Drop-In GitHub Actions PR Gate (`action.yml`)
```yaml
- uses: vinnie-trader/uacee-core@v3.3.1
  with:
    plan: evals/production-swap-plan.json
    policy: .uacee/remote-policy.json
```

### Platform Support (macOS, Linux & Windows)
- **macOS & Linux:** Full zero-network OS-kernel sandboxing out of the box (`sandbox-exec` on macOS, `bwrap` on Linux).
- **Windows:** Use the **GitHub Actions PR Gate** above (`ubuntu-latest`, zero local setup) or run locally inside **WSL2** (`sudo apt install bubblewrap`) while connecting to Ollama, LM Studio, or any cloud API. Non-code JSON/text workloads do not require the code sandbox.

## Calibration Suites & Local Hardware Demos (GENESIS-35)

```sh
# Hands-free GENESIS-35 calibration tiers (--auto-swap + verified Master Dashboard)
npm run uacee:tier1   # 10-case Core Classified baseline
npm run uacee:tier2   # 24-case Fast Screen (4 cases x 6 pillars)
npm run uacee:tier3   # 108-case Deep Certification (all 35 papers)
npm run uacee:patch   # 3-case multi-file git-patch SWE-bench suite
npm run uacee:dashboard
```

- **Bundled Examples:** [examples/byow/](examples/byow/) (Bring-Your-Own-Workload JSONL & CSV) · [examples/plans/genesis-35/](examples/plans/genesis-35/) · [uacee-git-patch-suite-v2.json](examples/plans/uacee-git-patch-suite-v2.json)
- **Fail-closed by default:** Non-loopback URLs require `"allowRemote": true` (and optional operator `--policy`), API keys are read strictly via `apiKeyEnv`, and every verdict retains `humanApprovalRequired: true`.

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
