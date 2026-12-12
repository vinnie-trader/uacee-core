/** Startup-only policy. Supply monotonic milliseconds and one pressure sample per call. */
export class StartupPressureGate {
  private firstCritical?: number;
  private validSince?: number;
  private lastSample: number;
  private stable = false;
  private held = false;

  constructor(private readonly startedAt: number) {
    if (!Number.isFinite(startedAt)) throw new Error("Invalid startup clock");
    this.lastSample = startedAt;
  }

  observe(now: number, pressure: "normal" | "warning" | "critical" | "unknown"): "wait" | "stable" | "hold" {
    const invalid = !Number.isFinite(now) || now < this.lastSample || now - this.startedAt >= 60_000;
    this.lastSample = now;
    if (pressure === "critical") {
      this.firstCritical ??= now;
      this.validSince = undefined;
      this.stable = false;
    }
    const graceExpired = !this.stable && this.firstCritical !== undefined && now - this.firstCritical >= 20_000;
    if (this.held || invalid || graceExpired || !["normal", "warning", "critical"].includes(pressure)) {
      this.held = true;
      return "hold";
    }
    if (pressure === "critical") return "wait";
    this.validSince ??= now;
    this.stable = now - this.validSince >= 1_000;
    return this.stable ? "stable" : "wait";
  }
}

type Outcome = "completed" | "sent-read-timeout";

interface TeardownReceipt {
  generation: string;
  endpoint: string;
  groupExited: boolean;
  listenerClosed: boolean;
}

/** The adapter binds these operations to a child it owns, including its process birth identity. */
export interface OwnedWorker {
  readonly generation: string;
  readonly endpoint: string;
  readonly configuration: string;
  verifyReady(): Promise<void>;
  submitOnce(caseId: string): Promise<Outcome>;
  stopOwned(): Promise<TeardownReceipt>;
}

export interface AttemptJournal {
  /** Atomically reserve an unused identity within the existing deadline and budget. */
  reserve(caseId: string, generation: string): Promise<void>;
  /** Return only after the case outcome is durable. */
  record(caseId: string, generation: string, outcome: Outcome): Promise<void>;
}

/**
 * Serial control loop for an already-authorised batch. A generic transport error
 * after reservation leaves that attempt unresolved and stops the loop.
 */
export async function runOwnedCases(
  caseIds: readonly string[],
  configuration: string,
  startVerifiedWorker: () => Promise<OwnedWorker>,
  journal: AttemptJournal,
): Promise<void> {
  const plan = [...caseIds];
  if (!configuration || plan.some(id => !id) || new Set(plan).size !== plan.length) {
    throw new Error("Invalid batch identity");
  }

  const generations = new Set<string>();
  const endpoints = new Set<string>();
  let worker: OwnedWorker | undefined;

  async function retire(current: OwnedWorker): Promise<void> {
    worker = undefined; // A failed retirement must never be attempted twice.
    const { generation, endpoint } = current;
    const proof = await current.stopOwned();
    if (proof.generation !== generation || proof.endpoint !== endpoint ||
        proof.groupExited !== true || proof.listenerClosed !== true) {
      throw new Error("Owned worker teardown unverified");
    }
  }

  try {
    for (const id of plan) {
      if (!worker) {
        worker = await startVerifiedWorker();
        if (!worker.generation || !worker.endpoint || worker.configuration !== configuration ||
            generations.has(worker.generation) || endpoints.has(worker.endpoint)) {
          throw new Error("Worker identity or configuration mismatch");
        }
        generations.add(worker.generation);
        endpoints.add(worker.endpoint);
      }
      await worker.verifyReady();
      await journal.reserve(id, worker.generation);
      const outcome = await worker.submitOnce(id);
      if (outcome !== "completed" && outcome !== "sent-read-timeout") {
        throw new Error("Unrecognised transport outcome");
      }
      await journal.record(id, worker.generation, outcome);
      if (outcome === "sent-read-timeout") await retire(worker);
    }
  } catch (failure) {
    if (worker) {
      try {
        await retire(worker);
      } catch (cleanupFailure) {
        throw new AggregateError([failure, cleanupFailure], "Batch and owned-worker cleanup failed");
      }
    }
    throw failure;
  }
  if (worker) await retire(worker);
}
