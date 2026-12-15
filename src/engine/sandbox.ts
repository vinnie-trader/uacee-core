import { spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';

export type SandboxMode = 'macos-seatbelt' | 'linux-bwrap' | 'unsandboxed-override' | 'unavailable';

export type SandboxedCommandOptions = {
  command: string[];
  stdinText: string;
  timeoutMs: number;
  cwd: string;
  writableDirs: string[];
  readOnlyDirs?: string[];
  extraEnv?: Record<string, string>;
  maxBufferBytes?: number;
};

export type SandboxedCommandResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  sandboxMode: SandboxMode;
  sandboxUnavailable?: boolean;
};

const MACOS_SANDBOX_EXEC = '/usr/bin/sandbox-exec';
const LINUX_BWRAP_PATHS = ['/usr/bin/bwrap', '/bin/bwrap'];
const DEFAULT_MAX_BUFFER_BYTES = 512 * 1024;

function findLinuxBwrap(): string | null {
  for (const p of LINUX_BWRAP_PATHS) {
    if (existsSync(p)) return p;
  }
  return null;
}

export function resolveSandboxMode(): SandboxMode {
  if (process.platform === 'darwin' && existsSync(MACOS_SANDBOX_EXEC)) {
    return 'macos-seatbelt';
  }
  if (process.platform === 'linux' && findLinuxBwrap()) {
    return 'linux-bwrap';
  }
  if (process.env.UACEE_UNSAFE_ALLOW_UNSANDBOXED === '1') {
    return 'unsandboxed-override';
  }
  return 'unavailable';
}

function escapeSeatbeltString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function uniqueRealPaths(paths: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of paths) {
    if (!p) continue;
    const resolved = existsSync(p) ? realpathSync(p) : p;
    if (!seen.has(resolved)) {
      seen.add(resolved);
      out.push(resolved);
    }
  }
  return out;
}

/**
 * Generates a strict macOS Seatbelt (sandbox-exec) profile:
 * - Denies all network access (outbound + loopback)
 * - Denies reads outside standard OS/runtime trees and explicitly granted dirs
 * - Denies writes outside explicitly granted writable dirs and /dev/null, /dev/zero
 */
export function buildMacOsSeatbeltProfile(writableDirs: string[], readOnlyDirs: string[]): string {
  const rwReal = uniqueRealPaths(writableDirs);
  const roReal = uniqueRealPaths([...readOnlyDirs, ...rwReal]);

  const readClauses = [
    '(literal "/")',
    '(subpath "/usr")',
    '(subpath "/bin")',
    '(subpath "/sbin")',
    '(subpath "/System")',
    '(subpath "/Library")',
    '(subpath "/opt")',
    '(subpath "/private/var/select")',
    '(subpath "/private/etc")',
    '(subpath "/dev")',
    ...roReal.map(p => `(subpath "${escapeSeatbeltString(p)}")`)
  ];

  const writeClauses = [
    '(literal "/dev/null")',
    '(literal "/dev/zero")',
    ...rwReal.map(p => `(subpath "${escapeSeatbeltString(p)}")`)
  ];

  return [
    '(version 1)',
    '(deny default)',
    '(allow process-exec)',
    '(allow process-fork)',
    '(allow sysctl-read)',
    '(allow mach-lookup)',
    '(allow file-read-metadata)',
    `(allow file-read* ${readClauses.join(' ')})`,
    `(allow file-write* ${writeClauses.join(' ')})`,
    '(deny network*)'
  ].join('\n');
}

function buildScrubbedEnv(homeDir: string, extraEnv?: Record<string, string>): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    HOME: homeDir,
    TMPDIR: homeDir,
    LANG: 'C.UTF-8',
    PYTHONDONTWRITEBYTECODE: '1',
    ...(extraEnv ?? {})
  };
}

function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    // Negative PID targets the entire detached process group so descendants cannot survive
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already exited
    }
  }
}

export function runSandboxedCommand(opts: SandboxedCommandOptions): Promise<SandboxedCommandResult> {
  const mode = resolveSandboxMode();
  if (mode === 'unavailable') {
    return Promise.resolve({
      exitCode: null,
      stdout: '',
      stderr: 'OS sandbox unavailable on this platform (fail-closed; set UACEE_UNSAFE_ALLOW_UNSANDBOXED=1 only for local unsandboxed debugging)',
      timedOut: false,
      sandboxMode: mode,
      sandboxUnavailable: true
    });
  }

  const maxBytes = opts.maxBufferBytes ?? DEFAULT_MAX_BUFFER_BYTES;
  const homeDir = opts.writableDirs[0] ?? opts.cwd ?? tmpdir();
  const env = buildScrubbedEnv(homeDir, opts.extraEnv);

  const [origBin, ...origArgs] = opts.command;
  let spawnBin = origBin;
  let spawnArgs = origArgs;

  if (mode === 'macos-seatbelt') {
    const profile = buildMacOsSeatbeltProfile(opts.writableDirs, opts.readOnlyDirs ?? []);
    spawnBin = MACOS_SANDBOX_EXEC;
    spawnArgs = ['-p', profile, origBin, ...origArgs];
  } else if (mode === 'linux-bwrap') {
    const bwrapBin = findLinuxBwrap()!;
    const rwReal = uniqueRealPaths(opts.writableDirs);
    const roReal = uniqueRealPaths(opts.readOnlyDirs ?? []).filter(p => !rwReal.includes(p));
    const bwrapArgs: string[] = [
      '--unshare-net',
      '--unshare-pid',
      '--die-with-parent',
      '--ro-bind', '/usr', '/usr',
      '--ro-bind', '/bin', '/bin',
      '--ro-bind', '/lib', '/lib',
      '--ro-bind-try', '/lib64', '/lib64',
      '--ro-bind-try', '/sbin', '/sbin',
      '--ro-bind', '/etc', '/etc',
      '--proc', '/proc',
      '--dev', '/dev'
    ];
    for (const p of roReal) {
      bwrapArgs.push('--ro-bind', p, p);
    }
    for (const p of rwReal) {
      bwrapArgs.push('--bind', p, p);
    }
    const cwdReal = existsSync(opts.cwd) ? realpathSync(opts.cwd) : opts.cwd;
    bwrapArgs.push('--chdir', cwdReal, '--', origBin, ...origArgs);
    spawnBin = bwrapBin;
    spawnArgs = bwrapArgs;
  }

  return new Promise((resolvePromise) => {
    const child = spawn(spawnBin, spawnArgs, {
      cwd: opts.cwd,
      env,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;
    let timedOut = false;

    const finish = (exitCode: number | null, fallbackErr?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8') || (fallbackErr ?? '');
      resolvePromise({ exitCode, stdout, stderr, timedOut, sandboxMode: mode });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child.pid);
      finish(1, `Command exceeded ${opts.timeoutMs} ms`);
    }, opts.timeoutMs);

    const onChunk = (bucket: Buffer[]) => (chunk: Buffer) => {
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        killProcessTree(child.pid);
        finish(1, `Command output exceeded ${maxBytes} bytes`);
        return;
      }
      bucket.push(chunk);
    };

    child.stdout?.on('data', onChunk(stdoutChunks));
    child.stderr?.on('data', onChunk(stderrChunks));

    child.on('error', (err) => {
      killProcessTree(child.pid);
      finish(1, err.message);
    });

    child.on('close', (code) => {
      // Ensure any backgrounded descendants in the process group are cleaned up on exit
      killProcessTree(child.pid);
      finish(code ?? 1);
    });

    if (child.stdin) {
      child.stdin.on('error', () => {
        // ignore EPIPE if child exits before consuming stdin
      });
      child.stdin.write(opts.stdinText);
      child.stdin.end();
    }
  });
}
