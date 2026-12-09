/** SCRUM-13: explicit, bounded local inference smoke test (not an evaluation verdict). */
import { canonicalMessages, hash, prepareNative, sourceHash,
  type FormatProvenance, type NativeAdapter, type Message } from './prompt-format.js';

export type SmokeDependencies = {
  native?: NativeAdapter;
  replayFetch?: typeof fetch;
  /** Optional local evidence sink. The legacy result remains byte-compatible without a format option. */
  recordFormat?: (receipt: Readonly<FormatProvenance>) => void;
};
type SmokeConfig = {
  baseUrl: string;
  modelId: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
};
export type InferenceRequest = SmokeConfig & { format?: 'exact-replay'; prompt: string };
type NativeRequest = SmokeConfig & { format: 'native-chat'; messages: unknown };
export type InferenceEvidence = (
  | { ok: true; status: 'SMOKE_COMPLETED_NOT_EVALUATED'; modelRequested: string;
      modelReturned: string; text: string; finishReason: 'stop'; elapsedMs: number;
      usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number } }
  | { ok: false; status: 'BLOCKED'; code: string; elapsedMs: number }) & { formatProvenance?: FormatProvenance };

const maxResponseBytes = 256 * 1024;
function endpoint(base: string): URL {
  let url: URL;
  try { url = new URL(base); }
  catch { throw new Error('LOCAL_ENDPOINT_INVALID'); }
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
      !url.port || url.username || url.password || url.search || url.hash ||
      url.pathname !== '/') throw new Error('LOCAL_ENDPOINT_INVALID');
  return new URL('/v1/chat/completions', url);
}
function count(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : undefined;
}
function validResponse(v: unknown): v is {
  model: string; choices: { finish_reason: string; message: { role: string; content: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
} {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  if (typeof o.model !== 'string' || !Array.isArray(o.choices) || o.choices.length !== 1) return false;
  const c = o.choices[0];
  return !!c && typeof c === 'object' && !Array.isArray(c) &&
    !!c.message && typeof c.message === 'object' &&
    c.message.role === 'assistant' && typeof c.message.content === 'string' &&
    c.message.content.trim().length > 0;
}
export async function smokeInference(request: InferenceRequest | NativeRequest, deps: SmokeDependencies = {}): Promise<InferenceEvidence> {
  const started = performance.now();
  let provenance: FormatProvenance | undefined;
  const blocked = (code: string): InferenceEvidence =>
    ({ ok: false, status: 'BLOCKED', code, elapsedMs: Math.round(performance.now() - started),
      ...(provenance ? { formatProvenance: provenance } : {}) });
  let url: URL;
  try { url = endpoint(request.baseUrl); }
  catch { return blocked('LOCAL_ENDPOINT_INVALID'); }
  const timeoutMs = request.timeoutMs ?? 15000;
  const maxOutputTokens = request.maxOutputTokens ?? 32;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000 ||
      !Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > 256)
    return blocked('LIMIT_INVALID');
  if (!request.modelId || !request.modelId.trim() || request.modelId.length > 256)
    return blocked('MODEL_ID_INVALID');
  if (request.format !== undefined && request.format !== 'exact-replay' && request.format !== 'native-chat')
    return blocked('FORMAT_UNSUPPORTED');
  let messages: Message[];
  if (request.format === 'native-chat') {
    const validated = canonicalMessages(request.messages);
    if (!validated) return blocked('MESSAGES_INVALID');
    messages = validated;
  } else {
    if (!request.prompt || !request.prompt.trim() || Buffer.byteLength(request.prompt, 'utf8') > 2048)
      return blocked('PROMPT_INVALID');
    messages = [{ role: 'user', content: request.prompt }];
  }
  // Keep legacy key order and serialization. In replay, the prompt is opaque.
  const body = JSON.stringify({ model: request.modelId, messages, temperature: 0, max_tokens: maxOutputTokens, stream: false });
  let audit: FormatProvenance | undefined;
  let send: (endpoint: URL, init: RequestInit) => Promise<Response>;
  if (request.format === 'native-chat') {
    const adapter = deps.native;
    if (!adapter) return blocked('NATIVE_ADAPTER_UNAVAILABLE');
    try {
      const prepared = await prepareNative(adapter, url, request.modelId, messages, body, maxOutputTokens);
      if (!prepared || !adapter.isCurrent(prepared.session)) return blocked('NATIVE_FORMAT_UNVERIFIED');
      provenance = audit = prepared.provenance;
      send = (endpoint, init) => adapter.send(prepared.session, endpoint, init);
    } catch { return blocked('NATIVE_FORMAT_UNVERIFIED'); }
  } else {
    send = deps.replayFetch ?? fetch;
    if (request.format === 'exact-replay' || deps.recordFormat) {
      audit = {
        mode: 'exact-replay', sourceSha256: sourceHash(messages), requestSha256: hash(body),
        renderedTextSha256: null, renderedTokensSha256: null, effectiveSystemSha256: null,
        systemEvidence: 'unobserved', templateSha256: null, weightsSha256: null, runtimeSha256: null,
        inputTokens: null, contextTokens: null, margin: null, outputCap: maxOutputTokens
      };
      if (request.format === 'exact-replay') provenance = audit;
    }
  }
  if (audit && deps.recordFormat) {
    try { deps.recordFormat(Object.freeze({ ...audit })); }
    catch { return blocked('FORMAT_RECEIPT_UNAVAILABLE'); }
  }
  try {
    const response = await send(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json', accept: 'application/json' }, body
    });
    if (!response.ok) return blocked('HTTP_ERROR');
    const reader = response.body?.getReader();
    if (!reader) return blocked('RESPONSE_EMPTY');
    const parts: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        total += next.value.byteLength;
        if (total > maxResponseBytes) return blocked('RESPONSE_TOO_LARGE');
        parts.push(next.value);
      }
    } finally { await reader.cancel().catch(() => undefined); }
    let value: unknown;
    try { value = JSON.parse(Buffer.concat(parts).toString('utf8')); }
    catch { return blocked('RESPONSE_INVALID'); }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const rawChoices = (value as Record<string, unknown>).choices;
      if (Array.isArray(rawChoices) && rawChoices.length === 1) {
        const rawChoice = rawChoices[0] as Record<string, unknown> | null;
        if (rawChoice && rawChoice.finish_reason === 'length')
          return blocked('INCOMPLETE_GENERATION');
      }
    }
    if (!validResponse(value)) return blocked('RESPONSE_INVALID');
    if (value.choices[0].finish_reason !== 'stop') return blocked('COMPLETION_UNVERIFIED');
    if (value.model !== request.modelId) return blocked('MODEL_MISMATCH');
    const u = value.usage;
    if (provenance?.mode === 'native-chat' && u?.prompt_tokens !== undefined &&
        u.prompt_tokens !== provenance.inputTokens) return blocked('NATIVE_INPUT_COUNT_DRIFT');
    return {
      ...(provenance ? { formatProvenance: provenance } : {}),
      ok: true, status: 'SMOKE_COMPLETED_NOT_EVALUATED',
      modelRequested: request.modelId, modelReturned: value.model,
      finishReason: 'stop', text: value.choices[0].message.content, elapsedMs: Math.round(performance.now() - started),
      usage: {
        ...(count(u?.prompt_tokens) !== undefined ? { promptTokens: count(u?.prompt_tokens) } : {}),
        ...(count(u?.completion_tokens) !== undefined ? { completionTokens: count(u?.completion_tokens) } : {}),
        ...(count(u?.total_tokens) !== undefined ? { totalTokens: count(u?.total_tokens) } : {})
      }
    };
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
      return blocked('REQUEST_TIMEOUT');
    return blocked('REQUEST_UNAVAILABLE');
  }
}
