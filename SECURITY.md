# Security Policy

## Supported Versions

Security fixes are applied to the latest `main` branch and current `v3.x` releases of `uacee-core`.

| Version | Supported |
| :--- | :---: |
| `v3.x` / `main` | Yes |
| `< v3.0` | No |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities (including sandbox escapes, command injection, signature verification bypasses, or supply-chain guard bypasses).

Instead, report vulnerabilities privately via **GitHub Private Vulnerability Reporting** (`Security` → `Advisories` → `Report a vulnerability` on `vinnie-trader/uacee-core`).

Please include:
- A clear description of the issue and affected file(s) or CLI command(s).
- Minimal reproduction steps or proof-of-concept input.
- Expected vs. actual behavior and estimated impact.

We aim to acknowledge reports within **72 hours** and coordinate disclosure once a fix is verified.

## Security Model & Operator Responsibilities

- **OS-Kernel Sandbox (Fail-Closed):** Code-execution grading runs with zero network access inside macOS Seatbelt (`sandbox-exec`) or Linux Bubblewrap (`bwrap`). On unsupported platforms, code-execution grading fails closed unless the operator explicitly sets `UACEE_UNSAFE_ALLOW_UNSANDBOXED=1` (never recommended for untrusted models).
- **Secrets & PII Handling:** API keys are read exclusively from environment variables (`apiKeyEnv`), never stored in plans or reports. Use `--redact-secrets` with `uacee:import` when ingesting production logs, and never commit `.env` files, private signing keys, or raw customer data.
- **Remote Endpoint Policy:** Non-loopback endpoints require explicit `"allowRemote": true` and optional operator-side `--policy` allowlists.
- **Human Governance:** Every verdict retains `humanApprovalRequired: true`; UACEE is a deterministic decision-support and release-gating tool, not an autonomous deployment authority.
