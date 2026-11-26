/** AS-001: fixed scripted examples, never live inference or scientific performance evidence. */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scoreExactFixture, type ExactFixture } from '../evaluation/exact-evaluator.js';
import {
  createSyntheticRequestDigest, runSyntheticPair, verifyPairedEvidenceDigest,
  verifySyntheticPairEvidence, type ApprovedSyntheticPlan, type SyntheticPairRequest,
  type SyntheticScriptedEvidence
} from '../evaluation/paired-evaluator.js';
import type { InferenceEvidence } from '../adapters/lmstudio-smoke.js';

export const syntheticScenarios = [
  'pass-pass', 'pass-fail', 'timeout', 'integrity-stop', 'authority-stop',
  'expired-plan', 'model-mismatch'
] as const;
export type SyntheticScenario = typeof syntheticScenarios[number];

const usage = 'demo:paired <scenario> --code-commit <40 lowercase hex characters>';

/** The commit and all approval/runtime fields are declarations, not authenticated facts. */
export function createSyntheticDemoPackage(scenario: SyntheticScenario, codeCommit: string) {
  if (!syntheticScenarios.includes(scenario) || !/^[0-9a-f]{40}$/.test(codeCommit)) {
    throw new Error('DEMO_ARGUMENT_INVALID');
  }
  const fixture: ExactFixture = {
    schemaVersion: '1.0', fixtureId: 'SYN-PAIR-001', fixtureVersion: 'v1', taskType: 'exact-text',
    prompt: 'Reply with exactly OK', expectedText: 'OK',
    oracle: { sourceRef: 'synthetic-fixture:SYN-PAIR-001/v1', approvedBy: 'founder',
      approvalRef: 'SCRUM-40/comment/10039' }
  };
  const blocked: InferenceEvidence = { ok: false, status: 'BLOCKED', code: 'REQUEST_TIMEOUT', elapsedMs: 0 };
  const role = (side: 'FROM' | 'TO') => ({
    role: side, runId: `synthetic-${side.toLowerCase()}-${scenario}`, modelId: 'SCRIPTED_NO_MODEL',
    endpoint: 'http://127.0.0.1:1234/', temperature: 0 as const, timeoutMs: 60000, maxOutputTokens: 256
  });
  const request: SyntheticPairRequest = {
    schemaVersion: '1.0', pairId: `synthetic-demo-${scenario}`, codeCommit, fixture,
    fixtureDigest: scoreExactFixture(fixture, blocked).fixtureDigest!, policy: 'strict-exact-v1',
    asOf: '2026-11-24T12:00:00.000Z', from: role('FROM'), to: role('TO')
  };
  const requestDigest = createSyntheticRequestDigest(request);
  const syntheticPlan: ApprovedSyntheticPlan = {
    schemaVersion: '1.0', origin: 'SYNTHETIC_TEST', requestDigest,
    fixtureApprovalRef: fixture.oracle.approvalRef, oracleApprovalRef: fixture.oracle.approvalRef,
    reviewer: 'SYNTHETIC_PLAN_PLACEHOLDER_NOT_AUTHORITY',
    validFrom: '2026-11-24T00:00:00.000Z',
    expiresAt: scenario === 'expired-plan' ? request.asOf : '2026-11-25T00:00:00.000Z',
    from: { role: 'FROM', permission: 'RUN_SYNTHETIC', requestDigest },
    to: { role: 'TO', permission: 'RUN_SYNTHETIC', requestDigest }
  };
  const success = (text: string): InferenceEvidence => ({
    ok: true, status: 'SMOKE_COMPLETED_NOT_EVALUATED', modelRequested: 'SCRIPTED_NO_MODEL',
    modelReturned: 'SCRIPTED_NO_MODEL', finishReason: 'stop', text, elapsedMs: 0, usage: {}
  });
  const scriptedInputs: SyntheticScriptedEvidence = {
    from: { runId: request.from.runId, evidence: scenario === 'timeout' ? blocked : success('OK') },
    to: { runId: request.to.runId, evidence: success(scenario === 'pass-fail' ? 'OK\n' : 'OK') },
    interRoleGate: scenario === 'integrity-stop' ? 'INTEGRITY_STOP' :
      scenario === 'authority-stop' ? 'AUTHORITY_STOP' : 'CONTINUE'
  };
  if (scenario === 'model-mismatch' && scriptedInputs.to.evidence.ok) {
    scriptedInputs.to.evidence.modelReturned = 'SCRIPTED_DIFFERENT_MODEL';
  }
  const evidence = runSyntheticPair(request, syntheticPlan, scriptedInputs);
  // Exercise the storage/read boundary, not just the in-memory object.
  const readback: unknown = JSON.parse(JSON.stringify(evidence));
  const pairChecksumValid = verifyPairedEvidenceDigest(readback);
  const pinnedReadbackValid = verifySyntheticPairEvidence(readback, request, syntheticPlan);
  if (!pairChecksumValid || pinnedReadbackValid !== (evidence.status !== 'REJECTED')) {
    throw new Error('DEMO_READBACK_FAILED');
  }
  return {
    schemaVersion: '1.0', kind: 'SYNTHETIC_PAIR_DEMONSTRATION', origin: 'SYNTHETIC_TEST',
    executionMode: 'SCRIPTED_NO_MODEL', liveModelExecuted: false, scientificallyValidated: false,
    replacementReady: false,
    notice: 'SYNTHETIC ONLY: scripted outcomes; no model execution, measured performance, authenticated authority or replacement decision.',
    metadataTrust: 'CALLER_DECLARED_UNAUTHENTICATED', timeMeaning: 'FIXED_SYNTHETIC_AS_OF',
    metricMeaning: 'SCRIPTED_NOT_MEASURED', scenario, request, syntheticPlan, scriptedInputs, evidence,
    checks: { pairChecksumValid, pinnedReadbackValid }
  } as const;
}

function main(args: string[]): void {
  const [scenario, flag, commit, ...extra] = args;
  if (!syntheticScenarios.includes(scenario as SyntheticScenario) || flag !== '--code-commit' ||
      !commit || !/^[0-9a-f]{40}$/.test(commit) || extra.length) {
    console.error(JSON.stringify({ kind: 'SYNTHETIC_DEMO_ERROR', origin: 'SYNTHETIC_TEST',
      replacementReady: false, code: 'USAGE_INVALID', usage, scenarios: syntheticScenarios }));
    process.exitCode = 64;
    return;
  }
  try {
    console.log(JSON.stringify(createSyntheticDemoPackage(scenario as SyntheticScenario, commit), null, 2));
  } catch {
    console.error(JSON.stringify({ kind: 'SYNTHETIC_DEMO_ERROR', origin: 'SYNTHETIC_TEST',
      replacementReady: false, code: 'DEMO_FAILED' }));
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2));
}
