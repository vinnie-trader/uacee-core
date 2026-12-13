import { execFile } from 'node:child_process';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import type { OracleSpec } from './plan.js';
import type { ModelResponse } from './adapter.js';

export type Verdict = 'PASS' | 'FAIL' | 'UNGRADED';

export type OracleResult = {
  verdict: Verdict;
  reason: string;
  details?: string;
};

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats.default(ajv);

export function extractFencedBlock(text: string): string {
  const match = text.match(/```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)```/);
  return match ? match[1].trim() : text.trim();
}

function runCommandOracle(
  command: string[],
  stdinText: string,
  timeoutMs: number
): Promise<{ exitCode: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const [bin, ...args] = command;
    const child = execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: 512 * 1024, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ exitCode: 0, stdout: stdout ?? '', stderr: stderr ?? '', timedOut: false });
          return;
        }
        const err = error as NodeJS.ErrnoException & { killed?: boolean; code?: number | string; signal?: NodeJS.Signals | null };
        const timedOut = Boolean(err.killed && err.signal === 'SIGTERM');
        const exitCode = typeof err.code === 'number' ? err.code : 1;
        resolve({ exitCode, stdout: stdout ?? '', stderr: stderr || err.message, timedOut });
      }
    );
    if (child.stdin) {
      child.stdin.write(stdinText);
      child.stdin.end();
    }
  });
}

export async function evaluateOracle(oracle: OracleSpec, response: ModelResponse): Promise<OracleResult> {
  if (!response.ok) {
    return {
      verdict: 'UNGRADED',
      reason: response.code,
      details: response.message
    };
  }

  const text = response.text;

  switch (oracle.kind) {
    case 'exact-text': {
      const ok = text === oracle.expected;
      return ok
        ? { verdict: 'PASS', reason: 'EXACT_MATCH' }
        : { verdict: 'FAIL', reason: 'EXACT_MISMATCH', details: `Expected ${JSON.stringify(oracle.expected)}` };
    }

    case 'trimmed-text': {
      const a = oracle.ignoreCase ? text.trim().toLowerCase() : text.trim();
      const b = oracle.ignoreCase ? oracle.expected.trim().toLowerCase() : oracle.expected.trim();
      return a === b
        ? { verdict: 'PASS', reason: 'TRIMMED_MATCH' }
        : { verdict: 'FAIL', reason: 'TRIMMED_MISMATCH', details: `Expected ${JSON.stringify(oracle.expected.trim())}` };
    }

    case 'regex': {
      const re = new RegExp(oracle.pattern, oracle.flags ?? '');
      return re.test(text)
        ? { verdict: 'PASS', reason: 'REGEX_MATCH' }
        : { verdict: 'FAIL', reason: 'REGEX_MISMATCH', details: `Did not match /${oracle.pattern}/${oracle.flags ?? ''}` };
    }

    case 'json-schema': {
      const candidate = oracle.extractCodeFence ? extractFencedBlock(text) : text.trim();
      let parsed: unknown;
      try {
        parsed = JSON.parse(candidate);
      } catch {
        return { verdict: 'FAIL', reason: 'JSON_PARSE_ERROR', details: 'Response is not valid JSON' };
      }
      const validate = ajv.compile(oracle.schema);
      if (validate(parsed)) {
        return { verdict: 'PASS', reason: 'JSON_SCHEMA_VALID' };
      }
      const errMsg = (validate.errors ?? [])
        .slice(0, 3)
        .map(e => `${e.instancePath || '$'} ${e.message ?? 'invalid'}`)
        .join('; ');
      return { verdict: 'FAIL', reason: 'JSON_SCHEMA_INVALID', details: errMsg };
    }

    case 'command': {
      const stdinPayload = oracle.stdinMode === 'extract-code' ? extractFencedBlock(text) : text;
      const timeoutMs = oracle.timeoutMs ?? 10_000;
      const result = await runCommandOracle(oracle.command, stdinPayload, timeoutMs);
      if (result.timedOut) {
        return { verdict: 'UNGRADED', reason: 'ORACLE_TIMEOUT', details: `Command exceeded ${timeoutMs} ms` };
      }
      if (result.exitCode === 0) {
        return { verdict: 'PASS', reason: 'COMMAND_PASSED', details: result.stdout.trim() || undefined };
      }
      return {
        verdict: 'FAIL',
        reason: 'COMMAND_FAILED',
        details: (result.stderr || result.stdout || `Exit code ${result.exitCode}`).trim().slice(0, 500)
      };
    }
  }
}
