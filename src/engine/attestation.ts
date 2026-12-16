import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { canonicalJson } from './plan.js';
import { verifyRunReportIntegrity, type SealedRunReport } from './runner.js';

export type AttestationPayload = {
  schemaVersion: '1.0';
  algorithm: 'Ed25519';
  keyId?: string;
  runId: string;
  planDigest: string;
  evidenceDigest: string;
  signedAt: string;
};

export type RunReportAttestation = AttestationPayload & {
  signature: string; // base64-encoded Ed25519 signature over canonicalJson(AttestationPayload)
};

export type AttestationVerificationResult =
  | { valid: true }
  | { valid: false; reason: string };

export function generateAttestationKeyPair(): { publicKeyPem: string; privateKeyPem: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  };
}

function buildPayload(att: AttestationPayload): AttestationPayload {
  return {
    schemaVersion: att.schemaVersion,
    algorithm: att.algorithm,
    ...(att.keyId !== undefined ? { keyId: att.keyId } : {}),
    runId: att.runId,
    planDigest: att.planDigest,
    evidenceDigest: att.evidenceDigest,
    signedAt: att.signedAt
  };
}

/**
 * Produces a detached Ed25519 cryptographic attestation for a sealed RunReport.
 * Refuses to sign if the report's internal evidenceDigest integrity check fails.
 */
export function signRunReport(
  report: SealedRunReport,
  privateKeyPem: string,
  options?: { keyId?: string; signedAt?: string }
): RunReportAttestation {
  if (!verifyRunReportIntegrity(report)) {
    throw new Error('Cannot sign run report: internal evidenceDigest integrity check failed');
  }
  const payload = buildPayload({
    schemaVersion: '1.0',
    algorithm: 'Ed25519',
    ...(options?.keyId ? { keyId: options.keyId } : {}),
    runId: report.runId,
    planDigest: report.planDigest,
    evidenceDigest: report.evidenceDigest,
    signedAt: options?.signedAt ?? new Date().toISOString()
  });

  const keyObj = createPrivateKey(privateKeyPem);
  const sigBytes = sign(null, Buffer.from(canonicalJson(payload), 'utf8'), keyObj);
  return {
    ...payload,
    signature: sigBytes.toString('base64')
  };
}

/**
 * Verifies both the sealed report's internal evidenceDigest and its detached Ed25519 attestation.
 */
export function verifyRunReportAttestation(
  report: SealedRunReport,
  attestation: unknown,
  publicKeyPem: string
): AttestationVerificationResult {
  if (!verifyRunReportIntegrity(report)) {
    return { valid: false, reason: 'Report evidenceDigest integrity check failed' };
  }
  if (!attestation || typeof attestation !== 'object' || Array.isArray(attestation)) {
    return { valid: false, reason: 'Attestation must be a JSON object' };
  }
  const att = attestation as Partial<RunReportAttestation>;
  if (att.schemaVersion !== '1.0' || att.algorithm !== 'Ed25519') {
    return { valid: false, reason: 'Unsupported attestation schemaVersion or algorithm' };
  }
  if (typeof att.signature !== 'string' || att.signature.length === 0 || typeof att.signedAt !== 'string') {
    return { valid: false, reason: 'Attestation missing required signature or signedAt field' };
  }
  if (att.runId !== report.runId) {
    return { valid: false, reason: 'Attestation runId does not match report' };
  }
  if (att.planDigest !== report.planDigest) {
    return { valid: false, reason: 'Attestation planDigest does not match report' };
  }
  if (att.evidenceDigest !== report.evidenceDigest) {
    return { valid: false, reason: 'Attestation evidenceDigest does not match report' };
  }

  try {
    const payload = buildPayload({
      schemaVersion: '1.0',
      algorithm: 'Ed25519',
      ...(att.keyId !== undefined ? { keyId: att.keyId } : {}),
      runId: att.runId,
      planDigest: att.planDigest,
      evidenceDigest: att.evidenceDigest,
      signedAt: att.signedAt
    });
    const pubKey = createPublicKey(publicKeyPem);
    const sigBuf = Buffer.from(att.signature, 'base64');
    const ok = verify(null, Buffer.from(canonicalJson(payload), 'utf8'), pubKey, sigBuf);
    return ok ? { valid: true } : { valid: false, reason: 'Ed25519 signature verification failed' };
  } catch (err) {
    return {
      valid: false,
      reason: `Attestation verification error: ${err instanceof Error ? err.message : String(err)}`
    };
  }
}
