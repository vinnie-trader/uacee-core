import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { loadRunPlanFile, type EvalCase } from '../engine/plan.js';
import { createMockTransport } from '../engine/adapter.js';
import { runEvaluationPlan } from '../engine/runner.js';
import { renderThanosHtml } from '../engine/report-html.js';
import { renderHtmlToPdf } from '../engine/report-pdf.js';
import { appendRunHistory, resolveSafeOutDir } from '../engine/history.js';
import { prepareArmModel, releaseArmModel } from '../engine/lifecycle.js';

function parseArgs(argv: string[]): {
  planPath: string;
  outDir?: string;
  htmlPath?: string;
  mock: boolean;
  pauseBetweenArms: boolean;
  autoSwap: boolean;
} {
  let planPath = '';
  let outDir: string | undefined;
  let htmlPath: string | undefined;
  let mock = false;
  let pauseBetweenArms = false;
  let autoSwap = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--plan' && argv[i + 1]) {
      planPath = argv[++i];
    } else if (arg === '--out' && argv[i + 1]) {
      outDir = argv[++i];
    } else if (arg === '--html' && argv[i + 1]) {
      htmlPath = argv[++i];
    } else if (arg === '--mock') {
      mock = true;
    } else if (arg === '--pause-between-arms') {
      pauseBetweenArms = true;
    } else if (arg === '--auto-swap') {
      autoSwap = true;
    }
  }

  if (!planPath) {
    throw new Error('Usage: uacee-run --plan <plan.json> [--out <dir>] [--html <file.html>] [--mock] [--pause-between-arms] [--auto-swap]');
  }
  return {
    planPath: resolve(planPath),
    outDir: outDir ? resolve(outDir) : undefined,
    htmlPath: htmlPath ? resolve(htmlPath) : undefined,
    mock,
    pauseBetweenArms,
    autoSwap
  };
}

function buildDemoMockTransport(cases: EvalCase[]) {
  const caseMap = new Map(cases.map(c => [c.id, c]));
  return createMockTransport(async (call) => {
    const c = caseMap.get(call.caseId);
    const isTo = call.arm.id.toLowerCase().includes('to') || call.arm.id.toLowerCase().includes('gguf');
    const baseLatency = isTo ? 340 : 620;
    const jitter = ((call.caseId.length * 37 + call.repeat * 19) % 140);
    let text = 'UNEXPECTED';

    if (c) {
      switch (c.oracle.kind) {
        case 'exact-text':
        case 'trimmed-text':
          text = c.oracle.expected;
          break;
        case 'json-schema':
          text = JSON.stringify({ status: 'ok', count: 3, items: ['alpha', 'beta'] });
          break;
        case 'regex':
          text = 'Verified: 200 OK';
          break;
        case 'command':
          text = 'def add(a, b):\n    return a + b\n';
          break;
      }
    }

    return {
      ok: true,
      modelRequested: call.arm.model,
      modelReturned: call.arm.model,
      text,
      finishReason: 'stop',
      elapsedMs: baseLatency + jitter,
      usage: { promptTokens: 48, completionTokens: 16, totalTokens: 64 }
    };
  });
}

async function main(): Promise<void> {
  const { planPath, outDir, htmlPath, mock, pauseBetweenArms, autoSwap } = parseArgs(process.argv.slice(2));
  const { plan } = loadRunPlanFile(planPath);

  const useMock = mock || plan.from.provider === 'mock' || plan.to.provider === 'mock';
  const transport = useMock ? buildDemoMockTransport(plan.cases) : undefined;
  const log = (msg: string) => process.stderr.write(msg + '\n');

  const report = await runEvaluationPlan(plan, {
    transport,
    mode: useMock ? 'MOCK' : 'LIVE',
    onArmStart: async (role, arm) => {
      if (!useMock && autoSwap) {
        await prepareArmModel(arm, log);
      } else if (role === 'to' && pauseBetweenArms) {
        const rl = createInterface({ input: process.stdin, output: process.stderr });
        try {
          await rl.question(
            `\n[uacee] FROM arm complete. Unload FROM and load TO (${arm.label} / ${arm.model}) at ${arm.baseUrl}, then press Enter to continue... `
          );
        } finally {
          rl.close();
        }
      }
      process.stderr.write(`[uacee] Starting ${role.toUpperCase()} arm: ${arm.label} (${arm.model})\n`);
    },
    onArmEnd: async (_role, arm) => {
      if (!useMock && autoSwap) {
        await releaseArmModel(arm, log);
      }
    },
    onAttemptComplete: (attempt, index, total) => {
      process.stderr.write(
        `[uacee] (${index}/${total}) ${attempt.armRole.toUpperCase()} ${attempt.caseId} r${attempt.repeat}: ${attempt.verdict} (${attempt.elapsedMs} ms)\n`
      );
    }
  });

  if (outDir) {
    const safeDir = resolveSafeOutDir(outDir, report.runId, report.completedAt);
    mkdirSync(safeDir, { recursive: true });
    const reportPath = join(safeDir, 'run-report.json');
    const defaultHtmlPath = join(safeDir, 'thanos-report.html');
    const defaultPdfPath = join(safeDir, 'thanos-report.pdf');
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
    writeFileSync(defaultHtmlPath, renderThanosHtml(report), 'utf8');
    const historyPath = join(dirname(outDir), 'runs-history.jsonl');
    appendRunHistory(historyPath, report, safeDir);
    process.stderr.write(`[uacee] Wrote sealed report to ${reportPath}\n`);
    process.stderr.write(`[uacee] Wrote THANOS v2 HTML report to ${defaultHtmlPath}\n`);
    const pdfResult = await renderHtmlToPdf(defaultHtmlPath, defaultPdfPath);
    if (pdfResult.ok) {
      process.stderr.write(`[uacee] Wrote THANOS v2 Audit PDF to ${pdfResult.pdfPath}\n`);
    } else {
      process.stderr.write(`[uacee] Skipped auto-PDF: ${pdfResult.reason}\n`);
    }
    process.stderr.write(`[uacee] Appended run to ledger ${historyPath}\n`);
  }

  if (htmlPath) {
    mkdirSync(dirname(htmlPath), { recursive: true });
    writeFileSync(htmlPath, renderThanosHtml(report), 'utf8');
    process.stderr.write(`[uacee] Wrote THANOS v2 HTML report to ${htmlPath}\n`);
  }

  const { summary } = report;
  process.stdout.write(
    JSON.stringify(
      {
        runId: report.runId,
        mode: report.mode,
        decision: summary.decision,
        decisionSummary: summary.decisionSummary,
        humanApprovalRequired: summary.humanApprovalRequired,
        fromCorrectness: summary.from.correctnessRate,
        toCorrectness: summary.to.correctnessRate,
        regressions: summary.paired.regressions,
        improvements: summary.paired.improvements,
        mcnemarPValue: summary.paired.mcnemarPValue,
        evidenceDigest: report.evidenceDigest
      },
      null,
      2
    ) + '\n'
  );
}

main().catch((err) => {
  process.stderr.write(`[uacee] Error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
