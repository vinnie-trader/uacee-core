import { createHash } from 'node:crypto';
import { verifySyntheticPairEvidence } from '../evaluation/paired-evaluator.js';
import type { createSyntheticDemoPackage } from './demo-synthetic-pair.js';

type Export = ReturnType<typeof createSyntheticDemoPackage>;

// These are the original export bytes, produced before this viewer was added.
const producer = 'a274811327e0cf32d6d06e5e518b7560646d092b';
const reviewedPairs = new Map([
  ['1681a508483f19f37f1d1fe808cbd2d05b783e485d4d74bf2ad8f6b36586905c', 'synthetic-demo-pass-fail'],
  ['2b44b471d4acaceb3fd10ebf8397f19d243a472a06be7ed48cf5f93b171f5c4c', 'synthetic-demo-timeout'],
]);

function savedArm(role: Export['evidence']['from']) {
  const evaluation = role.evaluation!;
  return {
    runId: role.runId,
    actual: evaluation.observedText,
    verdict: evaluation.verdict,
    reason: evaluation.reason,
    executionCode: evaluation.execution?.ok === false ? evaluation.execution.code : null,
  };
}

export function readSavedPair(bytes: Buffer) {
  const fileSha256 = createHash('sha256').update(bytes).digest('hex');
  const expectedId = reviewedPairs.get(fileSha256);
  if (!expectedId) return null;
  const { request, syntheticPlan, evidence }: Export = JSON.parse(bytes.toString('utf8'));
  if (request.codeCommit !== producer || request.pairId !== expectedId ||
      request.policy !== 'strict-exact-v1' || !verifySyntheticPairEvidence(evidence, request, syntheticPlan)) return null;
  return {
    fileSha256, producer: request.codeCommit, pairId: request.pairId, pairDigest: evidence.pairDigest,
    policy: request.policy, status: evidence.status, question: request.fixture.prompt,
    expected: request.fixture.expectedText, from: savedArm(evidence.from), to: savedArm(evidence.to),
  };
}
