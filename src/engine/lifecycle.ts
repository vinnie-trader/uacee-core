import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { isLoopbackUrl, type ArmConfig } from './plan.js';

const execFileAsync = promisify(execFile);

type LocalRuntimeKind = 'ollama' | 'lmstudio' | 'none';

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getOrigin(baseUrl: string): string | undefined {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return undefined;
  }
}

export function findLmsBinary(): string | undefined {
  const candidates = [
    process.env.LMS_BIN,
    join(os.homedir(), '.lmstudio', 'bin', 'lms'),
    '/usr/local/bin/lms',
    '/opt/homebrew/bin/lms'
  ].filter((x): x is string => Boolean(x));

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

export function inferLocalRuntime(arm: ArmConfig): LocalRuntimeKind {
  if (arm.provider === 'mock' || !isLoopbackUrl(arm.baseUrl)) return 'none';
  if (arm.provider === 'ollama-native') return 'ollama';
  const hw = arm.hardware?.runtime?.toLowerCase() ?? '';
  if (hw.includes('ollama')) return 'ollama';
  if (hw.includes('lm') || hw.includes('mlx')) return 'lmstudio';
  try {
    const port = new URL(arm.baseUrl).port;
    if (port === '11434') return 'ollama';
  } catch {
    // ignore
  }
  return 'lmstudio';
}

async function unloadLmStudio(log: (msg: string) => void): Promise<void> {
  const lms = findLmsBinary();
  if (!lms) {
    log('[uacee:auto-swap] lms CLI not found; skipping LM Studio unload.');
    return;
  }
  try {
    await execFileAsync(lms, ['unload', '--all'], { timeout: 30_000 });
    log('[uacee:auto-swap] Unloaded LM Studio model(s).');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`[uacee:auto-swap] LM Studio unload note: ${msg.split('\n')[0]}`);
  }
}

async function loadLmStudio(model: string, log: (msg: string) => void): Promise<void> {
  const lms = findLmsBinary();
  if (!lms) {
    log('[uacee:auto-swap] lms CLI not found; assuming LM Studio model is already loaded.');
    return;
  }
  // Check if already loaded via /api/v0/models? Faster: just unload-all then load cleanly with exact identifier
  await unloadLmStudio(log);
  log(`[uacee:auto-swap] Loading LM Studio model "${model}"...`);
  try {
    await execFileAsync(lms, ['load', model, '--identifier', model, '--yes'], { timeout: 120_000 });
    log(`[uacee:auto-swap] Loaded LM Studio model "${model}".`);
    await sleep(1500);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`[uacee:auto-swap] Warning: lms load failed (${msg.split('\n')[0]}). Proceeding with active server state.`);
  }
}

async function unloadOllama(arm: ArmConfig, log: (msg: string) => void): Promise<void> {
  const origin = getOrigin(arm.baseUrl);
  if (!origin) return;
  try {
    const res = await fetch(`${origin}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ model: arm.model, keep_alive: 0 })
    });
    if (res.ok) {
      log(`[uacee:auto-swap] Evicted Ollama model "${arm.model}" from RAM (keep_alive=0).`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`[uacee:auto-swap] Ollama unload note: ${msg.split('\n')[0]}`);
  }
}

export async function prepareArmModel(arm: ArmConfig, log: (msg: string) => void): Promise<void> {
  const kind = inferLocalRuntime(arm);
  if (kind === 'none') return;
  if (kind === 'lmstudio') {
    await loadLmStudio(arm.model, log);
  } else if (kind === 'ollama') {
    // Ensure LM Studio doesn't still hold weights in unified RAM before Ollama loads
    await unloadLmStudio(log);
    log(`[uacee:auto-swap] Ollama will auto-load "${arm.model}" on first request.`);
  }
}

export async function releaseArmModel(arm: ArmConfig, log: (msg: string) => void): Promise<void> {
  const kind = inferLocalRuntime(arm);
  if (kind === 'none') return;
  if (kind === 'lmstudio') {
    await unloadLmStudio(log);
  } else if (kind === 'ollama') {
    await unloadOllama(arm, log);
  }
  // Brief settle delay so macOS unified memory reclaims pages cleanly before next arm
  await sleep(2500);
}
