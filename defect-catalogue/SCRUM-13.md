# SCRUM-13 — Controlled inference findings

**Jira:** https://uacee.atlassian.net/browse/SCRUM-13  
**Implementation:** https://github.com/vinnie-trader/uacee-core/pull/5  
**Evidence type:** Founder/operator-reported real-machine output, plus code review; **not** a CI-run model benchmark.

| ID | Observed evidence | Detection source | Suspected origin | Verification | Next action / disposition |
|---|---|---|---|---|---|
| SCRUM13-F001 | Default 32-output-token smoke returned `BLOCKED / REQUEST_UNAVAILABLE` at 15,095 ms | UACEE adapter; operator output | UNKNOWN (timeout suspected) | INCONCLUSIVE | Review explicit timeout classification in PR #5; do not attribute to model quality |
| SCRUM13-F002 | 64-token smoke returned `RESPONSE_INVALID`; direct LM Studio diagnostic reported `finish_reason=length`, empty final answer, 63 completion tokens all reported as reasoning tokens | UACEE adapter and operator diagnostic | MODEL/RUNTIME output-budget interaction | CONFIRMED observation, not a model defect | 256-token bounded retry returned a usable `OK`; retain both results for reproducibility |
| SCRUM13-F003 | Original PR #5 adapter accepted nonempty content without checking `finish_reason`, potentially accepting truncated output | Human/code review | UACEE | CONFIRMED code condition; effect tested by new mock test pending CI verification | PR #5 change rejects `length`; verify latest PR CI and real output before closing |

**Successful follow-up:** Controlled real-machine smoke at 256 output tokens and 60-second timeout returned `SMOKE_COMPLETED_NOT_EVALUATED`, model `qwen3.5-4b-mlx`, text `\n\nOK`, elapsed 5,873 ms, prompt tokens 14, completion tokens 124, total tokens 138. This supports a narrow successful smoke inference; it does **not** establish reliable accuracy, full 8192-token context capability, readiness or FROM→TO GO.

**Record status:** Open for verification. No claim that revised PR #5 CI is passing, no merge approval implied. Capture actual CI run and post-merge evidence in Jira before changing lifecycle state.

**Governance:** [DEFECT-001](../governance/DEFECT-001.md). Severity/priority should be assigned during triage rather than invented from this log.
