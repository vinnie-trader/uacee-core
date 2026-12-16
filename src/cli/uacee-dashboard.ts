import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { renderConsolidatedDashboardHtml } from '../engine/dashboard-html.js';
import { loadVerifiedDashboardRuns } from '../engine/dashboard-loader.js';
import { renderHtmlToPdf } from '../engine/report-pdf.js';

function parseArgs(argv: string[]): {
  rootDir: string;
  outPath: string;
  includeMock: boolean;
  verifyKeyPath?: string;
} {
  let rootDir = 'output';
  let outPath = 'output/uacee-dashboard.html';
  let includeMock = false;
  let verifyKeyPath: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--root' && argv[i + 1]) rootDir = argv[++i];
    else if (arg === '--out' && argv[i + 1]) outPath = argv[++i];
    else if (arg === '--include-mock') includeMock = true;
    else if (arg === '--verify-key' && argv[i + 1]) verifyKeyPath = argv[++i];
  }
  return {
    rootDir: resolve(rootDir),
    outPath: resolve(outPath),
    includeMock,
    verifyKeyPath: verifyKeyPath ? resolve(verifyKeyPath) : undefined
  };
}

async function main(): Promise<void> {
  const { rootDir, outPath, includeMock, verifyKeyPath } = parseArgs(process.argv.slice(2));
  const outDir = dirname(outPath);
  const publicKeyPem = verifyKeyPath ? readFileSync(verifyKeyPath, 'utf8') : undefined;

  const { inputs, rejected } = loadVerifiedDashboardRuns(rootDir, {
    outDir,
    includeMock,
    publicKeyPem
  });

  for (const r of rejected) {
    process.stderr.write(`[uacee] REJECTED run report ${r.file}: ${r.reason}\n`);
  }

  mkdirSync(outDir, { recursive: true });
  const html = renderConsolidatedDashboardHtml(inputs);
  writeFileSync(outPath, html, 'utf8');
  process.stderr.write(
    `[uacee] Wrote Consolidated Dashboard (${inputs.length} verified runs, ${rejected.length} rejected) to ${outPath}\n`
  );

  const pdfPath = outPath.replace(/\.html$/i, '.pdf');
  const pdf = await renderHtmlToPdf(outPath, pdfPath);
  if (pdf.ok) {
    process.stderr.write(`[uacee] Wrote Consolidated Dashboard PDF to ${pdf.pdfPath}\n`);
  }
}

main().catch((err) => {
  process.stderr.write(`[uacee] Error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
