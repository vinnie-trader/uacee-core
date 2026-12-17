import type { SignOffLedger, SignOffVerificationResult } from './cosign.js';
import type { SealedRunReport } from './runner.js';

function esc(s: unknown): string {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const pct = (v: number | null | undefined): string =>
  v === null || v === undefined ? 'N/A' : `${(v * 100).toFixed(1)}%`;

export type ComplianceAuditOptions = {
  organization?: string;
  systemName?: string;
  signOffLedger?: SignOffLedger;
  signOffVerification?: SignOffVerificationResult;
};

/**
 * Renders a regulator- and board-ready AI Model Change-Control Compliance Audit Certificate
 * mapped to EU AI Act (Art. 9, 12, 14, 15), ISO/IEC 42001 (A.6.2.6, A.8.4), SOC2, and Fed SR 11-7.
 */
export function renderComplianceAuditHtml(
  report: SealedRunReport,
  options: ComplianceAuditOptions = {}
): string {
  const { summary } = report;
  const org = options.organization ?? 'Organization (Unassigned)';
  const sysName = options.systemName ?? report.title;
  const delta = summary.paired.correctnessDelta;
  const deltaTxt = delta === null ? 'N/A' : `${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)} pp`;
  const ci90 = summary.paired.correctnessDeltaCi90;
  const ci90Txt = ci90 ? `[${(ci90.low * 100).toFixed(1)}, ${(ci90.high * 100).toFixed(1)}] pp` : 'N/A';
  const pVal = summary.paired.mcnemarPValue !== null ? summary.paired.mcnemarPValue.toFixed(4) : 'N/A';

  const secGate = summary.gates.find(g => g.id === 'zero-security-regressions');
  const signOffStatus = options.signOffVerification
    ? options.signOffVerification.approved
      ? 'APPROVED (All Required Roles Verified)'
      : `PENDING / BLOCKED (Missing: ${options.signOffVerification.missingRoles.join(', ') || 'None'}; Rejected: ${options.signOffVerification.rejectedRoles.join(', ') || 'None'})`
    : 'AWAITING HUMAN CO-SIGN';

  const controlRows = [
    [
      'EU AI Act Art. 9 & Fed SR 11-7',
      'Independent Pre-Deployment Change Validation',
      summary.paired.gradedPairs > 0 ? 'EVIDENCED' : 'INCOMPLETE',
      `Paired FROM (${report.from.model}) → TO (${report.to.model}) evaluated on ${summary.coverage.gradedPairs}/${summary.coverage.plannedPairs} planned slots (${pct(summary.coverage.gradedCoverageRate)} coverage).`
    ],
    [
      'EU AI Act Art. 15 & ISO 42001 A.6.2.6',
      'Accuracy, Robustness & Cybersecurity Regression Gate',
      secGate ? secGate.status : 'NOT CONFIGURED',
      `Correctness delta ${deltaTxt} (${summary.paired.inferenceMode} p=${pVal}, TOST 90% CI ${ci90Txt}). Security gate: ${secGate ? `${secGate.status} (${secGate.actual})` : 'Not enabled in plan'}.`
    ],
    [
      'EU AI Act Art. 12 & SOC2 CC8.1',
      'Tamper-Evident Record-Keeping & Provenance',
      'EVIDENCED',
      `Sealed SHA-256 evidenceDigest (${report.evidenceDigest.slice(0, 26)}…) and planDigest (${report.planDigest.slice(0, 26)}…) with host/runtime provenance.`
    ],
    [
      'EU AI Act Art. 14 & ISO 42001 A.8.4',
      'Human Oversight & Segregation of Duties (Co-Sign)',
      options.signOffVerification?.approved ? 'VERIFIED' : 'PENDING',
      `humanApprovalRequired=${String(summary.humanApprovalRequired)}. Multi-party status: ${signOffStatus}.`
    ]
  ];

  const signOffRows =
    options.signOffLedger && options.signOffLedger.signatures.length > 0
      ? options.signOffLedger.signatures
          .map(
            s =>
              `<tr><td class="mono"><strong>${esc(s.role)}</strong></td><td>${esc(s.signerName)}${s.signerEmail ? ` (${esc(s.signerEmail)})` : ''}</td><td><strong>${esc(s.decision)}</strong></td><td>${esc(s.rationale)}</td><td class="mono">${esc(s.signedAt)}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="5" style="color:#64748b;text-align:center">No cryptographic human co-signatures recorded yet.</td></tr>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>UACEE Compliance Audit Certificate — ${esc(report.runId.slice(0, 8))}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; color: #0f172a; margin: 0; padding: 28px 34px; font-size: 12px; line-height: 1.45; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    header { border-bottom: 2.5px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; }
    h1 { font-size: 19px; margin: 3px 0 0; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin: 16px 0 8px; }
    .stamp { padding: 5px 11px; border: 2px solid #0f172a; border-radius: 6px; font-weight: 800; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin: 6px 0 12px; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-weight: 700; }
    .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin: 8px 0; }
    footer { margin-top: 16px; padding-top: 8px; border-top: 1px solid #cbd5e1; font-size: 10px; color: #475569; word-break: break-all; }
  </style>
</head>
<body>
  <header>
    <div>
      <div class="mono" style="font-size:10px;color:#1d4ed8;font-weight:700">UACEE // AI MODEL CHANGE-CONTROL COMPLIANCE AUDIT CERTIFICATE</div>
      <h1>${esc(sysName)}</h1>
      <div class="mono" style="font-size:10.5px;color:#475569">Organization: ${esc(org)} · Run ID: ${esc(report.runId)} · Completed: ${esc(report.completedAt)}</div>
    </div>
    <div class="stamp mono">ADVISORY: ${esc(summary.decision)}</div>
  </header>

  <div class="box">
    <strong>Model Change Scope:</strong> <span class="mono">${esc(report.from.model)}</span> (FROM) → <span class="mono">${esc(report.to.model)}</span> (TO) · Mode: <span class="mono">${esc(report.mode)}</span><br/>
    <strong>Outcome Summary:</strong> ${esc(summary.decisionSummary)}<br/>
    <strong>Multi-Party Human Co-Sign Status:</strong> ${esc(signOffStatus)}
  </div>

  <h2>1. Regulatory &amp; Standards Control Mapping</h2>
  <table>
    <thead><tr><th>Framework / Clause</th><th>Control Objective</th><th>Status</th><th>Verified Evidence</th></tr></thead>
    <tbody>
      ${controlRows.map(([fw, obj, st, ev]) => `<tr><td class="mono"><strong>${esc(fw)}</strong></td><td>${esc(obj)}</td><td class="mono"><strong>${esc(st)}</strong></td><td>${esc(ev)}</td></tr>`).join('')}
    </tbody>
  </table>

  <h2>2. Non-Compensatory Acceptance Gate Ledger</h2>
  <table>
    <thead><tr><th>Gate</th><th>Severity</th><th>Status</th><th>Actual</th><th>Threshold</th></tr></thead>
    <tbody>
      ${summary.gates.map(g => `<tr><td>${esc(g.label)}</td><td class="mono">${esc(g.severity)}</td><td class="mono"><strong>${esc(g.status)}</strong></td><td class="mono">${esc(g.actual)}</td><td class="mono">${esc(g.threshold)}</td></tr>`).join('')}
    </tbody>
  </table>

  <h2>3. Multi-Party Human Sign-Off Ledger (Ed25519)</h2>
  <table>
    <thead><tr><th>Role</th><th>Signer</th><th>Decision</th><th>Rationale</th><th>Timestamp (UTC)</th></tr></thead>
    <tbody>${signOffRows}</tbody>
  </table>

  <footer>
    <div><strong>Cryptographic Integrity Receipts (Full SHA-256):</strong></div>
    <div class="mono">planDigest: ${esc(report.planDigest)}</div>
    <div class="mono">evidenceDigest: ${esc(report.evidenceDigest)}</div>
    <div style="margin-top:4px">Generated by UACEE (vinnie-trader/uacee-core) · Advisory evaluation requires explicit human accountability before production deployment.</div>
  </footer>
</body>
</html>`;
}
