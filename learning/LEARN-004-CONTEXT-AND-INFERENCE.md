# LEARN-004 — Context discipline and controlled inference

**Date:** 22 November 2026  
**Work item:** [SCRUM-13](https://uacee.atlassian.net/browse/SCRUM-13)

## Context management lesson

A long chat is a discussion record, not a guaranteed complete working memory. Use a ChatGPT Project for related conversations and instructions, plus the durable [resume handover](../ops/UACEE-RESUME.md). Always re-check Jira/GitHub state at session start. Avoid pasting the full chat into every new chat. Our product work remains in the canonical repository and tickets.

## Engineering concept of the day

Discovery asks **is the exact model ID listed?**; a smoke inference asks **did a bounded prompt produce a response?**; evaluation asks **how does TO compare to FROM against independent oracle/fixtures and thresholds?** These are independent evidence tiers.

## Design

SCRUM-13 deliberately limits inference to one explicit localhost call and records token usage if the runtime supplies it. Success is labelled SMOKE_COMPLETED_NOT_EVALUATED, not READY or GO. Tests simulate HTTP response scenarios with actual local Node HTTP transport, and cannot prove the developer's real model works.

## Learning question for the next session

Why does one successful smoke response not demonstrate model accuracy, context-window fit, or safe replacement of the baseline?
