import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { loadRunPlanFile, validateRunPlan, type ArmConfig, type EvalCase } from '../engine/plan.js';
import { createMockTransport } from '../engine/adapter.js';
import { runEvaluationPlan, type SealedRunReport } from '../engine/runner.js';
import { renderThanosHtml } from '../engine/report-html.js';
import { renderHtmlToPdf } from '../engine/report-pdf.js';
import { appendRunHistory, resolveSafeOutDir } from '../engine/history.js';
import { prepareArmModel, releaseArmModel } from '../engine/lifecycle.js';
import { loadRemoteOperatorPolicyFile } from '../engine/policy.js';
import { signRunReport } from '../engine/attestation.js';

type CliArgs = {
  planPath: string;
  outDir?: string;
  htmlPath?: string;
  mock: boolean;
  pauseBetweenArms: boolean;
  autoSwap: boolean;
  reuseFromPath?: string;
  fromModel?: string;
  fromProvider?: ArmConfig['provider'];
  fromUrl?: string;
  fromApiKeyEnv?: string;
  toModel?: string;
  toProvider?: ArmConfig['provider'];
  toUrl?: string;
  toApiKeyEnv?: string;
  maxTokens?: number;
  repetitions?: number;
  allowRemote: boolean;
  policyPath?: string;
  requirePolicy: boolean;
  requireSafeFormat: boolean;
  requirePinnedModel: boolean;
  signKeyPath?: string;
  signKeyId?: string;
};

function parseArgs(argv: string[]): CliArgs {
  let planPath = '';
  let outDir: string | undefined;
  let htmlPath: string | undefined;
  let mock = false;
  let pauseBetweenArms = false;
  let autoSwap = false;
  let reuseFromPath: string | undefined;
  let fromModel: string | undefined;
  let fromProvider: ArmConfig['provider'] | undefined;
  let fromUrl: string | undefined;
  let fromApiKeyEnv: string | undefined;
  let toModel: string | undefined;
  let toProvider: ArmConfig['provider'] | undefined;
  let toUrl: string | undefined;
  let toApiKeyEnv: string | undefined;
  let maxTokens: number | undefined;
  let repetitions: number | undefined;
  let allowRemote = false;
  let policyPath: string | undefined = process.env.UACEE_REMOTE_POLICY;
  let requirePolicy = false;
  let requireSafeFormat = false;
  let requirePinnedModel = false;
  let signKeyPath: string | undefined;
  let signKeyId: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--plan' && argv[i + 1]) planPath = argv[++i];
    else if (arg === '--out' && argv[i + 1]) outDir = argv[++i];
    else if (arg === '--html' && argv[i + 1]) htmlPath = argv[++i];
    else if (arg === '--mock') mock = true;
    else if (arg === '--pause-between-arms') pauseBetweenArms = true;
    else if (arg === '--auto-swap') autoSwap = true;
    else if (arg === '--reuse-from' && argv[i + 1]) reuseFromPath = argv[++i];
    else if (arg === '--from-model' && argv[i + 1]) fromModel = argv[++i];
    else if (arg === '--from-provider' && argv[i + 1]) fromProvider = argv[++i] as ArmConfig['provider'];
    else if (arg === '--from-url' && argv[i + 1]) fromUrl = argv[++i];
    else if (arg === '--from-api-key-env' && argv[i + 1]) fromApiKeyEnv = argv[++i];
    else if (arg === '--to-model' && argv[i + 1]) toModel = argv[++i];
    else if (arg === '--to-provider' && argv[i + 1]) toProvider = argv[++i] as ArmConfig['provider'];
    else if (arg === '--to-url' && argv[i + 1]) toUrl = argv[++i];
    else if (arg === '--to-api-key-env' && argv[i + 1]) toApiKeyEnv = argv[++i];
    else if (arg === '--max-tokens' && argv[i + 1]) maxTokens = Number.parseInt(argv[++i], 10);
    else if (arg === '--repetitions' && argv[i + 1]) repetitions = Number.parseInt(argv[++i], 10);
    else if (arg === '--allow-remote') allowRemote = true;
    else if (arg === '--policy' && argv[i + 1]) policyPath = argv[++i];
    else if (arg === '--require-policy') requirePolicy = true;
    else if (arg === '--require-safe-format') requireSafeFormat = true;
    else if (arg === '--require-pinned-model') requirePinnedModel = true;
    else if (arg === '--sign-key' && argv[i + 1]) signKeyPath = argv[++i];
    else if (arg === '--sign-key-id' && argv[i + 1]) signKeyId = argv[++i];
  }

  if (!planPath) {
    throw new Error(
      'Usage: uacee-run --plan <plan.json> [--out <dir>] [--html <file.html>] [--mock] [--pause-between-arms] [--auto-swap] [--reuse-from <run-report.json>] [--to-model <id>] [--to-provider <p>] [--to-url <url>] [--max-tokens <n>] [--repetitions <n>] [--allow-remote]'
    );
  }
  return {
    planPath: resolve(planPath),
    outDir: outDir ? resolve(outDir) : undefined,
    htmlPath: htmlPath ? resolve(htmlPath) : undefined,
    mock,
    pauseBetweenArms,
    autoSwap,
    reuseFromPath: reuseFromPath ? resolve(reuseFromPath) : undefined,
    fromModel,
    fromProvider,
    fromUrl,
    fromApiKeyEnv,
    toModel,
    toProvider,
    toUrl,
    toApiKeyEnv,
    maxTokens,
    repetitions,
    allowRemote,
    policyPath: policyPath ? resolve(policyPath) : undefined,
    requirePolicy,
    requireSafeFormat,
    requirePinnedModel,
    signKeyPath: signKeyPath ? resolve(signKeyPath) : undefined,
    signKeyId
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
        case 'git-patch':
          text = '';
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
  const args = parseArgs(process.argv.slice(2));
  const { planPath, outDir, htmlPath, mock, pauseBetweenArms, autoSwap, reuseFromPath } = args;
  const { plan } = loadRunPlanFile(planPath);

  // Apply optional CLI arm & execution overrides without duplicating plan JSON files
  if (args.fromModel) {
    plan.from.model = args.fromModel;
    plan.from.label = `FROM · ${args.fromModel}`;
  }
  if (args.fromProvider) plan.from.provider = args.fromProvider;
  if (args.fromUrl) plan.from.baseUrl = args.fromUrl;
  if (args.fromApiKeyEnv) plan.from.apiKeyEnv = args.fromApiKeyEnv;
  if (args.toModel) {
    plan.to.model = args.toModel;
    plan.to.label = `TO · ${args.toModel}`;
  }
  if (args.toProvider) plan.to.provider = args.toProvider;
  if (args.toUrl) plan.to.baseUrl = args.toUrl;
  if (args.toApiKeyEnv) plan.to.apiKeyEnv = args.toApiKeyEnv;
  if (args.maxTokens && Number.isFinite(args.maxTokens)) {
    plan.from.maxOutputTokens = args.maxTokens;
    plan.to.maxOutputTokens = args.maxTokens;
  }
  if (args.repetitions && Number.isFinite(args.repetitions)) {
    plan.execution.repetitions = args.repetitions;
  }
  if (args.allowRemote) {
    plan.from.allowRemote = true;
    plan.to.allowRemote = true;
  }

  const validated = validateRunPlan(plan);
  if (!validated.valid) {
    throw new Error(`Invalid plan after CLI overrides: ${validated.issues.map(i => `${i.path}: ${i.message}`).join('; ')}`);
  }

  const reuseFromReport = reuseFromPath
    ? (JSON.parse(readFileSync(reuseFromPath, 'utf8')) as SealedRunReport)
    : undefined;

  const useMock = mock || plan.from.provider === 'mock' || plan.to.provider === 'mock';
  const transport = useMock ? buildDemoMockTransport(plan.cases) : undefined;
  const log = (msg: string) => process.stderr.write(msg + '\n');

  if (reuseFromReport) {
    log(`[uacee] Reusing verified FROM baseline from run ${reuseFromReport.runId} (${reuseFromReport.completedAt})`);
  }

  const remotePolicy = args.policyPath ? loadRemoteOperatorPolicyFile(args.policyPath) : undefined;
  const signPrivateKeyPem = args.signKeyPath ? readFileSync(args.signKeyPath, 'utf8') : undefined;

  const report = await runEvaluationPlan(plan, {
    transport,
    mode: useMock ? 'MOCK' : 'LIVE',
    reuseFromReport,
    remotePolicy,
    requireRemotePolicy: args.requirePolicy,
    requireSafeFormat: args.requireSafeFormat,
    requirePinnedModel: args.requirePinnedModel,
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
    if (signPrivateKeyPem) {
      const attestation = signRunReport(report, signPrivateKeyPem, { keyId: args.signKeyId });
      const sigPath = join(safeDir, 'run-report.sig.json');
      writeFileSync(sigPath, JSON.stringify(attestation, null, 2) + '\n', 'utf8');
      process.stderr.write(`[uacee] Wrote detached Ed25519 attestation to ${sigPath}\n`);
    }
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
        inferenceMode: summary.paired.inferenceMode,
        effectiveGradedPairs: summary.paired.effectiveGradedPairs,
        designEffect: summary.paired.designEffect,
        coverage: {
          plannedPairs: summary.coverage.plannedPairs,
          gradedPairs: summary.coverage.gradedPairs,
          gradedCoverageRate: summary.coverage.gradedCoverageRate
        },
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
