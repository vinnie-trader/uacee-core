# KB-001 — UACEE Foundation Knowledge Check

**Version:** 1.0  
**Created:** 22 November 2026  
**Level:** Foundation  
**Intended audience:** New UACEE contributors, developers, test engineers, reviewers  
**Suggested format:** Independent multiple choice followed by a discussion of reasoning  
**Suggested duration:** 5–10 minutes  
**Learning objectives:** Understand structural validation, semantic preflight, model discovery, and deterministic integration tests.

> Instructions: Choose one answer for each question. Explain **why** you chose it. Do not read the facilitator answer key until after responding.

### Q1 — Profile readiness

**A profile passes JSON Schema validation. Can UACEE immediately execute it?**

A. Yes, because the profile is valid.  
B. No, it must also pass semantic preflight.  
C. Yes, if LM Studio is running.

### Q2 — Meaning of model discovery

**LM Studio returns `modelFound: true`. What does that prove?**

A. The model is accurate enough for production.  
B. The model has sufficient memory.  
C. The local runtime lists that exact model ID.

### Q3 — Mock servers in CI

**Why do we use mock HTTP servers in CI?**

A. To test adapter logic deterministically without depending on your Mac.  
B. Because mock servers prove the real model is accurate.  
C. To eliminate the need for real-world verification.

### Q4 — Mandatory check failure

**If a required runtime check cannot be performed, what should preflight return?**

A. READY, with a note.  
B. WARNING, and allow execution.  
C. BLOCKED until the required evidence is available.

---

**Facilitator:** Review [KB-001-ANSWER-KEY.md](./KB-001-ANSWER-KEY.md) separately after the participant finishes.

**Related implementation:** [SCRUM-9](https://uacee.atlassian.net/browse/SCRUM-9), [SCRUM-10](https://uacee.atlassian.net/browse/SCRUM-10), [SCRUM-12](https://uacee.atlassian.net/browse/SCRUM-12).

**Maintenance:** Revisit whenever a preflight policy changes; do not assume question text remains timeless.
