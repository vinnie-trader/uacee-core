# Continuity & Disaster Recovery — Initial Plan

**Goal:** Rebuild UACEE after laptop loss, GitHub outage or ChatGPT account loss.

- GitHub holds versioned code and selected documents.
- ChatGPT Space holds additional discussion and pages, not automatically mirrored here.
- **Independent backup: NOT YET CONFIGURED.**

Next actions:
1. Secure GitHub and ChatGPT account MFA/recovery codes.
2. Keep independent encrypted copies of full Git repository history in a different location/provider.
3. Export key Space pages to authorised, versioned Markdown files; do not assume automatic synchronisation.
4. Keep model/runtime configurations and reproducible fixtures, never secrets.
5. Perform and record a clean-machine restore test.

Suggested: weekly encrypted backup and monthly restoration verification initially. Verify backup recovery independently of the service it protects.
