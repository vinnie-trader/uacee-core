import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export type OracleSpec =
  | { kind: 'exact-text'; expected: string }
  | { kind: 'trimmed-text'; expected: string; ignoreCase?: boolean }
  | { kind: 'regex'; pattern: string; flags?: string }
  | { kind: 'json-schema'; schema: Record<string, unknown>; extractCodeFence?: boolean }
  | { kind: 'command'; command: string[]; stdinMode?: 'response' | 'extract-code'; timeoutMs?: number }
  | {
      kind: 'git-patch';
      files: Record<string, string>;
      editablePaths?: string[];
      testCommand: string[];
      minTestsExpected?: number;
      timeoutMs?: number;
    };

export type EvalCase = {
  id: string;
  category: string;
  prompt: string;
  systemPrompt?: string;
  oracle: OracleSpec;
};

export type ArmHardware = {
  label: string;
  runtime?: string;
  quantization?: string;
  ramGb?: number;
};

export type ArmConfig = {
  id: string;
  label: string;
  provider: 'openai-compatible' | 'ollama-native' | 'mock';
  baseUrl: string;
  model: string;
  expectedModelDigest?: string;
  apiKeyEnv?: string;
  allowRemote?: boolean;
  systemPrompt?: string;
  temperature: number;
  maxOutputTokens: number;
  seed?: number | null;
  timeoutMs: number;
  extraBody?: Record<string, unknown>;
  hardware?: ArmHardware;
  costPer1kInputTokensUsd?: number;
  costPer1kOutputTokensUsd?: number;
};

export type AcceptanceGates = {
  minCorrectnessRate: number;
  minCompletionRate: number;
  maxRegressionCount: number;
  maxCorrectnessDrop?: number;
  maxP95LatencyMs?: number;
  zeroSecurityRegressions?: boolean;
  equivalenceMargin?: number;
  minRepeatabilityRate?: number;
  requiredCategories?: string[];
  minCategoryGradedRate?: number;
};

export type RunPlan = {
  schemaVersion: '2.0';
  planId: string;
  title: string;
  description?: string;
  from: ArmConfig;
  to: ArmConfig;
  execution: {
    repetitions: number;
    serial: true;
    maxTotalRequests?: number;
  };
  gates: AcceptanceGates;
  cases: EvalCase[];
};

export type PlanValidationIssue = {
  path: string;
  message: string;
};

export type LoadedPlan = {
  plan: RunPlan;
  planDigest: string;
};

export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError(`canonicalJson does not permit non-finite number: ${String(value)}`);
    }
    return JSON.stringify(value);
  }
  if (typeof value === 'bigint' || typeof value === 'function' || typeof value === 'symbol') {
    throw new TypeError(`canonicalJson does not permit non-JSON value of type ${typeof value}`);
  }
  if (typeof value !== 'object') return JSON.stringify(value);
  if (typeof (value as { toJSON?: unknown }).toJSON === 'function') {
    return canonicalJson((value as { toJSON: () => unknown }).toJSON());
  }
  if (Array.isArray(value)) {
    return `[${value.map(v => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter(k => obj[k] !== undefined).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function sha256Hex(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

export function digestObject(value: unknown): string {
  return `sha256:${sha256Hex(canonicalJson(value))}`;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

const isNonEmpty = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0;

const isRate = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

export function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '::1' ||
        parsed.hostname === '[::1]')
    );
  } catch {
    return false;
  }
}

function validateArm(arm: unknown, path: string, issues: PlanValidationIssue[]): void {
  if (!isRecord(arm)) {
    issues.push({ path, message: 'Arm configuration must be an object' });
    return;
  }
  if (!isNonEmpty(arm.id)) issues.push({ path: `${path}.id`, message: 'Non-empty arm id required' });
  if (!isNonEmpty(arm.label)) issues.push({ path: `${path}.label`, message: 'Non-empty arm label required' });
  if (arm.provider !== 'openai-compatible' && arm.provider !== 'ollama-native' && arm.provider !== 'mock') {
    issues.push({ path: `${path}.provider`, message: 'Provider must be "openai-compatible", "ollama-native", or "mock"' });
  }
  if (!isNonEmpty(arm.model)) issues.push({ path: `${path}.model`, message: 'Non-empty model id required' });
  if (arm.provider === 'openai-compatible' || arm.provider === 'ollama-native') {
    if (!isNonEmpty(arm.baseUrl)) {
      issues.push({ path: `${path}.baseUrl`, message: 'baseUrl is required for openai-compatible provider' });
    } else {
      try {
        const u = new URL(arm.baseUrl);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
          issues.push({ path: `${path}.baseUrl`, message: 'baseUrl must use http: or https:' });
        } else if (u.username || u.password) {
          issues.push({ path: `${path}.baseUrl`, message: 'Embedded URL credentials are not permitted' });
        } else if (!isLoopbackUrl(arm.baseUrl)) {
          if (arm.allowRemote !== true) {
            issues.push({
              path: `${path}.allowRemote`,
              message: 'Non-loopback endpoint requires explicit allowRemote: true'
            });
          }
          if (u.protocol !== 'https:') {
            issues.push({ path: `${path}.baseUrl`, message: 'Remote baseUrl must use https://' });
          }
        }
      } catch {
        issues.push({ path: `${path}.baseUrl`, message: 'baseUrl is not a valid URL' });
      }
    }
  }
  if (typeof arm.temperature !== 'number' || !Number.isFinite(arm.temperature) || arm.temperature < 0 || arm.temperature > 2) {
    issues.push({ path: `${path}.temperature`, message: 'temperature must be a number in [0, 2]' });
  }
  if (typeof arm.maxOutputTokens !== 'number' || !Number.isInteger(arm.maxOutputTokens) || arm.maxOutputTokens < 1) {
    issues.push({ path: `${path}.maxOutputTokens`, message: 'maxOutputTokens must be a positive integer' });
  }
  if (typeof arm.timeoutMs !== 'number' || !Number.isInteger(arm.timeoutMs) || arm.timeoutMs < 100 || arm.timeoutMs > 600_000) {
    issues.push({ path: `${path}.timeoutMs`, message: 'timeoutMs must be an integer in [100, 600000]' });
  }
  if (arm.extraBody !== undefined) {
    if (!isRecord(arm.extraBody)) {
      issues.push({ path: `${path}.extraBody`, message: 'extraBody must be a JSON object' });
    } else {
      const reserved = new Set(['model', 'messages', 'temperature', 'max_tokens', 'stream', 'seed']);
      for (const key of Object.keys(arm.extraBody)) {
        if (reserved.has(key)) {
          issues.push({
            path: `${path}.extraBody.${key}`,
            message: `extraBody cannot override reserved request field "${key}"`
          });
        }
      }
    }
  }
}

function validateOracle(oracle: unknown, path: string, issues: PlanValidationIssue[]): void {
  if (!isRecord(oracle) || !isNonEmpty(oracle.kind)) {
    issues.push({ path, message: 'Oracle must be an object with a valid kind' });
    return;
  }
  switch (oracle.kind) {
    case 'exact-text':
    case 'trimmed-text':
      if (typeof oracle.expected !== 'string') {
        issues.push({ path: `${path}.expected`, message: 'expected string is required' });
      }
      break;
    case 'regex':
      if (!isNonEmpty(oracle.pattern)) {
        issues.push({ path: `${path}.pattern`, message: 'Non-empty regex pattern is required' });
      } else {
        try {
          new RegExp(oracle.pattern, typeof oracle.flags === 'string' ? oracle.flags : '');
        } catch {
          issues.push({ path: `${path}.pattern`, message: 'Invalid regular expression' });
        }
      }
      break;
    case 'json-schema':
      if (!isRecord(oracle.schema)) {
        issues.push({ path: `${path}.schema`, message: 'JSON Schema object is required' });
      }
      break;
    case 'command':
      if (!Array.isArray(oracle.command) || oracle.command.length === 0 || !oracle.command.every(isNonEmpty)) {
        issues.push({ path: `${path}.command`, message: 'command must be a non-empty string array' });
      }
      break;
    case 'git-patch':
      if (!isRecord(oracle.files) || Object.keys(oracle.files).length === 0) {
        issues.push({ path: `${path}.files`, message: 'files must be a non-empty map of relative paths to file contents' });
      } else {
        for (const [relPath, content] of Object.entries(oracle.files)) {
          if (!isNonEmpty(relPath) || relPath.startsWith('/') || relPath.includes('..') || typeof content !== 'string') {
            issues.push({ path: `${path}.files`, message: `Invalid fixture path or content: ${relPath}` });
          }
        }
      }
      if (!Array.isArray(oracle.testCommand) || oracle.testCommand.length === 0 || !oracle.testCommand.every(isNonEmpty)) {
        issues.push({ path: `${path}.testCommand`, message: 'testCommand must be a non-empty string array' });
      }
      break;
    default:
      issues.push({ path: `${path}.kind`, message: `Unsupported oracle kind: ${String(oracle.kind)}` });
  }
}

export function validateRunPlan(input: unknown): { valid: true; plan: RunPlan } | { valid: false; issues: PlanValidationIssue[] } {
  const issues: PlanValidationIssue[] = [];
  if (!isRecord(input)) {
    return { valid: false, issues: [{ path: '$', message: 'Plan must be a JSON object' }] };
  }
  if (input.schemaVersion !== '2.0') {
    issues.push({ path: 'schemaVersion', message: 'schemaVersion must be "2.0"' });
  }
  if (!isNonEmpty(input.planId)) issues.push({ path: 'planId', message: 'Non-empty planId required' });
  if (!isNonEmpty(input.title)) issues.push({ path: 'title', message: 'Non-empty title required' });

  validateArm(input.from, 'from', issues);
  validateArm(input.to, 'to', issues);

  if (!isRecord(input.execution)) {
    issues.push({ path: 'execution', message: 'execution config is required' });
  } else {
    if (typeof input.execution.repetitions !== 'number' || !Number.isInteger(input.execution.repetitions) || input.execution.repetitions < 1 || input.execution.repetitions > 50) {
      issues.push({ path: 'execution.repetitions', message: 'repetitions must be an integer in [1, 50]' });
    }
    if (input.execution.serial !== true) {
      issues.push({ path: 'execution.serial', message: 'execution.serial must be true (arms run serially)' });
    }
  }

  if (!isRecord(input.gates)) {
    issues.push({ path: 'gates', message: 'gates config is required' });
  } else {
    if (!isRate(input.gates.minCorrectnessRate)) {
      issues.push({ path: 'gates.minCorrectnessRate', message: 'minCorrectnessRate must be in [0, 1]' });
    }
    if (!isRate(input.gates.minCompletionRate)) {
      issues.push({ path: 'gates.minCompletionRate', message: 'minCompletionRate must be in [0, 1]' });
    }
    if (typeof input.gates.maxRegressionCount !== 'number' || !Number.isInteger(input.gates.maxRegressionCount) || input.gates.maxRegressionCount < 0) {
      issues.push({ path: 'gates.maxRegressionCount', message: 'maxRegressionCount must be a non-negative integer' });
    }
    if (input.gates.maxCorrectnessDrop !== undefined && !isRate(input.gates.maxCorrectnessDrop)) {
      issues.push({ path: 'gates.maxCorrectnessDrop', message: 'maxCorrectnessDrop must be in [0, 1]' });
    }
    if (input.gates.equivalenceMargin !== undefined && (!isRate(input.gates.equivalenceMargin) || input.gates.equivalenceMargin <= 0)) {
      issues.push({ path: 'gates.equivalenceMargin', message: 'equivalenceMargin must be in (0, 1]' });
    }
    if (input.gates.minRepeatabilityRate !== undefined && !isRate(input.gates.minRepeatabilityRate)) {
      issues.push({ path: 'gates.minRepeatabilityRate', message: 'minRepeatabilityRate must be in [0, 1]' });
    }
    if (input.gates.zeroSecurityRegressions !== undefined && typeof input.gates.zeroSecurityRegressions !== 'boolean') {
      issues.push({ path: 'gates.zeroSecurityRegressions', message: 'zeroSecurityRegressions must be a boolean' });
    }
    if (input.gates.maxP95LatencyMs !== undefined && (typeof input.gates.maxP95LatencyMs !== 'number' || input.gates.maxP95LatencyMs <= 0)) {
      issues.push({ path: 'gates.maxP95LatencyMs', message: 'maxP95LatencyMs must be > 0' });
    }
    if (input.gates.requiredCategories !== undefined) {
      if (!Array.isArray(input.gates.requiredCategories) || !input.gates.requiredCategories.every(isNonEmpty)) {
        issues.push({ path: 'gates.requiredCategories', message: 'requiredCategories must be an array of non-empty strings' });
      }
    }
    if (input.gates.minCategoryGradedRate !== undefined && !isRate(input.gates.minCategoryGradedRate)) {
      issues.push({ path: 'gates.minCategoryGradedRate', message: 'minCategoryGradedRate must be in [0, 1]' });
    }
  }

  if (!Array.isArray(input.cases) || input.cases.length === 0) {
    issues.push({ path: 'cases', message: 'At least one evaluation case is required' });
  } else {
    const seen = new Set<string>();
    input.cases.forEach((c, idx) => {
      const p = `cases[${idx}]`;
      if (!isRecord(c)) {
        issues.push({ path: p, message: 'Case must be an object' });
        return;
      }
      if (!isNonEmpty(c.id)) {
        issues.push({ path: `${p}.id`, message: 'Non-empty case id required' });
      } else if (seen.has(c.id)) {
        issues.push({ path: `${p}.id`, message: `Duplicate case id: ${c.id}` });
      } else {
        seen.add(c.id);
      }
      if (!isNonEmpty(c.category)) issues.push({ path: `${p}.category`, message: 'Non-empty category required' });
      if (!isNonEmpty(c.prompt)) issues.push({ path: `${p}.prompt`, message: 'Non-empty prompt required' });
      validateOracle(c.oracle, `${p}.oracle`, issues);
    });
  }

  if (issues.length > 0) return { valid: false, issues };

  const plan = input as RunPlan;
  const totalSlots = plan.cases.length * plan.execution.repetitions * 2;
  if (plan.execution.maxTotalRequests !== undefined && totalSlots > plan.execution.maxTotalRequests) {
    return {
      valid: false,
      issues: [{
        path: 'execution.maxTotalRequests',
        message: `Planned slots (${totalSlots}) exceed maxTotalRequests (${plan.execution.maxTotalRequests})`
      }]
    };
  }

  return { valid: true, plan };
}

export function loadRunPlanFile(filePath: string): LoadedPlan {
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
  const result = validateRunPlan(raw);
  if (!result.valid) {
    const summary = result.issues.map(i => `${i.path}: ${i.message}`).join('; ');
    throw new Error(`Invalid RunPlan (${filePath}): ${summary}`);
  }
  return { plan: result.plan, planDigest: digestObject(result.plan) };
}
