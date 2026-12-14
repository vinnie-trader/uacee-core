import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import type { SealedRunReport } from '../engine/runner.js';
import { renderConsolidatedDashboardHtml, type DashboardRunInput } from '../engine/dashboard-html.js';
import { renderHtmlToPdf } from '../engine/report-pdf.js';

function parseArgs(argv: string[]): { rootDir: string; outPath: string; includeMock: boolean } {
  let rootDir = 'output';
  let outPath = 'output/uacee-dashboard.html';
  let includeMock = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--root' && argv[i + 1]) rootDir = argv[++i];
    else if (arg === '--out' && argv[i + 1]) outPath = argv[++i];
    else if (arg === '--include-mock') includeMock = true;
  }
  return { rootDir: resolve(rootDir), outPath: resolve(outPath), includeMock };
}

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

async function main(): Promise<void> {
  const { rootDir, outPath, includeMock } = parseArgs(process.argv.slice(2));
  const files = findReportFiles(rootDir);
  const outDir = dirname(outPath);

  const inputs: DashboardRunInput[] = [];
  for (const file of files) {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as SealedRunReport;
      if (parsed.schemaVersion !== '2.0' || !parsed.summary || !Array.isArray(parsed.attempts)) continue;
      if (!includeMock && parsed.mode === 'MOCK') continue;
      const runDir = dirname(file);
      const htmlFile = join(runDir, 'thanos-report.html');
      const pdfFile = join(runDir, 'thanos-report.pdf');
      inputs.push({
        report: parsed,
        relativeHtmlPath: relative(outDir, htmlFile),
        relativePdfPath: existsSync(pdfFile) ? relative(outDir, pdfFile) : undefined,
        absoluteHtmlPath: htmlFile,
        absolutePdfPath: existsSync(pdfFile) ? pdfFile : undefined
      });
    } catch {
      // Skip malformed JSON files
    }
  }

  mkdirSync(outDir, { recursive: true });
  const html = renderConsolidatedDashboardHtml(inputs);
  writeFileSync(outPath, html, 'utf8');
  process.stderr.write(`[uacee] Wrote Consolidated Dashboard (${inputs.length} runs) to ${outPath}\n`);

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
