import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { evaluateModelDrift, renderDriftMarkdown } from '../engine/drift.js';
import type { SealedRunReport } from '../engine/runner.js';

function parseArgs(argv: string[]) {
  let baselinePath = '';
  let currentPath = '';
  let armRole: 'from' | 'to' = 'to';
  let maxAccuracyDrop: number | undefined;
  let maxRegressions: number | undefined;
  let failOnFingerprintChange = false;
  let markdownOutPath: string | undefined;
  let jsonOut = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--baseline' && argv[i + 1]) baselinePath = argv[++i];
    else if (arg === '--current' && argv[i + 1]) currentPath = argv[++i];
    else if (arg === '--arm' && (argv[i + 1] === 'from' || argv[i + 1] === 'to')) armRole = argv[++i] as 'from' | 'to';
    else if (arg === '--max-accuracy-drop' && argv[i + 1]) maxAccuracyDrop = Number.parseFloat(argv[++i]);
    else if (arg === '--max-regressions' && argv[i + 1]) maxRegressions = Number.parseInt(argv[++i], 10);
    else if (arg === '--fail-on-fingerprint') failOnFingerprintChange = true;
    else if (arg === '--markdown-out' && argv[i + 1]) markdownOutPath = argv[++i];
    else if (arg === '--json') jsonOut = true;
  }

  if (!baselinePath || !currentPath) {
    throw new Error(
      'Usage: uacee-drift --baseline <golden-run-report.json> --current <latest-run-report.json> [--arm to|from] [--max-accuracy-drop 0.03] [--max-regressions 0] [--fail-on-fingerprint] [--markdown-out <drift.md>] [--json]'
    );
  }

  return {
    baselinePath: resolve(baselinePath),
    currentPath: resolve(currentPath),
    armRole,
    maxAccuracyDrop,
    maxRegressions,
    failOnFingerprintChange,
    markdownOutPath: markdownOutPath ? resolve(markdownOutPath) : undefined,
    jsonOut
  };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const baseline = JSON.parse(readFileSync(args.baselinePath, 'utf8')) as SealedRunReport;
  const current = JSON.parse(readFileSync(args.currentPath, 'utf8')) as SealedRunReport;

  const drift = evaluateModelDrift(baseline, current, {
    armRole: args.armRole,
    maxAccuracyDrop: args.maxAccuracyDrop,
    maxRegressions: args.maxRegressions,
    failOnFingerprintChange: args.failOnFingerprintChange
  });

  const md = renderDriftMarkdown(drift);
  if (args.markdownOutPath) {
    mkdirSync(dirname(args.markdownOutPath), { recursive: true });
    writeFileSync(args.markdownOutPath, md, 'utf8');
  }

  process.stdout.write(args.jsonOut ? JSON.stringify(drift, null, 2) + '\n' : md);
  process.exit(drift.exitCode);
}

main();
