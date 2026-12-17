import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { importWorkloadFile, type ImportFormat } from '../engine/importer.js';
import type { ArmConfig } from '../engine/plan.js';

function parseArgs(argv: string[]) {
  let inputPath = '';
  let outPath = '';
  let format: ImportFormat = 'auto';
  let planId: string | undefined;
  let title: string | undefined;
  let fromModel: string | undefined;
  let toModel: string | undefined;
  let fromUrl: string | undefined;
  let toUrl: string | undefined;
  let fromProvider: ArmConfig['provider'] | undefined;
  let toProvider: ArmConfig['provider'] | undefined;
  let fromApiKeyEnv: string | undefined;
  let toApiKeyEnv: string | undefined;
  let allowRemote = false;
  let repetitions = 1;
  let redactSecrets = true;
  let withSecurityProbes = false;
  let requiredCategories: string[] | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--in' && argv[i + 1]) inputPath = argv[++i];
    else if (arg === '--out' && argv[i + 1]) outPath = argv[++i];
    else if (arg === '--format' && argv[i + 1]) format = argv[++i] as ImportFormat;
    else if (arg === '--plan-id' && argv[i + 1]) planId = argv[++i];
    else if (arg === '--title' && argv[i + 1]) title = argv[++i];
    else if (arg === '--from-model' && argv[i + 1]) fromModel = argv[++i];
    else if (arg === '--to-model' && argv[i + 1]) toModel = argv[++i];
    else if (arg === '--from-url' && argv[i + 1]) fromUrl = argv[++i];
    else if (arg === '--to-url' && argv[i + 1]) toUrl = argv[++i];
    else if (arg === '--from-provider' && argv[i + 1]) fromProvider = argv[++i] as ArmConfig['provider'];
    else if (arg === '--to-provider' && argv[i + 1]) toProvider = argv[++i] as ArmConfig['provider'];
    else if (arg === '--from-api-key-env' && argv[i + 1]) fromApiKeyEnv = argv[++i];
    else if (arg === '--to-api-key-env' && argv[i + 1]) toApiKeyEnv = argv[++i];
    else if (arg === '--allow-remote') allowRemote = true;
    else if (arg === '--repetitions' && argv[i + 1]) repetitions = Number.parseInt(argv[++i], 10);
    else if (arg === '--no-redact') redactSecrets = false;
    else if (arg === '--redact-secrets') redactSecrets = true;
    else if (arg === '--with-security-probes') withSecurityProbes = true;
    else if (arg === '--required-categories' && argv[i + 1]) {
      requiredCategories = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
    }
  }

  if (!inputPath || !outPath) {
    throw new Error(
      'Usage: uacee-import --in <tasks.jsonl|tasks.csv> --out <plan.json> [--format auto|jsonl|csv] [--from-model <m>] [--to-model <m>] [--from-url <url>] [--to-url <url>] [--repetitions <n>] [--redact-secrets | --no-redact] [--required-categories "Security,Billing"]'
    );
  }

  return {
    inputPath: resolve(inputPath),
    outPath: resolve(outPath),
    format,
    planId,
    title,
    fromModel,
    toModel,
    fromUrl,
    toUrl,
    fromProvider,
    toProvider,
    fromApiKeyEnv,
    toApiKeyEnv,
    allowRemote,
    repetitions,
    redactSecrets,
    withSecurityProbes,
    requiredCategories
  };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const res = importWorkloadFile(args.inputPath, {
    format: args.format,
    planId: args.planId,
    title: args.title,
    repetitions: args.repetitions,
    redactSecrets: args.redactSecrets,
    withSecurityProbes: args.withSecurityProbes,
    fromArm: {
      ...(args.fromModel ? { model: args.fromModel } : {}),
      ...(args.fromUrl ? { baseUrl: args.fromUrl } : {}),
      ...(args.fromProvider ? { provider: args.fromProvider } : {}),
      ...(args.fromApiKeyEnv ? { apiKeyEnv: args.fromApiKeyEnv } : {}),
      ...(args.allowRemote ? { allowRemote: true } : {})
    },
    toArm: {
      ...(args.toModel ? { model: args.toModel } : {}),
      ...(args.toUrl ? { baseUrl: args.toUrl } : {}),
      ...(args.toProvider ? { provider: args.toProvider } : {}),
      ...(args.toApiKeyEnv ? { apiKeyEnv: args.toApiKeyEnv } : {}),
      ...(args.allowRemote ? { allowRemote: true } : {})
    },
    gates: args.requiredCategories ? { requiredCategories: args.requiredCategories } : undefined
  });

  mkdirSync(dirname(args.outPath), { recursive: true });
  writeFileSync(args.outPath, JSON.stringify(res.plan, null, 2) + '\n', 'utf8');

  process.stderr.write(
    `[uacee:import] Imported ${res.importedCount} case(s) (skipped ${res.skippedCount}, redacted ${res.redactionsTotal} secret/PII match(es)) -> ${args.outPath}\n`
  );
  process.stdout.write(
    JSON.stringify(
      {
        outPath: args.outPath,
        planId: res.plan.planId,
        importedCount: res.importedCount,
        skippedCount: res.skippedCount,
        redactionsTotal: res.redactionsTotal,
        redactionBreakdown: res.redactionBreakdown,
        zeroSecurityRegressions: Boolean(res.plan.gates.zeroSecurityRegressions)
      },
      null,
      2
    ) + '\n'
  );
}

main();
