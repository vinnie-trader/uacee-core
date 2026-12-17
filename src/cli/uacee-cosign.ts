import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  addSignOffSignature,
  createSignOffLedger,
  verifySignOffLedger,
  type SignOffDecision,
  type SignOffLedger
} from '../engine/cosign.js';
import type { SealedRunReport } from '../engine/runner.js';

function parseArgs(argv: string[]) {
  const mode = argv[0]; // 'sign' | 'verify'
  let reportPath = '';
  let ledgerPath = '';
  let requiredRoles = ['ai-lead', 'security-lead'];
  let role = '';
  let signerName = '';
  let signerEmail: string | undefined;
  let decision: SignOffDecision = 'APPROVE';
  let rationale = '';
  let keyPath = '';
  let trustedKeysPath = '';

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--report' && argv[i + 1]) reportPath = argv[++i];
    else if (arg === '--ledger' && argv[i + 1]) ledgerPath = argv[++i];
    else if (arg === '--required-roles' && argv[i + 1]) {
      requiredRoles = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
    } else if (arg === '--role' && argv[i + 1]) role = argv[++i];
    else if (arg === '--name' && argv[i + 1]) signerName = argv[++i];
    else if (arg === '--email' && argv[i + 1]) signerEmail = argv[++i];
    else if (arg === '--decision' && (argv[i + 1] === 'APPROVE' || argv[i + 1] === 'REJECT')) {
      decision = argv[++i] as SignOffDecision;
    } else if (arg === '--rationale' && argv[i + 1]) rationale = argv[++i];
    else if (arg === '--key' && argv[i + 1]) keyPath = argv[++i];
    else if (arg === '--trusted-keys' && argv[i + 1]) trustedKeysPath = argv[++i];
  }

  if (mode !== 'sign' && mode !== 'verify') {
    throw new Error(
      'Usage:\n  uacee-cosign sign --report <run-report.json> --ledger <signoff.json> --role <role> --name <name> --decision APPROVE|REJECT --rationale <text> --key <priv.pem> [--required-roles ai-lead,security-lead]\n  uacee-cosign verify --report <run-report.json> --ledger <signoff.json> --trusted-keys <keys-by-role.json>'
    );
  }

  return {
    mode,
    reportPath: resolve(reportPath),
    ledgerPath: resolve(ledgerPath),
    requiredRoles,
    role,
    signerName,
    signerEmail,
    decision,
    rationale,
    keyPath: keyPath ? resolve(keyPath) : '',
    trustedKeysPath: trustedKeysPath ? resolve(trustedKeysPath) : ''
  };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const report = JSON.parse(readFileSync(args.reportPath, 'utf8')) as SealedRunReport;

  if (args.mode === 'sign') {
    const ledger = existsSync(args.ledgerPath)
      ? (JSON.parse(readFileSync(args.ledgerPath, 'utf8')) as SignOffLedger)
      : createSignOffLedger(report, args.requiredRoles);
    const privPem = readFileSync(args.keyPath, 'utf8');
    const updated = addSignOffSignature(report, ledger, {
      role: args.role,
      signerName: args.signerName,
      signerEmail: args.signerEmail,
      decision: args.decision,
      rationale: args.rationale || `${args.decision} by ${args.role}`,
      privateKeyPem: privPem
    });
    mkdirSync(dirname(args.ledgerPath), { recursive: true });
    writeFileSync(args.ledgerPath, JSON.stringify(updated, null, 2) + '\n', 'utf8');
    process.stderr.write(`[uacee:cosign] Recorded ${args.decision} signature for role "${args.role}" -> ${args.ledgerPath}\n`);
    process.stdout.write(JSON.stringify(updated, null, 2) + '\n');
    return;
  }

  const ledger = JSON.parse(readFileSync(args.ledgerPath, 'utf8')) as SignOffLedger;
  const trusted = JSON.parse(readFileSync(args.trustedKeysPath, 'utf8')) as Record<string, string>;
  const result = verifySignOffLedger(report, ledger, trusted);
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  process.exit(result.approved ? 0 : 1);
}

main();
