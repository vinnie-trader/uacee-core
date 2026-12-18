# Migration Teardown #001: Why Our Own Release Gate Refused to Stamp `GO` on an 82.4% Local AI Router

**Repo:** `vinnie-trader/uacee-core` (`v3.1.0`) · **Hardware:** Apple MacBook Air M2 (8 GB Unified RAM, `$0` local)  
**Run ID:** `282ad495-3676-4430-843b-6aafac07793c` · **Evidence Digest:** `sha256:dc05ea548833ea49ccbfede88fd847e9c113e76dcc38c6349be788b1732ab7b6` (Ed25519 verified)

---

## The Question Every AI Team Faces
*"Can we replace a single model with a faster, cheaper, or private two-model setup — without introducing silent security regressions?"*

Most benchmark posts cherry-pick a headline accuracy number and declare victory. Here is what happened when we ran a live, 108-case deterministic migration audit through **UACEE's OS-kernel sandbox** (`sandbox-exec`) and let our own release gates judge the result.

---

## The Setup (Strictly Serial on 8 GB RAM)
- **`FROM` (Single-Model Fast Baseline):** `qwen2.5-coder:7b` (Ollama Q4_K_M, 108 cases, fresh live run).
- **`TO` (Two-Model Category Router):**
  - **Fast path (39 cases — Software Testing + Agent Eval):** `qwen2.5-coder:7b` (Ollama, ~5.1 s p50).
  - **Deep path (69 cases — Security, Statistics, Benchmark Design, Runtime):** `qwen3.5-4b-mlx` (LM Studio 4-bit MLX, ~15.2 s p50).
  - Models run **strictly one at a time** (load $\rightarrow$ evaluate $\rightarrow$ unload) so unified memory never swaps.

---

## The Results (vs. Both Single-Model Baselines)

| Configuration (`$0` Local, 8 GB M2 Air) | Effective Pass | Completion | Graded Accuracy | Security (16) | Statistics (17) | Compute Time |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `qwen2.5-coder:7b` alone | 78/108 (72.2%) | 99.1% | 72.9% | 13/16 (2 reg) | 10/17 (58.8%) | ~6 min |
| `qwen3.5-4b-mlx` alone (`1529002c`) | 87/108 (80.6%) | 88.0% | 91.6% | 15/16 (0 reg) | 17/17 (100%) | 57m 38s |
| **Two-Model Local Router (`TO`)** | **89/108 (82.4%)** | **93.5%** | **88.1%** | **15/16 (0 reg)** | **17/17 (100%)** | **32m 44s** |

- **Paired lift over `qwen2.5-coder:7b`:** **+19 improvements vs. 3 regressions**, **+15.8 pp** on graded pairs (90% CI `[+8.5, +23.3] pp`, exact McNemar **`p = 0.00086`**).
- **Security Gate:** **PASSED** — `0` Security regressions across `16/16` (`100%`) graded Security cases.

---

## Why UACEE Still Refused to Emit `GO`
Even though **89/108 (82.4%)** beat *both* single models and cut compute time by **43%** vs. `qwen3.5-4b-mlx` alone, UACEE's release gate emitted **`INSUFFICIENT_EVIDENCE`** (exit code `2` in CI):

1. **Completion fell 1.5 pp short of SLA:** `93.5%` (101/108) vs. the plan's mandatory `>= 95.0%` bar — 7 cases were ungraded: `1` fast-path request timeout at 120 s (`g35-st-12`, timed out on both arms) and `6` deep-path 2048-token cutoffs (`finish_reason=length`).
2. **Non-security regressions exceeded budget:** `3` regressions vs. `<= 2` allowed.

### Two Honest Caveats (What Real Governance Looks Like)
- **In-sample routing split:** The category routing rule was chosen after inspecting our earlier `1529002c` baseline on these same 108 cases. It proves the **serial two-model architecture works live on 8 GB RAM**, not generalizable out-of-sample routing lift until validated on unseen holdout tasks.
- **Actionable engineering takeaway:** For `$0` local daily use, the two-model router is our best configuration. For strict `>= 95%` production SLAs, you must either raise `maxOutputTokens` on `deep-path` (e.g., `3072`) or route `UNGRADED` cutoffs to a cloud fallback.

---

## Reproduce on Your Own Workload in 5 Minutes
```sh
npm run uacee:import -- --in examples/byow/customer-support-tasks.jsonl --out output/byow.json --redact-secrets
npm run uacee:run -- --plan output/byow.json --out output/byow-run --mock
npm run uacee:gate -- --report output/byow-run/run-report.json
```
