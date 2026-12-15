import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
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

function buildScrubbedEnv(workDir?: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    HOME: workDir ?? tmpdir(),
    TMPDIR: workDir ?? tmpdir(),
    LANG: 'C.UTF-8',
    PYTHONDONTWRITEBYTECODE: '1'
  };
}

function runCommandOracle(
  command: string[],
  stdinText: string,
  timeoutMs: number,
  cwd?: string
): Promise<{ exitCode: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolvePromise) => {
    const [bin, ...args] = command;
    const child = execFile(
      bin,
      args,
      {
        timeout: timeoutMs,
        maxBuffer: 512 * 1024,
        encoding: 'utf8',
        env: buildScrubbedEnv(cwd),
        cwd: cwd ?? tmpdir()
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolvePromise({ exitCode: 0, stdout: stdout ?? '', stderr: stderr ?? '', timedOut: false });
          return;
        }
        const err = error as NodeJS.ErrnoException & { killed?: boolean; code?: number | string; signal?: NodeJS.Signals | null };
        const timedOut = Boolean(err.killed && err.signal === 'SIGTERM');
        const exitCode = typeof err.code === 'number' ? err.code : 1;
        resolvePromise({ exitCode, stdout: stdout ?? '', stderr: stderr || err.message, timedOut });
      }
    );
    if (child.stdin) {
      child.stdin.write(stdinText);
      child.stdin.end();
    }
  });
}

function hasSymlinkInside(dir: string): boolean {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const st = lstatSync(full);
    if (st.isSymbolicLink()) return true;
    if (st.isDirectory()) {
      if (hasSymlinkInside(full)) return true;
    }
  }
  return false;
}

function extractDiffTargetPaths(diffText: string): string[] {
  const paths: string[] = [];
  for (const line of diffText.split(/\r?\n/)) {
    const m = line.match(/^(?:\+\+\+|---)\s+[ab]\/(.+)$/);
    if (m && m[1] !== '/dev/null') {
      paths.push(m[1].trim());
    }
  }
  return [...new Set(paths)];
}

function applySearchReplaceEdits(
  workDir: string,
  rootReal: string,
  allowedPaths: Set<string>,
  rawText: string
): { ok: true; appliedCount: number } | { ok: false; message: string } {
  const blockRegex =
    /(?:^|\n)(?:FILE:\s*)?([^\n`<>]+?)\s*\r?\n(?:```[a-zA-Z0-9_-]*\r?\n)?<<<<<<< SEARCH\r?\n([\s\S]*?)\r?\n=======\r?\n([\s\S]*?)\r?\n>>>>>>> REPLACE/g;
  let match: RegExpExecArray | null;
  let appliedCount = 0;

  while ((match = blockRegex.exec(rawText)) !== null) {
    const relPath = match[1].trim().replace(/^`|`$/g, '').replace(/^a\//, '').replace(/^b\//, '');
    const searchStr = match[2];
    const replaceStr = match[3];
    if (!allowedPaths.has(relPath)) {
      return { ok: false, message: `Edit target not in editablePaths allowlist: ${relPath}` };
    }
    const target = resolve(workDir, relPath);
    if (!existsSync(target) || lstatSync(target).isSymbolicLink()) {
      return { ok: false, message: `Target file missing or symlink: ${relPath}` };
    }
    const targetReal = realpathSync(target);
    if (!targetReal.startsWith(`${rootReal}/`)) {
      return { ok: false, message: `Unsafe edit path: ${relPath}` };
    }
    const current = readFileSync(targetReal, 'utf8');
    if (!current.includes(searchStr)) {
      return { ok: false, message: `SEARCH block not found in ${relPath}` };
    }
    // Function replacer avoids interpreting $&, $$, $1 patterns in model code
    writeFileSync(targetReal, current.replace(searchStr, () => replaceStr), 'utf8');
    appliedCount++;
  }

  if (appliedCount === 0) {
    return { ok: false, message: 'No valid FILE + SEARCH/REPLACE blocks found' };
  }
  return { ok: true, appliedCount };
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

    case 'git-patch': {
      const timeoutMs = oracle.timeoutMs ?? 15_000;
      const patchRaw = extractFencedBlock(text);
      const patchText = patchRaw.endsWith('\n') ? patchRaw : `${patchRaw}\n`;
      if (!patchText.trim()) {
        return { verdict: 'FAIL', reason: 'PATCH_EMPTY', details: 'Model returned an empty diff' };
      }

      const workDir = mkdtempSync(join(tmpdir(), 'uacee-patch-'));
      try {
        const rootReal = realpathSync(workDir);
        const allowedPaths = new Set(
          oracle.editablePaths && oracle.editablePaths.length > 0
            ? oracle.editablePaths
            : Object.keys(oracle.files).filter(p => !/(^|\/)tests?\//i.test(p))
        );

        for (const [relPath, content] of Object.entries(oracle.files)) {
          const target = resolve(workDir, relPath);
          const relCheck = relative(workDir, target);
          if (relCheck.startsWith('..') || relCheck.startsWith('/')) {
            return { verdict: 'UNGRADED', reason: 'ORACLE_INVALID_PATH', details: `Unsafe fixture path: ${relPath}` };
          }
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, content, 'utf8');
        }

        if (text.includes('<<<<<<< SEARCH') && text.includes('>>>>>>> REPLACE')) {
          const srRes = applySearchReplaceEdits(workDir, rootReal, allowedPaths, text);
          if (!srRes.ok) {
            return { verdict: 'FAIL', reason: 'PATCH_APPLY_FAILED', details: srRes.message };
          }
        } else {
          if (/(?:new|old)\s+file\s+mode\s+120000|mode\s+120000/i.test(patchText)) {
            return { verdict: 'FAIL', reason: 'PATCH_APPLY_FAILED', details: 'Symlink mode 120000 patches are forbidden' };
          }
          const touched = extractDiffTargetPaths(patchText);
          if (touched.length === 0 || touched.some(p => !allowedPaths.has(p))) {
            return {
              verdict: 'FAIL',
              reason: 'PATCH_APPLY_FAILED',
              details: `Patch targets disallowed or immutable path(s): ${touched.filter(p => !allowedPaths.has(p)).join(', ') || 'none'}`
            };
          }
          const applyRes = await runCommandOracle(
            ['git', 'apply', '--recount', '--whitespace=nowarn', '-'],
            patchText,
            Math.min(timeoutMs, 10_000),
            workDir
          );
          if (applyRes.exitCode !== 0) {
            return {
              verdict: 'FAIL',
              reason: 'PATCH_APPLY_FAILED',
              details: (applyRes.stderr || applyRes.stdout || 'git apply failed').trim().slice(0, 500)
            };
          }
        }

        if (hasSymlinkInside(workDir)) {
          return { verdict: 'FAIL', reason: 'PATCH_APPLY_FAILED', details: 'Symlink detected inside workspace after patch' };
        }

        // Re-assert immutable grader/test files so a candidate patch can never tamper with tests
        for (const [relPath, content] of Object.entries(oracle.files)) {
          if (!allowedPaths.has(relPath)) {
            writeFileSync(resolve(workDir, relPath), content, 'utf8');
          }
        }

        const testRes = await runCommandOracle(oracle.testCommand, '', timeoutMs, workDir);
        if (testRes.timedOut) {
          return { verdict: 'UNGRADED', reason: 'ORACLE_TIMEOUT', details: `Test command exceeded ${timeoutMs} ms` };
        }
        if (testRes.exitCode === 0) {
          return {
            verdict: 'PASS',
            reason: 'PATCH_TESTS_PASSED',
            details: (testRes.stdout || testRes.stderr).trim().slice(0, 300) || undefined
          };
        }
        return {
          verdict: 'FAIL',
          reason: 'PATCH_TESTS_FAILED',
          details: (testRes.stderr || testRes.stdout || `Exit code ${testRes.exitCode}`).trim().slice(0, 500)
        };
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    }
  }
}
