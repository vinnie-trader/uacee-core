import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { generateAttestationKeyPair, signRunReport } from '../engine/attestation.js';
import { appendRunHistory, resolveSafeOutDir } from '../engine/history.js';
import { prepareArmModel, releaseArmModel } from '../engine/lifecycle.js';
import { loadRunPlanFile } from '../engine/plan.js';
import { renderThanosHtml } from '../engine/report-html.js';
import { renderHtmlToPdf } from '../engine/report-pdf.js';
import { runRoutedEvaluation, type RouteTarget } from '../engine/routed.js';
import type { SealedRunReport } from '../engine/runner.js';

function parseArgs(argv: string[]): {
  planPath: string;
  outDir: string;
  reuseFromPath?: string;
  autoSwap: boolean;
  signKeyPath?: string;
  generateEphemeralKey: boolean;
  fastPrefixes: string[];
  fromFastArm: boolean;
} {
  let planPath = '';
  let outDir = 'output/v3-routed-108';
  let reuseFromPath: string | undefined;
  let autoSwap = false;
  let signKeyPath: string | undefined;
  let generateEphemeralKey = false;
  let fastPrefixes = ['Software testing', 'Agent evaluation'];
  let fromFastArm = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--plan' && argv[i + 1]) planPath = argv[++i];
    else if (arg === '--out' && argv[i + 1]) outDir = argv[++i];
    else if (arg === '--reuse-from' && argv[i + 1]) reuseFromPath = argv[++i];
    else if (arg === '--auto-swap') autoSwap = true;
    else if (arg === '--sign-key' && argv[i + 1]) signKeyPath = argv[++i];
    else if (arg === '--ephemeral-sign') generateEphemeralKey = true;
    else if (arg === '--from-fast-arm') fromFastArm = true;
    else if (arg === '--fast-prefixes' && argv[i + 1]) {
      fastPrefixes = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
    }
  }
  if (!planPath) {
    throw new Error(
      'Usage: uacee-routed --plan <plan.json> [--out <dir>] [--reuse-from <run-report.json>] [--auto-swap] [--from-fast-arm] [--sign-key <priv.pem> | --ephemeral-sign]'
    );
  }
  return {
    planPath: resolve(planPath),
    outDir: resolve(outDir),
    reuseFromPath: reuseFromPath ? resolve(reuseFromPath) : undefined,
    autoSwap,
    signKeyPath: signKeyPath ? resolve(signKeyPath) : undefined,
    generateEphemeralKey,
    fastPrefixes,
    fromFastArm
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const { plan } = loadRunPlanFile(args.planPath);
  const log = (msg: string) => process.stderr.write(msg + '\n');

  const reuseFromReport = args.reuseFromPath
    ? (JSON.parse(readFileSync(args.reuseFromPath, 'utf8')) as SealedRunReport)
    : undefined;

  // Route 0: Fast daily path (plan.to = qwen2.5-coder:7b) for fastPrefixes
  // Route 1: Deep security & logic escalation (plan.from = qwen3.5-4b-mlx) for everything else
  const fastArm = plan.to;
  const deepArm = plan.from;
  const effectivePlan = args.fromFastArm
    ? {
        ...plan,
        from: { ...fastArm, id: 'from-qwen25-coder-7b', label: `FROM · ${fastArm.model} (Single-Model Baseline)` },
        gates: { ...plan.gates, minRepeatabilityRate: undefined } // r=1 validation run
      }
    : plan;

  const routes: RouteTarget[] = [
    {
      name: 'fast-path',
      categoryPrefixes: args.fastPrefixes,
      arm: fastArm
    },
    {
      name: 'deep-path',
      categoryPrefixes: [],
      arm: deepArm
    }
  ];

  const { report, routeTelemetry } = await runRoutedEvaluation(effectivePlan, {
    routes,
    defaultRouteIndex: 1,
    routedArmId: 'to-routed-m2-air',
    routedArmLabel: `TO · M2 Air Two-Model Router (${fastArm.model} + ${deepArm.model})`,
    reuseFromReport,
    mode: 'LIVE',
    onFromStart: async (arm) => {
      if (args.autoSwap) await prepareArmModel(arm, log);
      log(`[uacee:routed] Starting FROM baseline (${arm.model}) for ${effectivePlan.cases.length} case(s)...`);
    },
    onFromEnd: async (arm) => {
      if (args.autoSwap) await releaseArmModel(arm, log);
      log(`[uacee:routed] Completed FROM baseline (${arm.model}).`);
    },
    onRouteStart: async (route, count) => {
      if (args.autoSwap) {
        await prepareArmModel(route.arm, log);
      }
      log(`[uacee:routed] Starting route "${route.name}" (${route.arm.model}) for ${count} case(s)...`);
    },
    onRouteEnd: async (route) => {
      if (args.autoSwap) {
        await releaseArmModel(route.arm, log);
      }
      log(`[uacee:routed] Completed route "${route.name}" (${route.arm.model}).`);
    },
    onAttemptComplete: (attempt, routeName, idx, total) => {
      log(
        `[uacee:routed] (${idx}/${total}) [${routeName}] ${attempt.caseId} r${attempt.repeat}: ${attempt.verdict} (${attempt.elapsedMs} ms)`
      );
    }
  });

  const safeDir = resolveSafeOutDir(args.outDir, report.runId, report.completedAt);
  mkdirSync(safeDir, { recursive: true });
  const reportPath = join(safeDir, 'run-report.json');
  const telemetryPath = join(safeDir, 'route-telemetry.json');
  const htmlPath = join(safeDir, 'thanos-report.html');
  const pdfPath = join(safeDir, 'thanos-report.pdf');

  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  writeFileSync(telemetryPath, JSON.stringify(routeTelemetry, null, 2) + '\n', 'utf8');
  writeFileSync(htmlPath, renderThanosHtml(report), 'utf8');

  if (args.signKeyPath || args.generateEphemeralKey) {
    let privPem: string;
    if (args.signKeyPath) {
      privPem = readFileSync(args.signKeyPath, 'utf8');
    } else {
      const kp = generateAttestationKeyPair();
      privPem = kp.privateKeyPem;
      writeFileSync(join(safeDir, 'attestation-public.pem'), kp.publicKeyPem, 'utf8');
    }
    const att = signRunReport(report, privPem, { keyId: args.signKeyPath ? 'operator-key' : 'v3.0-release-key' });
    writeFileSync(join(safeDir, 'run-report.sig.json'), JSON.stringify(att, null, 2) + '\n', 'utf8');
    log(`[uacee:routed] Wrote detached Ed25519 attestation to ${join(safeDir, 'run-report.sig.json')}`);
  }

  const historyPath = join(dirname(args.outDir), 'runs-history.jsonl');
  appendRunHistory(historyPath, report, safeDir);
  const pdf = await renderHtmlToPdf(htmlPath, pdfPath);
  if (pdf.ok) {
    log(`[uacee:routed] Wrote THANOS v2 Audit PDF to ${pdf.pdfPath}`);
  }

  process.stdout.write(
    JSON.stringify(
      {
        runId: report.runId,
        outDir: safeDir,
        decision: report.summary.decision,
        decisionSummary: report.summary.decisionSummary,
        fromPassed: report.summary.from.passed,
        toPassed: report.summary.to.passed,
        toScheduled: report.summary.to.scheduled,
        toCompletionRate: report.summary.to.completionRate,
        toCorrectnessRate: report.summary.to.correctnessRate,
        regressions: report.summary.paired.regressions,
        improvements: report.summary.paired.improvements,
        mcnemarPValue: report.summary.paired.mcnemarPValue,
        evidenceDigest: report.evidenceDigest,
        routeTelemetry
      },
      null,
      2
    ) + '\n'
  );
}

main().catch((err) => {
  process.stderr.write(`[uacee:routed] Error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
