# SCRUM-7 runner checkpoint

Core's maintained smoke command issues a single request. The private batch runner separately demonstrated a sent read timeout, verified teardown of its owned worker, and continued on a fresh worker. This commit brings the reusable control policy into Core for offline review. The existing CLI entry points remain independent of it.

A local transport adapter can call `runOwnedCases` with a frozen case order, a verified configuration identity, an owned-worker factory and a durable attempt journal. The factory must start only an authorised worker, clean up failed startups and use a new `StartupPressureGate` per worker. Poll with a monotonic clock under the existing startup and approval deadlines. During loading only, the first critical sample allows up to 20 seconds within the 60-second startup limit. Require normal or warning samples spanning one second even on a healthy start. Unknown readings hold. Keep the existing steady-state pressure guard active.

Before submitting each case, independently verify ownership, effective settings, idle slot, input identity, remaining budget and deadline. Reserve the attempt durably before transport. Only a read timeout after confirmed submission qualifies for `sent-read-timeout`. Record it once. A reserved attempt with ambiguous delivery remains spent. Record startup separately from case latency.

The stop callback must act only on the owned process group and independently confirm group exit and closure of its loopback listener. The control loop checks that the returned receipt names the retiring worker and endpoint before permitting a fresh generation. The static interfaces do not establish OS ownership, persist a ledger or grant execution authority.

**Resume here:** review a platform adapter against these contracts and exercise its process, socket and persistence boundaries with inert workers before considering live wiring. Run `npm run typecheck` and `npm test` for the current offline tests.

## Offline batch fixture

From the Core checkout on macOS or Linux, activate Node 22 and choose a fresh
receipt directory for each invocation. Its parent directory must already exist.

```sh
. scripts/activate-node22.sh
npm run --silent fixture:offline-batch -- confirmed ./confirmed-syn-receipts
npm run --silent fixture:offline-batch -- uncertain ./uncertain-syn-receipts
```

The command runs the two-case Harbour Bell Syn fixture through `runOwnedCases`.
Its child listens on a private Unix-domain socket. The command accepts only the
scenario and output directory. The confirmed scenario exits 0 after replacement
completes the second case. The uncertain scenario exits 2 and leaves the first
reservation unresolved. Reusing a receipt directory is refused before startup.
`journal.jsonl` records the policy events in order. `worker-received.jsonl`
independently records which case IDs reached each child. Both scenarios exercise
synthetic inputs and fixture processes only.
