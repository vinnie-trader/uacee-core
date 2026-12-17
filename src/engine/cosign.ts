import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { canonicalJson } from './plan.js';
import { verifyRunReportIntegrity, type SealedRunReport } from './runner.js';

export type SignOffDecision = 'APPROVE' | 'REJECT';

export type SignOffPayload = {
  schemaVersion: '1.0';
  algorithm: 'Ed25519';
  runId: string;
  planDigest: string;
  evidenceDigest: string;
  role: string;
  signerName: string;
  signerEmail?: string;
  keyId?: string;
  decision: SignOffDecision;
  rationale: string;
  signedAt: string;
};

export type SignOffEntry = SignOffPayload & {
  signature: string; // base64 Ed25519 signature over canonicalJson(SignOffPayload)
};

export type SignOffLedger = {
  schemaVersion: '1.0';
  runId: string;
  planDigest: string;
  evidenceDigest: string;
  requiredRoles: string[];
  signatures: SignOffEntry[];
};

export type SignOffVerificationResult = {
  approved: boolean;
  approvedRoles: string[];
  rejectedRoles: string[];
  missingRoles: string[];
  errors: string[];
};

function buildSignOffPayload(p: SignOffPayload): SignOffPayload {
  return {
    schemaVersion: p.schemaVersion,
    algorithm: p.algorithm,
    runId: p.runId,
    planDigest: p.planDigest,
    evidenceDigest: p.evidenceDigest,
    role: p.role,
    signerName: p.signerName,
    ...(p.signerEmail ? { signerEmail: p.signerEmail } : {}),
    ...(p.keyId ? { keyId: p.keyId } : {}),
    decision: p.decision,
    rationale: p.rationale,
    signedAt: p.signedAt
  };
}

export function createSignOffLedger(report: SealedRunReport, requiredRoles: string[]): SignOffLedger {
  if (!verifyRunReportIntegrity(report)) {
    throw new Error('Cannot create sign-off ledger: report failed SHA-256 integrity verification');
  }
  const cleanRoles = [...new Set(requiredRoles.map(r => r.trim()).filter(Boolean))];
  if (cleanRoles.length === 0) {
    throw new Error('Sign-off ledger requires at least one required role (e.g. ai-lead, security-lead)');
  }
  return {
    schemaVersion: '1.0',
    runId: report.runId,
    planDigest: report.planDigest,
    evidenceDigest: report.evidenceDigest,
    requiredRoles: cleanRoles,
    signatures: []
  };
}

/**
 * Cryptographically co-signs a sealed RunReport under a specific governance role (e.g. ai-lead, security-lead).
 */
export function addSignOffSignature(
  report: SealedRunReport,
  ledger: SignOffLedger,
  input: {
    role: string;
    signerName: string;
    signerEmail?: string;
    keyId?: string;
    decision: SignOffDecision;
    rationale: string;
    privateKeyPem: string;
    signedAt?: string;
  }
): SignOffLedger {
  if (!verifyRunReportIntegrity(report)) {
    throw new Error('Cannot co-sign: report failed SHA-256 integrity verification');
  }
  if (
    ledger.runId !== report.runId ||
    ledger.planDigest !== report.planDigest ||
    ledger.evidenceDigest !== report.evidenceDigest
  ) {
    throw new Error('Cannot co-sign: ledger digests do not match the sealed report');
  }

  const payload = buildSignOffPayload({
    schemaVersion: '1.0',
    algorithm: 'Ed25519',
    runId: report.runId,
    planDigest: report.planDigest,
    evidenceDigest: report.evidenceDigest,
    role: input.role.trim(),
    signerName: input.signerName.trim(),
    ...(input.signerEmail?.trim() ? { signerEmail: input.signerEmail.trim() } : {}),
    ...(input.keyId?.trim() ? { keyId: input.keyId.trim() } : {}),
    decision: input.decision,
    rationale: input.rationale.trim(),
    signedAt: input.signedAt ?? new Date().toISOString()
  });

  const privKey = createPrivateKey(input.privateKeyPem);
  const sig = sign(null, Buffer.from(canonicalJson(payload), 'utf8'), privKey).toString('base64');
  const entry: SignOffEntry = { ...payload, signature: sig };

  // Replace any prior signature for the same role so each role has one authoritative latest decision
  const filtered = ledger.signatures.filter(s => s.role !== entry.role);
  return {
    ...ledger,
    signatures: [...filtered, entry]
  };
}

/**
 * Verifies a multi-party sign-off ledger against a sealed report and trusted public keys per role.
 * Approved ONLY if report integrity holds, all requiredRoles have valid Ed25519 APPROVE signatures,
 * and zero roles issued a REJECT.
 */
export function verifySignOffLedger(
  report: SealedRunReport,
  ledger: SignOffLedger,
  trustedPublicKeysByRole: Record<string, string>
): SignOffVerificationResult {
  const errors: string[] = [];
  const approvedRoles = new Set<string>();
  const rejectedRoles = new Set<string>();

  if (!verifyRunReportIntegrity(report)) {
    return {
      approved: false,
      approvedRoles: [],
      rejectedRoles: [],
      missingRoles: [...ledger.requiredRoles],
      errors: ['Report failed internal SHA-256 evidenceDigest verification']
    };
  }

  if (
    ledger.runId !== report.runId ||
    ledger.planDigest !== report.planDigest ||
    ledger.evidenceDigest !== report.evidenceDigest
  ) {
    return {
      approved: false,
      approvedRoles: [],
      rejectedRoles: [],
      missingRoles: [...ledger.requiredRoles],
      errors: ['Sign-off ledger runId/planDigest/evidenceDigest does not match report']
    };
  }

  for (const entry of ledger.signatures) {
    const pubPem = trustedPublicKeysByRole[entry.role];
    if (!pubPem) {
      errors.push(`No trusted public key configured for role "${entry.role}"`);
      continue;
    }
    if (
      entry.runId !== report.runId ||
      entry.planDigest !== report.planDigest ||
      entry.evidenceDigest !== report.evidenceDigest
    ) {
      errors.push(`Signature for role "${entry.role}" targets a different report digest`);
      continue;
    }
    try {
      const payload = buildSignOffPayload(entry);
      const pubKey = createPublicKey(pubPem);
      const ok = verify(
        null,
        Buffer.from(canonicalJson(payload), 'utf8'),
        pubKey,
        Buffer.from(entry.signature, 'base64')
      );
      if (!ok) {
        errors.push(`Invalid Ed25519 signature for role "${entry.role}" (${entry.signerName})`);
        continue;
      }
      if (entry.decision === 'APPROVE') {
        approvedRoles.add(entry.role);
      } else {
        rejectedRoles.add(entry.role);
      }
    } catch (err) {
      errors.push(
        `Verification error for role "${entry.role}": ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const missingRoles = ledger.requiredRoles.filter(r => !approvedRoles.has(r) && !rejectedRoles.has(r));
  const approved =
    errors.length === 0 &&
    rejectedRoles.size === 0 &&
    missingRoles.length === 0 &&
    ledger.requiredRoles.length > 0;

  return {
    approved,
    approvedRoles: [...approvedRoles],
    rejectedRoles: [...rejectedRoles],
    missingRoles,
    errors
  };
}
