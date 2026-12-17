import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { verifyRunReportAttestation } from '../engine/attestation.js';
import { evaluateGateExitCode, renderPrGateMarkdown } from '../engine/pr-gate.js';
import { verifyRunReportIntegrity, type SealedRunReport } from '../engine/runner.js';

function parseArgs(argv: string[]) {
  let reportPath = '';
  let verifyKeyPath: string | undefined;
  let markdownOutPath: string | undefined;
  let failOnConditionalGo = false;
  let allowInconclusive = false;
  let writeStepSummary = Boolean(process.env.GITHUB_STEP_SUMMARY);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--report' && argv[i + 1]) reportPath = argv[++i];
    else if (arg === '--verify-key' && argv[i + 1]) verifyKeyPath = argv[++i];
    else if (arg === '--markdown-out' && argv[i + 1]) markdownOutPath = argv[++i];
    else if (arg === '--strict-advisory') failOnConditionalGo = true;
    else if (arg === '--allow-inconclusive') allowInconclusive = true;
    else if (arg === '--no-step-summary') writeStepSummary = false;
  }

  if (!reportPath) {
    throw new Error(
      'Usage: uacee-gate --report <run-report.json> [--verify-key <pub.pem>] [--markdown-out <summary.md>] [--strict-advisory] [--allow-inconclusive]'
    );
  }

  return {
    reportPath: resolve(reportPath),
    verifyKeyPath: verifyKeyPath ? resolve(verifyKeyPath) : undefined,
    markdownOutPath: markdownOutPath ? resolve(markdownOutPath) : undefined,
    failOnConditionalGo,
    allowInconclusive,
    writeStepSummary
  };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const report = JSON.parse(readFileSync(args.reportPath, 'utf8')) as SealedRunReport;

  if (!verifyRunReportIntegrity(report)) {
    process.stderr.write(`[uacee:gate] INTEGRITY FAILURE: evidenceDigest mismatch for ${args.reportPath}\n`);
    process.exit(3);
  }

  if (args.verifyKeyPath) {
    const sigPath = join(dirname(args.reportPath), 'run-report.sig.json');
    if (!existsSync(sigPath)) {
      process.stderr.write(`[uacee:gate] ATTESTATION FAILURE: missing ${sigPath}\n`);
      process.exit(3);
    }
    const pubPem = readFileSync(args.verifyKeyPath, 'utf8');
    const att = JSON.parse(readFileSync(sigPath, 'utf8')) as unknown;
    const res = verifyRunReportAttestation(report, att, pubPem);
    if (!res.valid) {
      process.stderr.write(`[uacee:gate] ATTESTATION FAILURE: ${res.reason}\n`);
      process.exit(3);
    }
  }

  const markdown = renderPrGateMarkdown(report);
  if (args.markdownOutPath) {
    mkdirSync(dirname(args.markdownOutPath), { recursive: true });
    writeFileSync(args.markdownOutPath, markdown, 'utf8');
  }
  if (args.writeStepSummary && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown + '\n', 'utf8');
  }

  process.stdout.write(markdown);
  const exitCode = evaluateGateExitCode(report.summary.decision, {
    failOnConditionalGo: args.failOnConditionalGo,
    failOnInconclusive: !args.allowInconclusive
  });
  process.exit(exitCode);
}

main();
