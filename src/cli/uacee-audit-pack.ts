import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { renderComplianceAuditHtml } from '../engine/compliance-pack.js';
import { verifySignOffLedger, type SignOffLedger, type SignOffVerificationResult } from '../engine/cosign.js';
import { renderHtmlToPdf } from '../engine/report-pdf.js';
import { verifyRunReportIntegrity, type SealedRunReport } from '../engine/runner.js';

function parseArgs(argv: string[]) {
  let reportPath = '';
  let outHtmlPath = '';
  let outPdfPath: string | undefined;
  let ledgerPath: string | undefined;
  let trustedKeysPath: string | undefined;
  let org: string | undefined;
  let systemName: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--report' && argv[i + 1]) reportPath = argv[++i];
    else if (arg === '--out-html' && argv[i + 1]) outHtmlPath = argv[++i];
    else if (arg === '--out-pdf' && argv[i + 1]) outPdfPath = argv[++i];
    else if (arg === '--ledger' && argv[i + 1]) ledgerPath = argv[++i];
    else if (arg === '--trusted-keys' && argv[i + 1]) trustedKeysPath = argv[++i];
    else if (arg === '--org' && argv[i + 1]) org = argv[++i];
    else if (arg === '--system' && argv[i + 1]) systemName = argv[++i];
  }

  if (!reportPath || !outHtmlPath) {
    throw new Error(
      'Usage: uacee-audit-pack --report <run-report.json> --out-html <audit.html> [--out-pdf <audit.pdf>] [--ledger <signoff.json> --trusted-keys <keys.json>] [--org <name>] [--system <name>]'
    );
  }

  return {
    reportPath: resolve(reportPath),
    outHtmlPath: resolve(outHtmlPath),
    outPdfPath: outPdfPath ? resolve(outPdfPath) : undefined,
    ledgerPath: ledgerPath ? resolve(ledgerPath) : undefined,
    trustedKeysPath: trustedKeysPath ? resolve(trustedKeysPath) : undefined,
    org,
    systemName
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const report = JSON.parse(readFileSync(args.reportPath, 'utf8')) as SealedRunReport;
  if (!verifyRunReportIntegrity(report)) {
    throw new Error(`Cannot generate compliance audit pack: ${args.reportPath} failed SHA-256 integrity verification`);
  }

  let ledger: SignOffLedger | undefined;
  let verification: SignOffVerificationResult | undefined;
  if (args.ledgerPath) {
    ledger = JSON.parse(readFileSync(args.ledgerPath, 'utf8')) as SignOffLedger;
    if (args.trustedKeysPath) {
      const keys = JSON.parse(readFileSync(args.trustedKeysPath, 'utf8')) as Record<string, string>;
      verification = verifySignOffLedger(report, ledger, keys);
    }
  }

  const html = renderComplianceAuditHtml(report, {
    organization: args.org,
    systemName: args.systemName,
    signOffLedger: ledger,
    signOffVerification: verification
  });

  mkdirSync(dirname(args.outHtmlPath), { recursive: true });
  writeFileSync(args.outHtmlPath, html, 'utf8');
  process.stderr.write(`[uacee:audit-pack] Wrote Compliance Audit HTML -> ${args.outHtmlPath}\n`);

  if (args.outPdfPath) {
    const pdf = await renderHtmlToPdf(args.outHtmlPath, args.outPdfPath);
    if (pdf.ok) {
      process.stderr.write(`[uacee:audit-pack] Wrote Compliance Audit PDF -> ${pdf.pdfPath}\n`);
    } else {
      process.stderr.write(`[uacee:audit-pack] Skipped PDF: ${pdf.reason}\n`);
    }
  }
}

main().catch((err) => {
  process.stderr.write(`[uacee:audit-pack] Error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
