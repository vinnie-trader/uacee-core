# Evaluation Profile Schema v1.0 — DRAFT

**Not yet an implemented or validated machine-readable schema.**

Mandatory categories: identity; decision objective/risk; FROM and TO model/revision/quantisation/runtime/hardware; versioned workload/fixtures; authorised evidence; independent correctness oracle; tool/MCP permissions; isolation and execution limits; correctness/completion/latency/memory/cost metrics; acceptance thresholds; source and harness provenance.

**Preflight results:**
- BLOCKED: TO absent for a comparative run, missing rights/oracle, unsafe execution or required endpoint unavailable.
- WARNING: imprecise model version, unavailable optional telemetry, uncertain pricing.
- READY: all mandatory controls and profiles verified.

**First POC acceptance:** two pinned configurations; one known-good and one defective fixture; three controlled repeats; distinct classification of wrong result, no final answer, MCP loop, timeout, OOM, infrastructure error and insufficient evidence; independent assessment and documented comparison.

Working spec: https://chatgpt.com/space/page_c8b9b7a3a69c8191b9b44f8fb8cd07a2
