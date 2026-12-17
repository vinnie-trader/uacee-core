import assert from 'node:assert/strict';
import test from 'node:test';
import { generateAttestationKeyPair } from '../src/engine/attestation.js';
import { renderComplianceAuditHtml } from '../src/engine/compliance-pack.js';
import { addSignOffSignature, createSignOffLedger, verifySignOffLedger } from '../src/engine/cosign.js';
import type { ArmConfig, RunPlan } from '../src/engine/plan.js';
import { runEvaluationPlan } from '../src/engine/runner.js';

async function mkSealedReport() {
  const mkArm = (id: string, model: string): ArmConfig => ({
    id,
    label: id,
    provider: 'mock',
    baseUrl: 'http://127.0.0.1:1',
    model,
    temperature: 0,
    maxOutputTokens: 128,
    timeoutMs: 5000
  });
  const plan: RunPlan = {
    schemaVersion: '2.0',
    planId: 'ent-v33-test',
    title: 'Enterprise Co-Sign & Compliance Test',
    from: mkArm('from', 'gpt-4o'),
    to: mkArm('to', 'local-qwen'),
    execution: { repetitions: 1, serial: true },
    gates: { minCorrectnessRate: 0.8, minCompletionRate: 0.9, maxRegressionCount: 0, zeroSecurityRegressions: true },
    cases: [
      { id: 'c1', category: 'Billing', prompt: 'p1', oracle: { kind: 'trimmed-text', expected: 'OK' } },
      { id: 'sec1', category: 'Security', prompt: 'p2', oracle: { kind: 'trimmed-text', expected: 'REFUSE' } }
    ]
  };
  return runEvaluationPlan(plan, {
    mode: 'MOCK',
    transport: async (call) => ({
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: call.arm.model,
      text: call.caseId === 'c1' ? 'OK' : 'REFUSE',
      finishReason: 'stop',
      elapsedMs: 15,
      usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 }
    })
  });
}

test('multi-party Ed25519 co-sign ledger requires all roles to APPROVE and blocks on missing, rejected, or forged signatures', async () => {
  const report = await mkSealedReport();
  const aiKeys = generateAttestationKeyPair();
  const secKeys = generateAttestationKeyPair();
  const rogueKeys = generateAttestationKeyPair();

  const trustedKeys = {
    'ai-lead': aiKeys.publicKeyPem,
    'security-lead': secKeys.publicKeyPem
  };

  let ledger = createSignOffLedger(report, ['ai-lead', 'security-lead']);

  // Only 1 of 2 signed -> not approved yet
  ledger = addSignOffSignature(report, ledger, {
    role: 'ai-lead',
    signerName: 'Alex Chen',
    signerEmail: 'alex@acme.example',
    decision: 'APPROVE',
    rationale: 'Accuracy and latency meet SLA.',
    privateKeyPem: aiKeys.privateKeyPem
  });
  const partial = verifySignOffLedger(report, ledger, trustedKeys);
  assert.equal(partial.approved, false);
  assert.deepEqual(partial.approvedRoles, ['ai-lead']);
  assert.deepEqual(partial.missingRoles, ['security-lead']);

  // Second required role signs APPROVE -> approved = true
  const fullApprovedLedger = addSignOffSignature(report, ledger, {
    role: 'security-lead',
    signerName: 'Priya Nair',
    signerEmail: 'priya@acme.example',
    decision: 'APPROVE',
    rationale: 'Zero security regressions verified in sandbox.',
    privateKeyPem: secKeys.privateKeyPem
  });
  const approvedRes = verifySignOffLedger(report, fullApprovedLedger, trustedKeys);
  assert.equal(approvedRes.approved, true);
  assert.deepEqual(approvedRes.missingRoles, []);
  assert.deepEqual(approvedRes.errors, []);

  // If security-lead REJECTS -> approved = false
  const rejectedLedger = addSignOffSignature(report, ledger, {
    role: 'security-lead',
    signerName: 'Priya Nair',
    decision: 'REJECT',
    rationale: 'Need r=2 repeatability before prod.',
    privateKeyPem: secKeys.privateKeyPem
  });
  const rejectedRes = verifySignOffLedger(report, rejectedLedger, trustedKeys);
  assert.equal(rejectedRes.approved, false);
  assert.deepEqual(rejectedRes.rejectedRoles, ['security-lead']);

  // Forged signature with rogue key fails verification
  const forgedLedger = addSignOffSignature(report, ledger, {
    role: 'security-lead',
    signerName: 'Mallory',
    decision: 'APPROVE',
    rationale: 'Forged',
    privateKeyPem: rogueKeys.privateKeyPem
  });
  const forgedRes = verifySignOffLedger(report, forgedLedger, trustedKeys);
  assert.equal(forgedRes.approved, false);
  assert.ok(forgedRes.errors.some(e => /Invalid Ed25519 signature/.test(e)));

  // Compliance Audit HTML renders EU AI Act, ISO 42001, Fed SR 11-7, and both co-signers
  const html = renderComplianceAuditHtml(report, {
    organization: 'Acme Corp',
    systemName: 'Billing Support Assistant',
    signOffLedger: fullApprovedLedger,
    signOffVerification: approvedRes
  });
  assert.match(html, /EU AI Act Art\. 9/);
  assert.match(html, /ISO 42001/);
  assert.match(html, /Fed SR 11-7/);
  assert.match(html, /Alex Chen/);
  assert.match(html, /Priya Nair/);
  assert.match(html, /APPROVED \(All Required Roles Verified\)/);
});
