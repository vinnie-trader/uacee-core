import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { invokeOpenAiCompatible } from '../src/engine/adapter.js';
import {
  generateAttestationKeyPair,
  signRunReport,
  verifyRunReportAttestation
} from '../src/engine/attestation.js';
import { loadVerifiedDashboardRuns } from '../src/engine/dashboard-loader.js';
import { digestObject, type ArmConfig, type RunPlan } from '../src/engine/plan.js';
import {
  checkRemoteOperatorPolicy,
  validateRemoteOperatorPolicy,
  type RemoteOperatorPolicy
} from '../src/engine/policy.js';
import { runEvaluationPlan, type SealedRunReport } from '../src/engine/runner.js';

function makeSamplePlan(): RunPlan {
  const mkArm = (id: string, model: string): ArmConfig => ({
    id,
    label: id.toUpperCase(),
    provider: 'mock',
    baseUrl: 'http://127.0.0.1:1',
    model,
    temperature: 0,
    maxOutputTokens: 128,
    timeoutMs: 5000
  });
  return {
    schemaVersion: '2.0',
    planId: 'v3c-trust-plan',
    title: 'v3.0-C Trust Verification Plan',
    from: mkArm('from', 'baseline-v1'),
    to: mkArm('to', 'candidate-v2'),
    execution: { repetitions: 1, serial: true },
    gates: { minCorrectnessRate: 0.8, minCompletionRate: 0.9, maxRegressionCount: 0 },
    cases: [
      {
        id: 'c1',
        category: 'General',
        prompt: 'Say OK',
        oracle: { kind: 'trimmed-text', expected: 'OK' }
      }
    ]
  };
}

async function createSealedReport(): Promise<SealedRunReport> {
  const plan = makeSamplePlan();
  return runEvaluationPlan(plan, {
    mode: 'MOCK',
    transport: async (call) => ({
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: call.arm.model,
      text: 'OK',
      finishReason: 'stop',
      elapsedMs: 12,
      usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 }
    })
  });
}

test('operator remote policy validates schema strictly and enforces origin + apiKeyEnv bindings', async () => {
  const bad = validateRemoteOperatorPolicy({
    schemaVersion: '1.0',
    allowedOrigins: {
      'http://api.example.com': { allowedApiKeyEnvs: ['K'] },
      'https://api.example.com/v1': { allowedApiKeyEnvs: ['K'] }
    }
  });
  assert.equal(bad.valid, false);

  const parsed = validateRemoteOperatorPolicy({
    schemaVersion: '1.0',
    allowedOrigins: {
      'https://api.openai.com': { allowedApiKeyEnvs: ['OPENAI_API_KEY'] }
    }
  });
  assert.equal(parsed.valid, true);
  const policy: RemoteOperatorPolicy = parsed.policy;

  const allowedArm: ArmConfig = {
    id: 'to',
    label: 'OpenAI',
    provider: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKeyEnv: 'OPENAI_API_KEY',
    allowRemote: true,
    temperature: 0,
    maxOutputTokens: 128,
    timeoutMs: 5000
  };
  assert.equal(checkRemoteOperatorPolicy(allowedArm, policy).allowed, true);

  // Disallowed origin even with allowRemote: true in plan JSON -> blocked before network
  const rogueOriginArm: ArmConfig = {
    ...allowedArm,
    baseUrl: 'https://evil.example.com/v1'
  };
  const rogueRes = await invokeOpenAiCompatible({
    arm: rogueOriginArm,
    caseId: 'c1',
    repeat: 1,
    prompt: 'hi',
    remotePolicy: policy
  });
  assert.equal(rogueRes.ok, false);
  assert.equal(rogueRes.code, 'REMOTE_NOT_ALLOWED');
  assert.match(rogueRes.message, /not in operator policy/);

  // Allowed origin but unauthorized apiKeyEnv (credential exfiltration attempt) -> blocked before network
  const wrongKeyArm: ArmConfig = {
    ...allowedArm,
    apiKeyEnv: 'AWS_SECRET_ACCESS_KEY'
  };
  const wrongKeyRes = await invokeOpenAiCompatible({
    arm: wrongKeyArm,
    caseId: 'c1',
    repeat: 1,
    prompt: 'hi',
    remotePolicy: policy
  });
  assert.equal(wrongKeyRes.ok, false);
  assert.equal(wrongKeyRes.code, 'REMOTE_NOT_ALLOWED');
  assert.match(wrongKeyRes.message, /not authorized for origin/);

  // requireRemotePolicy without a policy blocks remote endpoints fail-closed, but still permits loopback
  const reqFail = await invokeOpenAiCompatible({
    arm: allowedArm,
    caseId: 'c1',
    repeat: 1,
    prompt: 'hi',
    requireRemotePolicy: true
  });
  assert.equal(reqFail.ok, false);
  assert.equal(reqFail.code, 'REMOTE_NOT_ALLOWED');
  assert.equal(
    checkRemoteOperatorPolicy({ ...allowedArm, baseUrl: 'http://127.0.0.1:11434/v1' }, undefined, true).allowed,
    true
  );
});

test('Ed25519 detached attestation signs, verifies, and rejects tampered reports or wrong keys', async () => {
  const report = await createSealedReport();
  const keysA = generateAttestationKeyPair();
  const keysB = generateAttestationKeyPair();

  const att = signRunReport(report, keysA.privateKeyPem, { keyId: 'ops-key-1' });
  assert.equal(att.algorithm, 'Ed25519');
  assert.equal(att.keyId, 'ops-key-1');
  assert.equal(verifyRunReportAttestation(report, att, keysA.publicKeyPem).valid, true);

  // Wrong public key fails
  const wrongKey = verifyRunReportAttestation(report, att, keysB.publicKeyPem);
  assert.equal(wrongKey.valid, false);

  // Tampering with report decision AND recomputing SHA-256 still fails Ed25519 verification
  const { evidenceDigest: _old, ...body } = report;
  const forgedBody = { ...body, summary: { ...body.summary, decision: 'NO_GO' as const } };
  const forgedReport: SealedRunReport = { ...forgedBody, evidenceDigest: digestObject(forgedBody) };
  const forgedCheck = verifyRunReportAttestation(forgedReport, att, keysA.publicKeyPem);
  assert.equal(forgedCheck.valid, false);

  // Refuses to sign a report whose internal evidenceDigest is invalid
  const corrupted: SealedRunReport = { ...report, title: 'Mutated' };
  assert.throws(() => signRunReport(corrupted, keysA.privateKeyPem), /integrity check failed/);
});

test('loadVerifiedDashboardRuns enforces evidenceDigest and optional Ed25519 attestation, rejecting tampered runs', async () => {
  const root = mkdtempSync(join(tmpdir(), 'uacee-dash-v3c-'));
  try {
    const keys = generateAttestationKeyPair();
    const otherKeys = generateAttestationKeyPair();

    const validReport = await createSealedReport();
    const validAtt = signRunReport(validReport, keys.privateKeyPem, { keyId: 'ci-1' });

    // 1. Valid signed run
    const dirValid = join(root, 'run-valid');
    mkdirSync(dirValid, { recursive: true });
    writeFileSync(join(dirValid, 'run-report.json'), JSON.stringify(validReport, null, 2));
    writeFileSync(join(dirValid, 'run-report.sig.json'), JSON.stringify(validAtt, null, 2));

    // 2. Tampered report (stale digest)
    const dirTampered = join(root, 'run-tampered');
    mkdirSync(dirTampered, { recursive: true });
    const tampered = { ...validReport, summary: { ...validReport.summary, decision: 'NO_GO' } };
    writeFileSync(join(dirTampered, 'run-report.json'), JSON.stringify(tampered, null, 2));

    // 3. Unsigned valid-digest run
    const dirUnsigned = join(root, 'run-unsigned');
    mkdirSync(dirUnsigned, { recursive: true });
    writeFileSync(join(dirUnsigned, 'run-report.json'), JSON.stringify(validReport, null, 2));

    // 4. Signed with untrusted key
    const dirWrongSig = join(root, 'run-wrong-sig');
    mkdirSync(dirWrongSig, { recursive: true });
    const wrongAtt = signRunReport(validReport, otherKeys.privateKeyPem);
    writeFileSync(join(dirWrongSig, 'run-report.json'), JSON.stringify(validReport, null, 2));
    writeFileSync(join(dirWrongSig, 'run-report.sig.json'), JSON.stringify(wrongAtt, null, 2));

    // Digest-only mode (no publicKeyPem): accepts valid, unsigned, wrong-sig (all have valid SHA-256), rejects tampered
    const digestOnly = loadVerifiedDashboardRuns(root, { outDir: root, includeMock: true });
    assert.equal(digestOnly.inputs.length, 3);
    assert.equal(digestOnly.rejected.length, 1);
    assert.match(digestOnly.rejected[0].reason, /evidenceDigest/);

    // Signed-attestation mode (with publicKeyPem): accepts ONLY dirValid, rejects tampered, unsigned, and wrong-sig
    const signedOnly = loadVerifiedDashboardRuns(root, {
      outDir: root,
      includeMock: true,
      publicKeyPem: keys.publicKeyPem
    });
    assert.equal(signedOnly.inputs.length, 1);
    assert.equal(signedOnly.rejected.length, 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
