import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { isLoopbackUrl, type ArmConfig } from './plan.js';

export type HostEnvironment = {
  platform: string;
  osRelease: string;
  osVersion?: string;
  arch: string;
  cpuModel: string;
  totalMemoryGb: number;
  nodeVersion: string;
  uaceeGitSha?: string;
};

export type ArmRuntimeProvenance = {
  capturedAt: string;
  provider: ArmConfig['provider'];
  baseUrl: string;
  modelRequested: string;
  modelReturned?: string;
  systemFingerprint?: string;
  runtimeName?: string;
  runtimeVersion?: string;
  modelFormat?: string;
  modelDigest?: string;
  quantization?: string;
  parameterSize?: string;
  architecture?: string;
  loadedContextLength?: number;
  publisher?: string;
};

export type RunProvenance = {
  host: HostEnvironment;
  from: ArmRuntimeProvenance;
  to: ArmRuntimeProvenance;
};

function safeExec(file: string, args: string[], timeoutMs = 1500, cwd?: string): string | undefined {
  try {
    const out = execFileSync(file, args, {
      encoding: 'utf8',
      timeout: timeoutMs,
      ...(cwd ? { cwd } : {}),
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    return out.length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

const ENGINE_REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

export function captureHostEnvironment(): HostEnvironment {
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || 'unknown';
  const totalMemoryGb = Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10;
  const osVersion = process.platform === 'darwin' ? safeExec('sw_vers', ['-productVersion']) : undefined;
  const uaceeGitSha = safeExec('git', ['rev-parse', '--short', 'HEAD'], 1500, ENGINE_REPO_ROOT);

  return {
    platform: process.platform,
    osRelease: os.release(),
    ...(osVersion ? { osVersion } : {}),
    arch: process.arch,
    cpuModel,
    totalMemoryGb,
    nodeVersion: process.version,
    ...(uaceeGitSha ? { uaceeGitSha } : {})
  };
}

function getOrigin(baseUrl: string): string | undefined {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return undefined;
  }
}

function inferRemoteRuntimeName(baseUrl: string): string {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (host.includes('googleapis.com')) return 'Google Gemini API';
    if (host.includes('groq.com')) return 'Groq API';
    if (host.includes('openrouter.ai')) return 'OpenRouter API';
    if (host.includes('openai.com')) return 'OpenAI API';
    if (host.includes('anthropic.com')) return 'Anthropic API';
    return `Remote (${host})`;
  } catch {
    return 'Remote OpenAI-Compatible';
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 1500
): Promise<Record<string, unknown> | undefined> {
  try {
    const res = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) return undefined;
    const parsed: unknown = await res.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    return parsed as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function asNonEmptyString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
}

function asPositiveInt(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : undefined;
}

export async function probeArmRuntime(arm: ArmConfig, mode: 'LIVE' | 'MOCK'): Promise<ArmRuntimeProvenance> {
  const base: ArmRuntimeProvenance = {
    capturedAt: new Date().toISOString(),
    provider: arm.provider,
    baseUrl: arm.baseUrl,
    modelRequested: arm.model
  };

  if (mode === 'MOCK' || arm.provider === 'mock') {
    return { ...base, runtimeName: 'Mock Transport' };
  }

  if (!isLoopbackUrl(arm.baseUrl)) {
    return { ...base, runtimeName: inferRemoteRuntimeName(arm.baseUrl) };
  }

  const origin = getOrigin(arm.baseUrl);
  if (!origin) return base;

  // 1) Probe Ollama (/api/version + /api/show)
  const ollamaVer = await fetchJsonWithTimeout(`${origin}/api/version`);
  const ollamaVersionStr = asNonEmptyString(ollamaVer?.version);
  if (ollamaVersionStr) {
    const prov: ArmRuntimeProvenance = {
      ...base,
      runtimeName: 'Ollama',
      runtimeVersion: ollamaVersionStr
    };

    const show = await fetchJsonWithTimeout(`${origin}/api/show`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: arm.model })
    });

    if (show) {
      const details = (show.details && typeof show.details === 'object' ? show.details : {}) as Record<string, unknown>;
      const modelInfo = (show.model_info && typeof show.model_info === 'object' ? show.model_info : {}) as Record<string, unknown>;
      const fmt = asNonEmptyString(details.format);
      const quant = asNonEmptyString(details.quantization_level);
      const params = asNonEmptyString(details.parameter_size);
      const arch = asNonEmptyString(modelInfo['general.architecture']) ?? asNonEmptyString(details.family);
      if (fmt) prov.modelFormat = fmt;
      if (quant) prov.quantization = quant;
      if (params) prov.parameterSize = params;
      if (arch) prov.architecture = arch;
    }

    const tags = await fetchJsonWithTimeout(`${origin}/api/tags`);
    if (tags && Array.isArray(tags.models)) {
      const match = tags.models.find(
        (m): m is Record<string, unknown> =>
          Boolean(m && typeof m === 'object' && ((m as Record<string, unknown>).name === arm.model || (m as Record<string, unknown>).model === arm.model))
      );
      const digest = asNonEmptyString(match?.digest);
      if (digest) prov.modelDigest = digest;
    }

    return prov;
  }

  // 2) Probe LM Studio (/api/v0/models + macOS app bundle version)
  const lmsModels = await fetchJsonWithTimeout(`${origin}/api/v0/models`);
  if (lmsModels && Array.isArray(lmsModels.data)) {
    const prov: ArmRuntimeProvenance = {
      ...base,
      runtimeName: 'LM Studio'
    };

    if (process.platform === 'darwin') {
      const appVer = safeExec('defaults', [
        'read',
        '/Applications/LM Studio.app/Contents/Info.plist',
        'CFBundleShortVersionString'
      ]);
      if (appVer) prov.runtimeVersion = appVer;
    }

    const match = lmsModels.data.find(
      (entry): entry is Record<string, unknown> =>
        Boolean(entry && typeof entry === 'object' && (entry as Record<string, unknown>).id === arm.model)
    );
    if (match) {
      const fmt = asNonEmptyString(match.compatibility_type);
      const quant = asNonEmptyString(match.quantization);
      const arch = asNonEmptyString(match.arch);
      const ctx = asPositiveInt(match.loaded_context_length);
      const pub = asNonEmptyString(match.publisher);
      if (fmt) prov.modelFormat = fmt;
      if (quant) prov.quantization = quant;
      if (arch) prov.architecture = arch;
      if (ctx !== undefined) prov.loadedContextLength = ctx;
      if (pub) prov.publisher = pub;
    }

    return prov;
  }

  return { ...base, runtimeName: 'Local OpenAI-Compatible' };
}
