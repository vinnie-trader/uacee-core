import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSyntheticDemoPackage } from './demo-synthetic-pair.js';
import { scoreExactFixture } from '../evaluation/exact-evaluator.js';
import { createSyntheticRequestDigest, runSyntheticPair } from '../evaluation/paired-evaluator.js';
import {
  manifestDigest, reportSyntheticMultiPair, type ComparisonManifest, type SyntheticExclusionReason,
} from '../evaluation/synthetic-multipair-proof.js';

const baseCommit = '4ce50982134299ef1091643dee7c596c563c0512';

export function createFireflyRehearsal() {
  const slots: ComparisonManifest['slots'][number][] = [];
  const evidence: { pairId: string; evidence: ReturnType<typeof runSyntheticPair> }[] = [];
  const receipts = new Map<string, string>();
  const exclusions = new Map<string, SyntheticExclusionReason>();

  for (let index = 1; index <= 29; index++) {
    const caseNumber = String(index).padStart(2, '0');
    const { request, syntheticPlan: plan, scriptedInputs } = createSyntheticDemoPackage('pass-pass', baseCommit);
    request.pairId = `FIREFLY-SYN-${caseNumber}`;
    request.fixture.fixtureId = request.pairId;
    request.fixture.oracle = {
      sourceRef: `synthetic-fixture:${request.pairId}/v1`,
      approvedBy: 'SYNTHETIC_PLACEHOLDER',
      approvalRef: 'FIREFLY_REHEARSAL_ONLY',
    };
    const from = scriptedInputs.from.evidence;
    const to = scriptedInputs.to.evidence;
    if (!from.ok || !to.ok) throw new Error('FIREFLY_SCRIPT_INVALID');
    const fixtureDigest = scoreExactFixture(request.fixture, from).fixtureDigest;
    if (!fixtureDigest) throw new Error('FIREFLY_FIXTURE_INVALID');
    request.fixtureDigest = fixtureDigest;
    request.from.runId = scriptedInputs.from.runId = `firefly-from-${caseNumber}`;
    request.to.runId = scriptedInputs.to.runId = `firefly-to-${caseNumber}`;
    plan.fixtureApprovalRef = plan.oracleApprovalRef = request.fixture.oracle.approvalRef;
    plan.requestDigest = plan.from.requestDigest = plan.to.requestDigest = createSyntheticRequestDigest(request);
    slots.push({ request, plan });

    if (index === 27) {
      exclusions.set(request.pairId, 'UNVERIFIED_INPUT');
      continue;
    }
    if (index === 28) continue;
    if (index === 29) {
      exclusions.set(request.pairId, 'AMBIGUOUS_ATTEMPT');
      continue;
    }
    const blockedCode = index === 25 ? 'IMAGE_BLOCKED' : index === 26 ? 'REQUEST_TIMEOUT' : null;
    from.text = index <= 15 || blockedCode !== null ? 'OK' : 'scripted mismatch';
    to.text = index <= 10 || (index >= 16 && index <= 19) ? 'OK' : 'scripted mismatch';
    if (blockedCode) {
      scriptedInputs.to.evidence = { ok: false, status: 'BLOCKED', code: blockedCode, elapsedMs: 0 };
    }
    const pair = runSyntheticPair(request, plan, scriptedInputs);
    if (pair.status !== (blockedCode ? 'INCOMPLETE' : 'COMPLETE')) throw new Error('FIREFLY_PAIR_INVALID');
    receipts.set(request.pairId, pair.pairDigest);
    evidence.push({ pairId: request.pairId, evidence: pair });
  }

  const manifest: ComparisonManifest = {
    schemaVersion: 'proof-1',
    comparisonId: 'FIREFLY-SYN-29',
    fixtureSetId: 'FIREFLY-REHEARSAL',
    fixtureSetRevision: 'v1',
    slots,
  };
  const manifestJson = JSON.stringify(manifest);
  return { manifestJson, pin: manifestDigest(manifestJson), evidence, receipts, exclusions };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const flags = { origin: 'SYNTHETIC_TEST', replacementReady: false } as const;
  if (process.argv.length !== 2) {
    console.log(JSON.stringify({ ...flags, ok: false, code: 'USAGE_INVALID' }));
    process.exitCode = 64;
  } else {
    try {
      const rehearsal = createFireflyRehearsal();
      const result = reportSyntheticMultiPair(
        rehearsal.manifestJson, rehearsal.pin, rehearsal.receipts, rehearsal.evidence, rehearsal.exclusions,
      );
      console.log(JSON.stringify(result));
      if (!result.ok) process.exitCode = 65;
    } catch {
      console.log(JSON.stringify({ ...flags, ok: false, code: 'FIREFLY_DEMO_FAILED' }));
      process.exitCode = 65;
    }
  }
}
