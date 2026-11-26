import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSyntheticDemoPackage, syntheticScenarios } from '../src/cli/demo-synthetic-pair.js';
import {
  createSyntheticRequestDigest, runSyntheticPair,
  verifyPairedEvidenceDigest, verifySyntheticPairEvidence, type PairedEvidence
} from '../src/evaluation/paired-evaluator.js';

const commit = 'aeafff0f1c182031d67af48e6c4023fec4427878';
const demo = () => structuredClone(createSyntheticDemoPackage('pass-pass', commit));
type Demo = ReturnType<typeof demo>;
const inject = (target: object, masked: boolean) => {
  Object.assign(target, { '': 'PRIVATE_EMPTY_VALUE' });
  if (masked) Object.assign(target, { PRIVATE_UNKNOWN: 'PRIVATE_VALUE' });
};
const bind = (p: Demo) => {
  const digest = createSyntheticRequestDigest(p.request);
  p.syntheticPlan.requestDigest = digest;
  p.syntheticPlan.from.requestDigest = digest;
  p.syntheticPlan.to.requestDigest = digest;
};
const canonical = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const obj = value as Record<string, unknown>;
  return '{' + Object.keys(obj).sort().map(k => JSON.stringify(k) + ':' + canonical(obj[k])).join(',') + '}';
};
// Independent output projection: defeat checksum-only rejection in role tests.
const rehash = (e: PairedEvidence) => {
  const { pairDigest: _ignored, ...fields } = e;
  const projected: unknown = JSON.parse(JSON.stringify(fields, (key, value: unknown) => {
    if (key !== 'usage') return value;
    const usage = value as Record<string, unknown>;
    return { promptTokens: usage.promptTokens ?? null,
      completionTokens: usage.completionTokens ?? null, totalTokens: usage.totalTokens ?? null };
  }));
  e.pairDigest = 'sha256:' + createHash('sha256').update(canonical(projected)).digest('hex');
};

test('R01 admission rejects empty unknown keys and keys masked behind them at every shared-validator boundary', () => {
  const targets: Array<[string, (p: Demo) => object]> = [
    ['request', p => p.request], ['fixture', p => p.request.fixture],
    ['oracle', p => p.request.fixture.oracle], ['FROM config', p => p.request.from],
    ['TO config', p => p.request.to], ['plan', p => p.syntheticPlan],
    ['FROM permission', p => p.syntheticPlan.from], ['TO permission', p => p.syntheticPlan.to],
    ['script envelope', p => p.scriptedInputs]
  ];
  for (const masked of [false, true]) for (const [label, target] of targets) {
    const p = demo(); inject(target(p), masked); bind(p);
    const e = runSyntheticPair(p.request, p.syntheticPlan, p.scriptedInputs);
    assert.equal(e.status, 'REJECTED', label);
    assert.equal(e.findings[0].code, 'UNKNOWN_FIELD', label);
    assert.deepEqual(e.trace, ['RECEIVED']);
    assert.equal(e.from.status, 'NOT_RUN'); assert.equal(e.to.status, 'NOT_RUN');
    assert.equal(JSON.stringify(e).includes('PRIVATE'), false);
    assert.ok(verifyPairedEvidenceDigest(e));
    assert.equal(verifySyntheticPairEvidence(e, p.request, p.syntheticPlan), false);
  }
});

test('R01 role consumption rejects empty and masked keys while retaining earlier valid evidence and stop behaviour', () => {
  for (const masked of [false, true]) for (const side of ['from', 'to'] as const) {
    for (const level of ['script', 'evidence'] as const) {
      const p = demo();
      inject(level === 'script' ? p.scriptedInputs[side] : p.scriptedInputs[side].evidence, masked);
      const e = runSyntheticPair(p.request, p.syntheticPlan, p.scriptedInputs);
      assert.equal(e.status, 'INCOMPLETE'); assert.equal(e[side].status, 'REJECTED');
      assert.equal(e[side].findings[0].code, 'UNKNOWN_FIELD');
      assert.equal(e[side].scriptedEvidence, null);
      assert.equal(e.to.status, side === 'from' ? 'NOT_RUN' : 'REJECTED');
      if (side === 'to') assert.deepEqual(e.from, p.evidence.from);
      assert.equal(JSON.stringify(e).includes('PRIVATE'), false);
      assert.ok(verifyPairedEvidenceDigest(e));
      assert.ok(verifySyntheticPairEvidence(e, p.request, p.syntheticPlan));
      if (side === 'to') for (const gate of ['INTEGRITY_STOP', 'AUTHORITY_STOP'] as const) {
        const stopped = runSyntheticPair(p.request, p.syntheticPlan, { ...p.scriptedInputs, interRoleGate: gate });
        assert.deepEqual(stopped.from, p.evidence.from); assert.equal(stopped.to.status, 'NOT_RUN');
        assert.ok(verifySyntheticPairEvidence(stopped, p.request, p.syntheticPlan));
      }
    }
  }
});

test('R01 output checksum and pinned readback reject empty and masked fields, including recomputed role hashes', () => {
  for (const masked of [false, true]) for (const target of ['pair', 'from', 'to'] as const) {
    const p = demo(); const e = structuredClone(p.evidence);
    inject(target === 'pair' ? e : e[target], masked);
    assert.equal(verifyPairedEvidenceDigest(e), false);
    assert.equal(verifySyntheticPairEvidence(e, p.request, p.syntheticPlan), false);
    if (target !== 'pair') {
      rehash(e);
      assert.equal(verifyPairedEvidenceDigest(e), false);
      assert.equal(verifySyntheticPairEvidence(e, p.request, p.syntheticPlan), false);
    }
  }
});

test('R01 pinned readback rejects empty and masked fields in otherwise valid pinned requests and plans', () => {
  for (const masked of [false, true]) for (const where of ['request', 'plan'] as const) {
    const p = demo(); inject(where === 'request' ? p.request : p.syntheticPlan, masked);
    // These top-level extras are outside the existing request digest projection.
    // The original evidence checksum remains valid: schema rejection must do the work.
    assert.ok(verifyPairedEvidenceDigest(p.evidence));
    assert.equal(verifySyntheticPairEvidence(p.evidence, p.request, p.syntheticPlan), false);
  }
});

test('R01 valid controls retain all seven outcomes and synthetic boundaries', () => {
  const expected = ['COMPLETE', 'COMPLETE', 'INCOMPLETE', 'INCOMPLETE', 'INCOMPLETE', 'REJECTED', 'INCOMPLETE'];
  for (const [i, scenario] of syntheticScenarios.entries()) {
    const p = createSyntheticDemoPackage(scenario, commit);
    assert.equal(p.evidence.status, expected[i]); assert.equal(p.replacementReady, false);
    assert.equal(p.evidence.replacementReady, false); assert.equal(p.liveModelExecuted, false);
    assert.ok(verifyPairedEvidenceDigest(p.evidence));
    assert.equal(verifySyntheticPairEvidence(p.evidence, p.request, p.syntheticPlan), scenario !== 'expired-plan');
  }
});
