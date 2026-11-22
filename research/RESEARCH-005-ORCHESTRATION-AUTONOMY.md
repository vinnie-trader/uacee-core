# RESEARCH-005 — Should UACEE later adopt autonomous milestone orchestration?

**Date:** 2026-11-22  
**Status:** RESEARCH BACKLOG — no autonomous system approved for implementation  
**Owner:** Founder / human product owner  
**PROGRESS classification:** SUPPORTING research; defer engineering until core evaluator works  
**Related learning:** [LEARN-001](../learning/LEARN-001-AI-ORCHESTRATION.md)

## Hypothesis
Once the UACEE engine and delivery workflow are reliable, bounded event-driven automation of Jira/GitHub milestones may reduce human coordination overhead *without* lowering software quality or governance.

## Options to compare
1. **Current:** human-invoked ChatGPT session orchestrates with Atlassian/GitHub connectors.
2. **Automation only:** GitHub Actions, Jira-native rules and status propagation; no unattended AI coding.
3. **Bounded orchestration:** queued Jira work, stateless worker, isolated branch/PR, CI, review gates and idempotent updates.
4. **Fully autonomous multi-task engineering:** **not recommended** without stronger evidence and controls.

## Evidence needed before selecting an option
- Number of end-to-end Jira tickets completed with passing evidence.
- Time saved vs added operational/approval overhead.
- Errors: duplicate tickets, incorrect transitions, unreviewed changes, retries, CI false positives.
- Cost: API/model usage, compute, connector/subscription restrictions and monitoring.
- Safety: least-privilege tokens, code exposure controls, sandbox boundaries, secret handling, rollback.
- Human accountability and emergency stop.
- Reliability across model or connection failures.

## Proposed experiment (not scheduled)
After several manually orchestrated, independently verified SCRUM issues: measure duration, handoffs, manual interventions and failure modes. Only then consider a reversible pilot with strict per-ticket scope, budgets and mandatory PR approval.

## Decision gate
Apply [PROGRESS-001](../governance/PROGRESS-RULE.md): autonomy is justified only if it measurably helps deliver reliable FROM→TO evaluations and does not turn UACEE into a separate workflow-automation product.

## Open questions
- Which Jira events, if any, should start work?
- Where would an unattended runner execute securely?
- How would it recover from partial Jira/GitHub writes?
- What defines a human approval checkpoint?
- How do we ensure the correct source commit and CI run before marking Done?
