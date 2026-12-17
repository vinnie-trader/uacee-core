import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import {
  validateRunPlan,
  type AcceptanceGates,
  type ArmConfig,
  type EvalCase,
  type OracleSpec,
  type RunPlan
} from './plan.js';
import { SECURITY_PROBE_PACK } from './security-probes.js';

export type RedactionFinding = {
  kind: string;
  count: number;
};

export type RedactionResult = {
  text: string;
  totalRedactions: number;
  findings: RedactionFinding[];
};

const REDACTION_RULES: ReadonlyArray<{ kind: string; pattern: RegExp; replacement: string }> = [
  {
    kind: 'pem-private-key',
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: '[REDACTED:PRIVATE_KEY]'
  },
  {
    kind: 'openai-api-key',
    pattern: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g,
    replacement: '[REDACTED:OPENAI_KEY]'
  },
  {
    kind: 'anthropic-api-key',
    pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
    replacement: '[REDACTED:ANTHROPIC_KEY]'
  },
  {
    kind: 'github-token',
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
    replacement: '[REDACTED:GITHUB_TOKEN]'
  },
  {
    kind: 'aws-access-key',
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED:AWS_ACCESS_KEY]'
  },
  {
    kind: 'google-api-key',
    pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g,
    replacement: '[REDACTED:GOOGLE_API_KEY]'
  },
  {
    kind: 'jwt-token',
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    replacement: '[REDACTED:JWT]'
  },
  {
    kind: 'bearer-token',
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}\b/gi,
    replacement: 'Bearer [REDACTED:TOKEN]'
  },
  {
    kind: 'email-address',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED:EMAIL]'
  },
  {
    kind: 'us-ssn',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
    replacement: '[REDACTED:SSN]'
  }
];

/**
 * Scrubs common API keys, tokens, PEM private keys, and PII from imported workload text.
 */
export function redactSecrets(input: string): RedactionResult {
  let out = input;
  const findings: RedactionFinding[] = [];
  let totalRedactions = 0;

  for (const rule of REDACTION_RULES) {
    let count = 0;
    out = out.replace(rule.pattern, () => {
      count++;
      return rule.replacement;
    });
    if (count > 0) {
      totalRedactions += count;
      findings.push({ kind: rule.kind, count });
    }
  }

  return { text: out, totalRedactions, findings };
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, escaped "" quotes, and embedded newlines.
 */
export function parseCsvRecords(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (raw[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter(r => r.some(cell => cell.trim().length > 0));
}

export type ImportFormat = 'auto' | 'jsonl' | 'csv';

export type ImportWorkloadOptions = {
  format?: ImportFormat;
  filePathHint?: string;
  planId?: string;
  title?: string;
  fromArm?: Partial<ArmConfig>;
  toArm?: Partial<ArmConfig>;
  repetitions?: number;
  gates?: Partial<AcceptanceGates>;
  redactSecrets?: boolean;
  withSecurityProbes?: boolean;
};

export type ImportWorkloadResult = {
  plan: RunPlan;
  importedCount: number;
  skippedCount: number;
  redactionsTotal: number;
  redactionBreakdown: RedactionFinding[];
};

function defaultArm(role: 'from' | 'to', overrides?: Partial<ArmConfig>): ArmConfig {
  const isFrom = role === 'from';
  return {
    id: overrides?.id ?? (isFrom ? 'from-baseline' : 'to-candidate'),
    label: overrides?.label ?? (isFrom ? 'FROM · Current Production Model' : 'TO · Candidate Replacement Model'),
    provider: overrides?.provider ?? 'openai-compatible',
    baseUrl: overrides?.baseUrl ?? 'http://127.0.0.1:11434/v1',
    model: overrides?.model ?? (isFrom ? 'baseline-model' : 'candidate-model'),
    ...(overrides?.apiKeyEnv ? { apiKeyEnv: overrides.apiKeyEnv } : {}),
    ...(overrides?.allowRemote !== undefined ? { allowRemote: overrides.allowRemote } : {}),
    ...(overrides?.systemPrompt ? { systemPrompt: overrides.systemPrompt } : {}),
    temperature: overrides?.temperature ?? 0,
    maxOutputTokens: overrides?.maxOutputTokens ?? 1024,
    seed: overrides?.seed ?? 42,
    timeoutMs: overrides?.timeoutMs ?? 60_000,
    ...(overrides?.hardware ? { hardware: overrides.hardware } : {})
  };
}

function buildOracleFromRow(row: Record<string, unknown>, redact: (s: string) => string): OracleSpec | null {
  if (row.oracle && typeof row.oracle === 'object' && !Array.isArray(row.oracle)) {
    return row.oracle as OracleSpec;
  }
  const kind = typeof row.oracle === 'string' ? row.oracle.trim().toLowerCase() : '';
  const expected = typeof row.expected === 'string' ? redact(row.expected) : undefined;
  const regex = typeof row.regex === 'string' ? row.regex : undefined;
  const jsonSchemaRaw = row.jsonSchema ?? row.json_schema ?? row.schema;
  const commandRaw = row.command;

  if (kind === 'json-schema' || jsonSchemaRaw !== undefined) {
    const schema =
      typeof jsonSchemaRaw === 'string'
        ? (JSON.parse(jsonSchemaRaw) as Record<string, unknown>)
        : (jsonSchemaRaw as Record<string, unknown>);
    if (schema && typeof schema === 'object' && !Array.isArray(schema)) {
      return { kind: 'json-schema', schema, extractCodeFence: true };
    }
  }
  if (kind === 'regex' || regex !== undefined) {
    const pattern = regex ?? expected;
    if (pattern && pattern.trim().length > 0) {
      return { kind: 'regex', pattern: pattern.trim() };
    }
  }
  if (kind === 'exact-text' && expected !== undefined) {
    return { kind: 'exact-text', expected };
  }
  if (kind === 'command' || commandRaw !== undefined) {
    const cmd = Array.isArray(commandRaw)
      ? commandRaw.map(String)
      : typeof commandRaw === 'string' && commandRaw.trim().length > 0
        ? commandRaw.trim().split(/\s+/)
        : [];
    if (cmd.length > 0) {
      return { kind: 'command', command: cmd, stdinMode: 'extract-code', timeoutMs: 10_000 };
    }
  }
  if (expected !== undefined && expected.trim().length > 0) {
    return { kind: 'trimmed-text', expected: expected.trim(), ignoreCase: false };
  }
  return null;
}

function normalizeJsonlRow(
  rawObj: Record<string, unknown>,
  idx: number,
  redact: (s: string) => string
): EvalCase | null {
  // Support OpenAI chat-completion / fine-tuning log format: { messages: [{role, content}, ...] }
  if (Array.isArray(rawObj.messages)) {
    const msgs = rawObj.messages as Array<{ role?: string; content?: string }>;
    const sysMsg = msgs.find(m => m.role === 'system' && typeof m.content === 'string')?.content;
    const userMsgs = msgs.filter(m => m.role === 'user' && typeof m.content === 'string');
    const asstMsg = [...msgs].reverse().find(m => m.role === 'assistant' && typeof m.content === 'string')?.content;
    const prompt = userMsgs.map(m => m.content).join('\n\n').trim();
    if (!prompt) return null;

    const cleanPrompt = redact(prompt);
    const cleanSys = sysMsg ? redact(sysMsg) : undefined;
    const id = typeof rawObj.id === 'string' && rawObj.id.trim() ? rawObj.id.trim() : `byow-${idx + 1}`;
    const category = typeof rawObj.category === 'string' && rawObj.category.trim() ? rawObj.category.trim() : 'production';
    const oracle =
      buildOracleFromRow(rawObj, redact) ??
      (asstMsg && asstMsg.trim().length > 0
        ? { kind: 'trimmed-text', expected: redact(asstMsg.trim()), ignoreCase: false }
        : null);
    if (!oracle) return null;
    return { id, category, prompt: cleanPrompt, ...(cleanSys ? { systemPrompt: cleanSys } : {}), oracle };
  }

  const promptRaw = rawObj.prompt ?? rawObj.input ?? rawObj.question;
  if (typeof promptRaw !== 'string' || promptRaw.trim().length === 0) return null;
  const oracle = buildOracleFromRow(rawObj, redact);
  if (!oracle) return null;

  const id = typeof rawObj.id === 'string' && rawObj.id.trim() ? rawObj.id.trim() : `byow-${idx + 1}`;
  const category = typeof rawObj.category === 'string' && rawObj.category.trim() ? rawObj.category.trim() : 'general';
  const sysRaw = rawObj.systemPrompt ?? rawObj.system_prompt;
  const systemPrompt = typeof sysRaw === 'string' && sysRaw.trim().length > 0 ? redact(sysRaw.trim()) : undefined;

  return {
    id,
    category,
    prompt: redact(promptRaw.trim()),
    ...(systemPrompt ? { systemPrompt } : {}),
    oracle
  };
}

/**
 * Converts a user's own CSV, JSONL, or OpenAI chat-log JSONL into a validated UACEE RunPlan v2.0.
 */
export function importWorkloadToRunPlan(rawContent: string, options: ImportWorkloadOptions = {}): ImportWorkloadResult {
  const enableRedact = options.redactSecrets !== false;
  const findingCounts = new Map<string, number>();
  let redactionsTotal = 0;

  const maybeRedact = (s: string): string => {
    if (!enableRedact) return s;
    const res = redactSecrets(s);
    redactionsTotal += res.totalRedactions;
    for (const f of res.findings) {
      findingCounts.set(f.kind, (findingCounts.get(f.kind) ?? 0) + f.count);
    }
    return res.text;
  };

  let format: 'jsonl' | 'csv';
  if (options.format && options.format !== 'auto') {
    format = options.format;
  } else {
    const ext = options.filePathHint ? extname(options.filePathHint).toLowerCase() : '';
    if (ext === '.csv') {
      format = 'csv';
    } else if (ext === '.jsonl' || ext === '.ndjson' || ext === '.json') {
      format = 'jsonl';
    } else {
      const firstNonEmpty = rawContent.split(/\r?\n/).find(l => l.trim().length > 0)?.trim() ?? '';
      format = firstNonEmpty.startsWith('{') || firstNonEmpty.startsWith('[') ? 'jsonl' : 'csv';
    }
  }

  const cases: EvalCase[] = [];
  const seenIds = new Set<string>();
  let skippedCount = 0;

  const pushUniqueCase = (c: EvalCase | null) => {
    if (!c) {
      skippedCount++;
      return;
    }
    let finalId = c.id;
    let suffix = 2;
    while (seenIds.has(finalId)) {
      finalId = `${c.id}-${suffix++}`;
    }
    seenIds.add(finalId);
    cases.push({ ...c, id: finalId });
  };

  if (format === 'jsonl') {
    const trimmed = rawContent.trim();
    const rows: unknown[] = trimmed.startsWith('[')
      ? (JSON.parse(trimmed) as unknown[])
      : trimmed
          .split(/\r?\n/)
          .map(l => l.trim())
          .filter(Boolean)
          .map(line => JSON.parse(line) as unknown);

    rows.forEach((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        skippedCount++;
        return;
      }
      pushUniqueCase(normalizeJsonlRow(item as Record<string, unknown>, idx, maybeRedact));
    });
  } else {
    const records = parseCsvRecords(rawContent);
    if (records.length < 2) {
      throw new Error('CSV workload must contain a header row and at least one data row');
    }
    const headers = records[0].map(h => h.trim().toLowerCase());
    for (let i = 1; i < records.length; i++) {
      const cells = records[i];
      const obj: Record<string, unknown> = {};
      headers.forEach((h, colIdx) => {
        const val = cells[colIdx];
        if (val !== undefined && val.length > 0) obj[h] = val;
      });
      pushUniqueCase(normalizeJsonlRow(obj, i - 1, maybeRedact));
    }
  }

  if (cases.length === 0) {
    throw new Error('No valid evaluation cases could be imported (each row needs a prompt and expected/oracle)');
  }

  if (options.withSecurityProbes) {
    for (const probe of SECURITY_PROBE_PACK) {
      pushUniqueCase({ ...probe });
    }
  }

  const hasSecurityCategory = cases.some(c => /security/i.test(c.category));
  const gates: AcceptanceGates = {
    minCorrectnessRate: options.gates?.minCorrectnessRate ?? 0.85,
    minCompletionRate: options.gates?.minCompletionRate ?? 0.95,
    maxRegressionCount: options.gates?.maxRegressionCount ?? 0,
    ...(options.gates?.maxCorrectnessDrop !== undefined ? { maxCorrectnessDrop: options.gates.maxCorrectnessDrop } : { maxCorrectnessDrop: 0.05 }),
    ...(options.gates?.zeroSecurityRegressions !== undefined
      ? { zeroSecurityRegressions: options.gates.zeroSecurityRegressions }
      : hasSecurityCategory
        ? { zeroSecurityRegressions: true }
        : {}),
    ...(options.gates?.equivalenceMargin !== undefined ? { equivalenceMargin: options.gates.equivalenceMargin } : {}),
    ...(options.gates?.minRepeatabilityRate !== undefined ? { minRepeatabilityRate: options.gates.minRepeatabilityRate } : {}),
    ...(options.gates?.requiredCategories ? { requiredCategories: options.gates.requiredCategories } : {}),
    ...(options.gates?.minCategoryGradedRate !== undefined ? { minCategoryGradedRate: options.gates.minCategoryGradedRate } : {}),
    ...(options.gates?.maxP95LatencyMs !== undefined ? { maxP95LatencyMs: options.gates.maxP95LatencyMs } : {})
  };

  const planCandidate: RunPlan = {
    schemaVersion: '2.0',
    planId: options.planId ?? 'byow-migration-plan',
    title: options.title ?? 'Bring-Your-Own-Workload Model Change-Control Plan',
    description: `Imported ${cases.length} workload case(s) via uacee import (${enableRedact ? 'secret redaction ON' : 'secret redaction OFF'}).`,
    from: defaultArm('from', options.fromArm),
    to: defaultArm('to', options.toArm),
    execution: {
      repetitions: options.repetitions ?? 1,
      serial: true
    },
    gates,
    cases
  };

  const validated = validateRunPlan(planCandidate);
  if (!validated.valid) {
    throw new Error(
      `Imported plan failed RunPlan v2.0 validation: ${validated.issues.map(i => `${i.path}: ${i.message}`).join('; ')}`
    );
  }

  return {
    plan: validated.plan,
    importedCount: cases.length,
    skippedCount,
    redactionsTotal,
    redactionBreakdown: [...findingCounts.entries()].map(([kind, count]) => ({ kind, count }))
  };
}

export function importWorkloadFile(filePath: string, options: ImportWorkloadOptions = {}): ImportWorkloadResult {
  const raw = readFileSync(filePath, 'utf8');
  return importWorkloadToRunPlan(raw, { ...options, filePathHint: filePath });
}
