# uacee-core
Independent AI/LLM Feasibility &amp; Transition Assurance Engine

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
