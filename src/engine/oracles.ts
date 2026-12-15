import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import type { OracleSpec } from './plan.js';
import type { ModelResponse } from './adapter.js';
import { runSandboxedCommand } from './sandbox.js';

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

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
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

function listRegularFilesRelative(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listRegularFilesRelative(full, rel));
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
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

/**
 * Verifies independently observed unittest results so a candidate cannot
 * fake a PASS by calling sys.exit(0) without executing the test suite.
 */
export function verifyObservedTestOutput(
  testCommand: string[],
  stdout: string,
  stderr: string,
  minTestsExpected?: number
): { ok: true; observedTests?: number } | { ok: false; message: string } {
  const isUnittest = testCommand.some(arg => arg === 'unittest' || arg.includes('unittest'));
  if (!isUnittest && minTestsExpected === undefined) {
    return { ok: true };
  }
  const combined = `${stdout}\n${stderr}`;
  const ranMatch = combined.match(/Ran\s+(\d+)\s+tests?\s+in\s+/);
  const okMatch = /(?:^|\r?\n)OK(?:\s|\(|$)/.test(combined);
  const minRequired = minTestsExpected ?? 1;
  if (!ranMatch || !okMatch) {
    return {
      ok: false,
      message: `Unverified test execution: expected unittest summary "Ran N tests ... OK" (min ${minRequired})`
    };
  }
  const observed = Number.parseInt(ranMatch[1], 10);
  if (!Number.isFinite(observed) || observed < minRequired) {
    return {
      ok: false,
      message: `Insufficient tests executed: observed ${observed}, expected >= ${minRequired}`
    };
  }
  return { ok: true, observedTests: observed };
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
      const workDir = mkdtempSync(join(tmpdir(), 'uacee-cmd-'));
      try {
        const result = await runSandboxedCommand({
          command: oracle.command,
          stdinText: stdinPayload,
          timeoutMs,
          cwd: workDir,
          writableDirs: [workDir]
        });
        if (result.sandboxUnavailable) {
          return { verdict: 'UNGRADED', reason: 'SANDBOX_UNAVAILABLE', details: result.stderr };
        }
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
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    }

    case 'git-patch': {
      const timeoutMs = oracle.timeoutMs ?? 15_000;
      const patchRaw = extractFencedBlock(text);
      const patchText = patchRaw.endsWith('\n') ? patchRaw : `${patchRaw}\n`;
      if (!patchText.trim()) {
        return { verdict: 'FAIL', reason: 'PATCH_EMPTY', details: 'Model returned an empty diff' };
      }

      const workDir = mkdtempSync(join(tmpdir(), 'uacee-patch-src-'));
      const graderDir = mkdtempSync(join(tmpdir(), 'uacee-patch-grader-'));
      const scratchDir = mkdtempSync(join(tmpdir(), 'uacee-patch-tmp-'));
      try {
        const rootReal = realpathSync(workDir);
        const allowedPaths = new Set(
          oracle.editablePaths && oracle.editablePaths.length > 0
            ? oracle.editablePaths
            : Object.keys(oracle.files).filter(p => !/(^|\/)tests?\//i.test(p))
        );

        let hasOutOfTreeGraderFiles = false;
        const immutableSrcDigests = new Map<string, string>();
        const expectedSrcFiles = new Set<string>();

        for (const [relPath, content] of Object.entries(oracle.files)) {
          const isGraderFile = !allowedPaths.has(relPath) && /(^|\/)tests?\//i.test(relPath);
          const baseDir = isGraderFile ? graderDir : workDir;
          const target = resolve(baseDir, relPath);
          const relCheck = relative(baseDir, target);
          if (relCheck.startsWith('..') || relCheck.startsWith('/')) {
            return { verdict: 'UNGRADED', reason: 'ORACLE_INVALID_PATH', details: `Unsafe fixture path: ${relPath}` };
          }
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, content, 'utf8');
          if (isGraderFile) {
            hasOutOfTreeGraderFiles = true;
          } else {
            expectedSrcFiles.add(relPath);
            if (!allowedPaths.has(relPath)) {
              immutableSrcDigests.set(relPath, sha256File(target));
            }
          }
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
          const applyRes = await runSandboxedCommand({
            command: ['git', 'apply', '--recount', '--whitespace=nowarn', '-'],
            stdinText: patchText,
            timeoutMs: Math.min(timeoutMs, 10_000),
            cwd: workDir,
            writableDirs: [workDir]
          });
          if (applyRes.sandboxUnavailable) {
            return { verdict: 'UNGRADED', reason: 'SANDBOX_UNAVAILABLE', details: applyRes.stderr };
          }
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

        // Verify no unexpected files were created and no non-editable source files were altered
        const actualSrcFiles = listRegularFilesRelative(workDir);
        for (const f of actualSrcFiles) {
          if (!expectedSrcFiles.has(f)) {
            return { verdict: 'FAIL', reason: 'PATCH_APPLY_FAILED', details: `Unexpected file created by patch: ${f}` };
          }
        }
        for (const [relPath, expectedDigest] of immutableSrcDigests.entries()) {
          const full = resolve(workDir, relPath);
          if (!existsSync(full) || sha256File(full) !== expectedDigest) {
            return { verdict: 'FAIL', reason: 'PATCH_APPLY_FAILED', details: `Immutable file modified or deleted: ${relPath}` };
          }
        }

        // Execute tests inside OS sandbox with BOTH graderDir and workDir mounted READ-ONLY
        const testCwd = hasOutOfTreeGraderFiles ? graderDir : workDir;
        const testRes = await runSandboxedCommand({
          command: oracle.testCommand,
          stdinText: '',
          timeoutMs,
          cwd: testCwd,
          writableDirs: [scratchDir],
          readOnlyDirs: [graderDir, workDir],
          extraEnv: { PYTHONPATH: workDir }
        });
        if (testRes.sandboxUnavailable) {
          return { verdict: 'UNGRADED', reason: 'SANDBOX_UNAVAILABLE', details: testRes.stderr };
        }
        if (testRes.timedOut) {
          return { verdict: 'UNGRADED', reason: 'ORACLE_TIMEOUT', details: `Test command exceeded ${timeoutMs} ms` };
        }
        if (testRes.exitCode === 0) {
          const verified = verifyObservedTestOutput(
            oracle.testCommand,
            testRes.stdout,
            testRes.stderr,
            oracle.minTestsExpected
          );
          if (!verified.ok) {
            return {
              verdict: 'FAIL',
              reason: 'PATCH_TESTS_UNVERIFIED',
              details: verified.message
            };
          }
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
        rmSync(graderDir, { recursive: true, force: true });
        rmSync(scratchDir, { recursive: true, force: true });
      }
    }
  }
}
