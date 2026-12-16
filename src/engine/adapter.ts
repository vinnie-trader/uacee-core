import { isLoopbackUrl, type ArmConfig } from './plan.js';
import { checkRemoteOperatorPolicy, type RemoteOperatorPolicy } from './policy.js';

export type ChatUsage = {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
};

export type ModelResponse =
  | {
      ok: true;
      modelRequested: string;
      modelReturned: string;
      systemFingerprint?: string;
      text: string;
      finishReason: 'stop';
      elapsedMs: number;
      usage: ChatUsage;
    }
  | {
      ok: false;
      code:
        | 'REMOTE_NOT_ALLOWED'
        | 'API_KEY_MISSING'
        | 'HTTP_ERROR'
        | 'RESPONSE_TOO_LARGE'
        | 'RESPONSE_INVALID'
        | 'INCOMPLETE_GENERATION'
        | 'COMPLETION_UNVERIFIED'
        | 'REQUEST_TIMEOUT'
        | 'REQUEST_UNAVAILABLE';
      message: string;
      elapsedMs: number;
      httpStatus?: number;
    };

export type InferenceCall = {
  arm: ArmConfig;
  caseId: string;
  repeat: number;
  prompt: string;
  systemPrompt?: string;
  remotePolicy?: RemoteOperatorPolicy;
  requireRemotePolicy?: boolean;
};

export type InferenceTransport = (call: InferenceCall) => Promise<ModelResponse>;

const MAX_RESPONSE_BYTES = 1024 * 1024; // 1 MiB cap

function safeCount(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : undefined;
}

function buildEndpointUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  if (trimmed.endsWith('/v1') || trimmed.endsWith('/openai')) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

function buildOllamaChatUrl(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '');
  if (trimmed.endsWith('/api/chat')) return trimmed;
  return `${trimmed}/api/chat`;
}

function validateAdapterEndpoint(
  arm: ArmConfig,
  remotePolicy?: RemoteOperatorPolicy,
  requireRemotePolicy = false
): string | null {
  let parsed: URL;
  try {
    parsed = new URL(arm.baseUrl);
  } catch {
    return 'Invalid endpoint baseUrl';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Endpoint baseUrl must use http: or https:';
  }
  if (parsed.username || parsed.password) {
    return 'Embedded URL credentials are not permitted in endpoint baseUrl';
  }
  if (!isLoopbackUrl(arm.baseUrl)) {
    if (arm.allowRemote !== true) {
      return `Remote endpoint ${parsed.origin} blocked without allowRemote: true`;
    }
    if (parsed.protocol !== 'https:') {
      return `Remote endpoint ${parsed.origin} must use https://`;
    }
    const policyCheck = checkRemoteOperatorPolicy(arm, remotePolicy, requireRemotePolicy);
    if (!policyCheck.allowed) {
      return policyCheck.reason;
    }
  }
  return null;
}

function sanitizeErrorSnippet(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .trim()
    .slice(0, 240);
}

export async function invokeOllamaNative(call: InferenceCall): Promise<ModelResponse> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const { arm } = call;

  const endpointErr = validateAdapterEndpoint(arm, call.remotePolicy, call.requireRemotePolicy);
  if (endpointErr) {
    return {
      ok: false,
      code: 'REMOTE_NOT_ALLOWED',
      message: endpointErr,
      elapsedMs: elapsed()
    };
  }

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  const sys = call.systemPrompt ?? arm.systemPrompt;
  if (sys && sys.trim().length > 0) {
    messages.push({ role: 'system', content: sys });
  }
  messages.push({ role: 'user', content: call.prompt });

  const options: Record<string, unknown> = {
    temperature: arm.temperature,
    num_predict: arm.maxOutputTokens
  };
  if (arm.seed !== undefined && arm.seed !== null) {
    options.seed = arm.seed;
  }

  const body: Record<string, unknown> = {
    ...(arm.extraBody ?? {}),
    model: arm.model,
    messages,
    stream: false,
    options
  };

  try {
    const response = await fetch(buildOllamaChatUrl(arm.baseUrl), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(arm.timeoutMs),
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      let detail = '';
      try {
        const rawErr = sanitizeErrorSnippet(await response.text());
        if (rawErr) detail = ` — ${rawErr}`;
      } catch {
        // ignore
      }
      return {
        ok: false,
        code: 'HTTP_ERROR',
        httpStatus: response.status,
        message: `HTTP ${response.status} from ${arm.baseUrl}${detail}`,
        elapsedMs: elapsed()
      };
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Empty response body', elapsedMs: elapsed() };
    }
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        totalBytes += next.value.byteLength;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          return { ok: false, code: 'RESPONSE_TOO_LARGE', message: `Response exceeded ${MAX_RESPONSE_BYTES} bytes`, elapsedMs: elapsed() };
        }
        chunks.push(next.value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    const rawText = Buffer.concat(chunks).toString('utf8');

    let data: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('root');
      data = parsed as Record<string, unknown>;
    } catch {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Response is not valid JSON', elapsedMs: elapsed() };
    }

    const doneReason = data.done_reason;
    if (doneReason === 'length') {
      return { ok: false, code: 'INCOMPLETE_GENERATION', message: 'Generation hit num_predict cap (done_reason=length)', elapsedMs: elapsed() };
    }
    if (doneReason !== 'stop') {
      return { ok: false, code: 'COMPLETION_UNVERIFIED', message: `Unexpected done_reason: ${String(doneReason)}`, elapsedMs: elapsed() };
    }

    const message = data.message as Record<string, unknown> | null;
    if (!message || typeof message.content !== 'string') {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Missing assistant message content', elapsedMs: elapsed() };
    }

    const promptTokens = safeCount(data.prompt_eval_count);
    const completionTokens = safeCount(data.eval_count);
    const usage: ChatUsage = {};
    if (promptTokens !== undefined) usage.promptTokens = promptTokens;
    if (completionTokens !== undefined) usage.completionTokens = completionTokens;
    if (promptTokens !== undefined && completionTokens !== undefined) usage.totalTokens = promptTokens + completionTokens;

    return {
      ok: true,
      modelRequested: arm.model,
      modelReturned: typeof data.model === 'string' && data.model.trim() ? data.model : arm.model,
      text: message.content,
      finishReason: 'stop',
      elapsedMs: elapsed(),
      usage
    };
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return { ok: false, code: 'REQUEST_TIMEOUT', message: `Request timed out after ${arm.timeoutMs} ms`, elapsedMs: elapsed() };
    }
    return { ok: false, code: 'REQUEST_UNAVAILABLE', message: error instanceof Error ? error.message : 'Network request failed', elapsedMs: elapsed() };
  }
}

export async function invokeModel(call: InferenceCall): Promise<ModelResponse> {
  if (call.arm.provider === 'ollama-native') return invokeOllamaNative(call);
  return invokeOpenAiCompatible(call);
}

export async function invokeOpenAiCompatible(call: InferenceCall): Promise<ModelResponse> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const { arm } = call;

  const endpointErr = validateAdapterEndpoint(arm, call.remotePolicy, call.requireRemotePolicy);
  if (endpointErr) {
    return {
      ok: false,
      code: 'REMOTE_NOT_ALLOWED',
      message: endpointErr,
      elapsedMs: elapsed()
    };
  }

  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json'
  };

  if (arm.apiKeyEnv) {
    const key = process.env[arm.apiKeyEnv];
    if (!key || !key.trim()) {
      return {
        ok: false,
        code: 'API_KEY_MISSING',
        message: `Environment variable ${arm.apiKeyEnv} is not set`,
        elapsedMs: elapsed()
      };
    }
    headers.authorization = `Bearer ${key.trim()}`;
  }

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  const sys = call.systemPrompt ?? arm.systemPrompt;
  if (sys && sys.trim().length > 0) {
    messages.push({ role: 'system', content: sys });
  }
  messages.push({ role: 'user', content: call.prompt });

  const body: Record<string, unknown> = {
    ...(arm.extraBody ?? {}),
    model: arm.model,
    messages,
    temperature: arm.temperature,
    max_tokens: arm.maxOutputTokens,
    stream: false
  };
  if (arm.seed !== undefined && arm.seed !== null) {
    body.seed = arm.seed;
  }

  const max429Retries = 2;
  try {
    let response: Response | undefined;
    for (let attempt = 0; attempt <= max429Retries; attempt++) {
      response = await fetch(buildEndpointUrl(arm.baseUrl), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(arm.timeoutMs),
        headers,
        body: JSON.stringify(body)
      });
      if (response.status !== 429 || attempt === max429Retries) break;
      const raHeader = response.headers.get('retry-after');
      const raSec = raHeader ? Number.parseFloat(raHeader) : Number.NaN;
      const waitMs = Number.isFinite(raSec) && raSec > 0
        ? Math.min(15_000, Math.round(raSec * 1000))
        : Math.min(15_000, 2000 * (attempt + 1));
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
    if (!response) {
      return { ok: false, code: 'REQUEST_UNAVAILABLE', message: 'No response received', elapsedMs: elapsed() };
    }

    if (!response.ok) {
      let detail = '';
      try {
        const rawErr = sanitizeErrorSnippet(await response.text());
        if (rawErr) detail = ` — ${rawErr}`;
      } catch {
        // ignore body read error
      }
      return {
        ok: false,
        code: 'HTTP_ERROR',
        httpStatus: response.status,
        message: `HTTP ${response.status} from ${arm.baseUrl}${detail}`,
        elapsedMs: elapsed()
      };
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Empty response body', elapsedMs: elapsed() };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        totalBytes += next.value.byteLength;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          return {
            ok: false,
            code: 'RESPONSE_TOO_LARGE',
            message: `Response exceeded ${MAX_RESPONSE_BYTES} bytes`,
            elapsedMs: elapsed()
          };
        }
        chunks.push(next.value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Response is not valid JSON', elapsedMs: elapsed() };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Unexpected JSON root', elapsedMs: elapsed() };
    }

    const data = parsed as Record<string, unknown>;
    const choices = data.choices;
    if (!Array.isArray(choices) || choices.length === 0) {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Missing choices array', elapsedMs: elapsed() };
    }

    const first = choices[0] as Record<string, unknown> | null;
    if (!first || typeof first !== 'object') {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Malformed first choice', elapsedMs: elapsed() };
    }

    const finishReason = first.finish_reason;
    if (finishReason === 'length') {
      return {
        ok: false,
        code: 'INCOMPLETE_GENERATION',
        message: 'Generation hit max_tokens cap (finish_reason=length)',
        elapsedMs: elapsed()
      };
    }
    if (finishReason !== 'stop') {
      return {
        ok: false,
        code: 'COMPLETION_UNVERIFIED',
        message: `Unexpected finish_reason: ${String(finishReason)}`,
        elapsedMs: elapsed()
      };
    }

    const message = first.message as Record<string, unknown> | null;
    if (!message || typeof message.content !== 'string') {
      return { ok: false, code: 'RESPONSE_INVALID', message: 'Missing assistant message content', elapsedMs: elapsed() };
    }

    const usageObj = (data.usage && typeof data.usage === 'object' ? data.usage : {}) as Record<string, unknown>;
    const usage: ChatUsage = {};
    const pt = safeCount(usageObj.prompt_tokens);
    const ct = safeCount(usageObj.completion_tokens);
    const tt = safeCount(usageObj.total_tokens);
    if (pt !== undefined) usage.promptTokens = pt;
    if (ct !== undefined) usage.completionTokens = ct;
    if (tt !== undefined) usage.totalTokens = tt;

    const modelReturned = typeof data.model === 'string' && data.model.trim() ? data.model : arm.model;
    const systemFingerprint =
      typeof data.system_fingerprint === 'string' && data.system_fingerprint.trim()
        ? data.system_fingerprint.trim()
        : undefined;

    return {
      ok: true,
      modelRequested: arm.model,
      modelReturned,
      ...(systemFingerprint ? { systemFingerprint } : {}),
      text: message.content,
      finishReason: 'stop',
      elapsedMs: elapsed(),
      usage
    };
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return {
        ok: false,
        code: 'REQUEST_TIMEOUT',
        message: `Request timed out after ${arm.timeoutMs} ms`,
        elapsedMs: elapsed()
      };
    }
    return {
      ok: false,
      code: 'REQUEST_UNAVAILABLE',
      message: error instanceof Error ? error.message : 'Network request failed',
      elapsedMs: elapsed()
    };
  }
}

export function createMockTransport(
  responder: (call: InferenceCall) => ModelResponse | Promise<ModelResponse>
): InferenceTransport {
  return async (call) => responder(call);
}
