# UACEE — Subscription Lifecycle, Entitlements & Restrictions Ledger

**Record:** SUB-REG-001  
**Created:** 21 November 2026  
**Owner:** UACEE founder  
**Scope:** Subscription and licence terms associated with UACEE. This supplements the [Technology & Decision Register](../governance/TECHNOLOGY-SUBSCRIPTION-REGISTER.md) and is not a catalogue of personal subscriptions unrelated to UACEE.

## Record accuracy rules

- **KNOWN:** Confirmed by the founder, invoice, provider account settings or authorised data. Capture the evidence and date.
- **NOT VERIFIED:** Missing information; no date or price should be invented.
- **NOT APPLICABLE:** True non-subscription items with no renewal obligation.
- **Free plan available** does **not** mean the actual project account is free.
- **Next renewal date** is not **contractual expiry**. An auto-renewing monthly subscription may have no fixed end date.
- The Git commit date is the **recording date**, not necessarily the date the subscription began.
- Log licence restrictions even for software with no subscription charge. Never store billing card or account credentials here.

## Subscription & entitlement inventory

| ID | Service | Current UACEE status / plan | Start date | Trial end | Next charge / renewal | Contract expiry | Billing / price | Auto-renew & cancellation | Restrictions / entitlements | Verification |
|---|---|---|---|---|---|---|---|---|---|---|
| SUB-001 | **ChatGPT Plus** | **ACTIVE; PAID — founder confirmed Plus** | **NOT VERIFIED** | Not established | **30 November 2026 — user-reported next billing/renewal date** | **NOT VERIFIED**; rolling subscription assumed only after checking terms | **Paid; exact amount/currency/cadence NOT VERIFIED** | **NOT VERIFIED** | Plan-specific usage limits and entitlements apply; verify account conditions | Founder confirmed Plus and 30/11 billing date on 2026-11-21; year interpreted as next occurrence in 2026, subject to account confirmation |
| SUB-002 | GitHub (private `uacee-core`) | ACTIVE repository; account plan not verified | **NOT VERIFIED** | Not established | **NOT VERIFIED / MAY BE N/A** | **NOT VERIFIED / MAY BE N/A** | **NOT VERIFIED** | **NOT VERIFIED** | Verify storage, collaboration, Actions minutes, repository security features and any account quotas | Private repository verified; account billing not checked |
| SUB-003 | Jira Cloud | Intended Free plan; **no verified site or active account** | **NOT STARTED / NOT VERIFIED** | N/A until activated | N/A until activated | N/A until activated | **£0 target only; actual billing NOT VERIFIED** | Confirm after signup | Confirm actual Free-plan user, storage, automation and admin limits before relying on them | Proposal only |
| SUB-004 | Atlassian connector for ChatGPT | NOT CONNECTED | **NOT STARTED** | N/A | N/A | N/A | **NOT VERIFIED** | N/A until connected | Requires consent, Jira permissions and possibly account/provider rate limits | Proposal only |
| SUB-005 | LM Studio | Experimental local runtime; installation history not verified | **NOT VERIFIED** | **NOT VERIFIED** | **NOT VERIFIED / MAY BE N/A** | **NOT VERIFIED / MAY BE N/A** | **NOT VERIFIED** | **NOT VERIFIED / MAY BE N/A** | Review model redistribution, inference/runtime commercial terms and hardware restrictions | Observed in prior prototype |
| SUB-006 | Qwen local model checkpoint | Experimental model artefact, **not assumed subscription** | **NOT VERIFIED** | N/A | N/A | Model licence dependent | No recurring fee established; licence **TO VERIFY** | N/A for locally held checkpoint | Confirm exact checkpoint, licence, permitted commercial use, model attribution obligations | Baseline candidate only |

## Required fields on every subscription or licence record

1. Service/vendor, link and UACEE purpose; owner and accountable approver.
2. Paid/free/trial classification, exact plan and seat/user counts.
3. **Activation/start date** (as distinct from decision date).
4. **Trial expiry**; **next billing/renewal date**; **contract end/expiry date** if applicable.
5. Payment amount, currency, billing cadence, taxes if material; separate UACEE allocation versus personal subscription cost.
6. Auto-renew status, cancellation terms, cancellation notice deadline, refund/termination conditions.
7. Licence, commercial-use eligibility, access scope, usage caps, quotas, overage rates and storage/API limitations.
8. Provider evidence link or invoice reference (no private invoice/card details); **last verified date**.
9. **30-day renewal review trigger** for paid services when known; review sooner if the cancellation notice exceeds 30 days.
10. Approved decision ID and reason for adoption or continuation.

## Immediate evidence gaps (not a blocker for current milestone)

- **ChatGPT Plus:** Plan confirmed by founder and next billing date reported as **30 November 2026**. Verify against account invoice/settings; original activation/start date, billed amount, currency, cadence, auto-renew, cancellation terms and current usage limits remain unverified. Review renewal before 30 November 2026; the normal 30-day review window is already past as of 21 November 2026.
- **GitHub:** Confirm actual account billing tier and any limits that might affect build/test workloads.
- **Jira:** After a free account is created, record activation date and actual plan, site restrictions and billing/renewal conditions.

**Control:** New paid subscriptions, upgrades and renewals with material cost or contractual changes require an explicit decision under [PROGRESS-001](../governance/PROGRESS-RULE.md). No reminder or renewal-monitoring automation is active until explicitly configured.
