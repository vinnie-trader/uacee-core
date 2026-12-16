import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { verifyRunReportIntegrity, type SealedRunReport } from './runner.js';
import { verifyRunReportAttestation } from './attestation.js';
import type { DashboardRunInput } from './dashboard-html.js';

export type RejectedDashboardRun = {
  file: string;
  reason: string;
};

export type DashboardLoadOptions = {
  outDir: string;
  includeMock?: boolean;
  publicKeyPem?: string;
  requireSignature?: boolean;
};

export type DashboardLoadResult = {
  inputs: DashboardRunInput[];
  rejected: RejectedDashboardRun[];
};

function findReportFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) findReportFiles(full, out);
    else if (entry === 'run-report.json') out.push(full);
  }
  return out;
}

/**
 * Discovers and cryptographically verifies run-report.json files under rootDir.
 * Always enforces SHA-256 evidenceDigest integrity; when publicKeyPem is supplied,
 * also enforces detached Ed25519 run-report.sig.json verification.
 */
export function loadVerifiedDashboardRuns(
  rootDir: string,
  options: DashboardLoadOptions
): DashboardLoadResult {
  const files = findReportFiles(rootDir);
  const inputs: DashboardRunInput[] = [];
  const rejected: RejectedDashboardRun[] = [];
  const includeMock = options.includeMock === true;
  const requireSig = options.requireSignature ?? Boolean(options.publicKeyPem);

  for (const file of files) {
    let parsed: SealedRunReport;
    try {
      parsed = JSON.parse(readFileSync(file, 'utf8')) as SealedRunReport;
    } catch {
      rejected.push({ file, reason: 'Malformed JSON' });
      continue;
    }

    if (parsed.schemaVersion !== '2.0' || !parsed.summary || !Array.isArray(parsed.attempts)) {
      rejected.push({ file, reason: 'Unsupported schemaVersion or missing summary/attempts' });
      continue;
    }

    if (!includeMock && parsed.mode === 'MOCK') {
      continue;
    }

    if (!verifyRunReportIntegrity(parsed)) {
      rejected.push({ file, reason: 'evidenceDigest integrity verification failed (tampered or mismatched run)' });
      continue;
    }

    const runDir = dirname(file);
    if (options.publicKeyPem) {
      const sigFile = join(runDir, 'run-report.sig.json');
      if (!existsSync(sigFile)) {
        if (requireSig) {
          rejected.push({ file, reason: 'Missing required detached attestation (run-report.sig.json)' });
          continue;
        }
      } else {
        let sigJson: unknown;
        try {
          sigJson = JSON.parse(readFileSync(sigFile, 'utf8')) as unknown;
        } catch {
          rejected.push({ file, reason: 'Malformed detached attestation (run-report.sig.json)' });
          continue;
        }
        const attRes = verifyRunReportAttestation(parsed, sigJson, options.publicKeyPem);
        if (!attRes.valid) {
          rejected.push({ file, reason: `Detached attestation rejected: ${attRes.reason}` });
          continue;
        }
      }
    } else if (requireSig) {
      rejected.push({ file, reason: 'Signature required but no public key provided' });
      continue;
    }

    const htmlFile = join(runDir, 'thanos-report.html');
    const pdfFile = join(runDir, 'thanos-report.pdf');
    inputs.push({
      report: parsed,
      relativeHtmlPath: relative(options.outDir, htmlFile),
      relativePdfPath: existsSync(pdfFile) ? relative(options.outDir, pdfFile) : undefined,
      absoluteHtmlPath: htmlFile,
      absolutePdfPath: existsSync(pdfFile) ? pdfFile : undefined
    });
  }

  return { inputs, rejected };
}
