import assert from "node:assert/strict";
import test from "node:test";
import { runOwnedCases, StartupPressureGate, type OwnedWorker, type AttemptJournal } from "../src/evaluation/owned-worker-policy.js";

test("each healthy startup needs valid samples a second apart", () => {
  for (const start of [0, 10_000]) {
    const gate = new StartupPressureGate(start);
    assert.equal(gate.observe(start, "normal"), "wait");
    assert.equal(gate.observe(start + 999, "normal"), "wait");
    assert.equal(gate.observe(start + 1_000, "warning"), "stable");
  }
});

test("a load spike resets qualifying samples but never extends the first spike window", () => {
  const gate = new StartupPressureGate(0);
  assert.equal(gate.observe(100, "critical"), "wait");
  assert.equal(gate.observe(500, "warning"), "wait");
  assert.equal(gate.observe(1_200, "critical"), "wait");
  assert.equal(gate.observe(1_300, "normal"), "wait");
  assert.equal(gate.observe(2_299, "warning"), "wait");
  assert.equal(gate.observe(2_300, "warning"), "stable");
  assert.equal(gate.observe(19_900, "critical"), "wait");
  assert.equal(gate.observe(20_100, "normal"), "hold");
  assert.equal(gate.observe(22_000, "normal"), "hold");
});

test("sustained critical, unreadable samples, clock drift and the overall deadline hold", () => {
  const gate = new StartupPressureGate(0);
  assert.equal(gate.observe(2_000, "critical"), "wait");
  assert.equal(gate.observe(21_999, "critical"), "wait");
  assert.equal(gate.observe(22_000, "critical"), "hold");
  assert.equal(new StartupPressureGate(0).observe(20, "unknown"), "hold");
  assert.equal(new StartupPressureGate(0).observe(60_000, "normal"), "hold");
  assert.equal(new StartupPressureGate(5).observe(4, "normal"), "hold");
  assert.equal(new StartupPressureGate(0).observe(NaN, "warning"), "hold");
});

function fixture(outcomes: Record<string, "completed" | "sent-read-timeout">) {
  const events: string[] = [];
  let count = 0;
  const start = async (): Promise<OwnedWorker> => {
    const generation = String(++count);
    const endpoint = "synthetic-" + generation;
    events.push("start " + generation);
    return {
      generation, endpoint, configuration: "fixture",
      async verifyReady() { events.push("ready " + generation); },
      async submitOnce(id) {
        events.push("send " + id);
        return outcomes[id] ?? "completed";
      },
      async stopOwned() {
        events.push("close " + generation);
        return { generation, endpoint, groupExited: true, listenerClosed: true };
      },
    };
  };
  const journal: AttemptJournal = {
    async reserve(id) { events.push("reserve " + id); },
    async record(id, generation, outcome) { events.push([id, generation, outcome].join(" ")); },
  };
  return { start, journal, events };
}

test("two adjacent sent read timeouts are recorded before teardown and later work proceeds once", async () => {
  const f = fixture({ b: "sent-read-timeout", c: "sent-read-timeout" });
  await runOwnedCases(["a", "b", "c", "d"], "fixture", f.start, f.journal);
  assert.deepEqual(f.events, [
    "start 1", "ready 1", "reserve a", "send a", "a 1 completed",
    "ready 1", "reserve b", "send b", "b 1 sent-read-timeout", "close 1",
    "start 2", "ready 2", "reserve c", "send c", "c 2 sent-read-timeout", "close 2",
    "start 3", "ready 3", "reserve d", "send d", "d 3 completed", "close 3",
  ]);
});

test("incomplete or unrelated teardown evidence blocks the next reservation", async () => {
  for (const mismatch of [{ groupExited: false }, { listenerClosed: false }, { generation: "other" }, { endpoint: "other" }]) {
    const f = fixture({ a: "sent-read-timeout" });
    const start = async () => {
      const w = await f.start();
      const close = w.stopOwned;
      w.stopOwned = async () => ({ ...await close(), ...mismatch });
      return w;
    };
    await assert.rejects(runOwnedCases(["a", "b"], "fixture", start, f.journal), /teardown unverified/);
    assert.ok(f.events.includes("a 1 sent-read-timeout"));
    assert.equal(f.events.filter(e => e.startsWith("close ")).length, 1);
    assert.ok(!f.events.includes("reserve b"));
  }
});

test("a replacement must pass identity, configuration and readiness checks", async () => {
  for (const change of [{ configuration: "drift" }, { generation: "1" }, { endpoint: "synthetic-1" },
    { verifyReady: async () => { throw new Error("slot busy"); } }]) {
    const f = fixture({ a: "sent-read-timeout" });
    const start = async () => {
      const w = await f.start();
      return w.generation === "2" ? { ...w, ...change } : w;
    };
    await assert.rejects(runOwnedCases(["a", "b"], "fixture", start, f.journal), error => {
      if ("generation" in change || "endpoint" in change) {
        assert.ok(error instanceof AggregateError);
        assert.match(error.errors[0].message, /mismatch/);
        assert.match(error.errors[1].message, /teardown unverified/);
      } else {
        assert.ok(error instanceof Error);
        assert.match(error.message, /mismatch|busy/);
      }
      return true;
    });
    assert.ok(!f.events.includes("reserve b"));
  }
});

test("reservation, transport and persistence failures never cause an automatic retry", async () => {
  for (const failure of ["reserve", "submit", "record"]) {
    const f = fixture({});
    const fail = async (): Promise<never> => { throw new Error(failure); };
    if (failure === "reserve") f.journal.reserve = fail;
    if (failure === "record") f.journal.record = fail;
    const start = async () => {
      const w = await f.start();
      if (failure === "submit") w.submitOnce = fail;
      return w;
    };
    await assert.rejects(runOwnedCases(["a", "b"], "fixture", start, f.journal), new RegExp(failure));
    assert.ok(!f.events.includes("reserve b"));
    assert.equal(f.events.filter(e => e.startsWith("start ")).length, 1);
    if (failure === "reserve") assert.ok(!f.events.includes("send a"));
  }
});

test("duplicate case IDs are rejected before acquiring a worker", async () => {
  const f = fixture({});
  await assert.rejects(runOwnedCases(["a", "a"], "fixture", f.start, f.journal), /batch identity/);
  assert.deepEqual(f.events, []);
});
