/** SCRUM-13: explicit, bounded local inference smoke test (not an evaluation verdict). */
export type InferenceRequest = {
  baseUrl: string;
  modelId: string;
  prompt: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
};
export type InferenceEvidence =
  | { ok: true; status: 'SMOKE_COMPLETED_NOT_EVALUATED'; modelRequested: string;
      modelReturned: string; text: string; finishReason: 'stop'; elapsedMs: number;
      usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number } }
  | { ok: false; status: 'BLOCKED'; code: string; elapsedMs: number };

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
export async function smokeInference(request: InferenceRequest): Promise<InferenceEvidence> {
  const started = performance.now();
  const blocked = (code: string): InferenceEvidence =>
    ({ ok: false, status: 'BLOCKED', code, elapsedMs: Math.round(performance.now() - started) });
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
  if (!request.prompt || !request.prompt.trim() || Buffer.byteLength(request.prompt, 'utf8') > 2048)
    return blocked('PROMPT_INVALID');
  try {
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        model: request.modelId,
        messages: [{ role: 'user', content: request.prompt }],
        temperature: 0,
        max_tokens: maxOutputTokens,
        stream: false
      })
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
    return {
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
