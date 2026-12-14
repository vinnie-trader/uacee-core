import { createHash } from 'node:crypto';

export type Message = Readonly<{ role: 'system' | 'user'; content: string }>;
export type FormatMode = 'exact-replay' | 'native-chat';
export type NativeBinding = Readonly<{
  family: 'qwen' | 'granite'; endpoint: string; model: string;
  weightsSha256: string; runtimeSha256: string; templateSha256: string; contextTokens: number; margin: number;
}>;
export type NativeObservation = {
  binding: NativeBinding; session: string; requestSha256: string; sourceSha256: string;
  renderedUtf8: Uint8Array; effectiveSystem: string | null; inputTokens: number;
  outputCap: number; temperature: number;
  // Digest of the ordered rendered token IDs when the adapter can witness them.
  renderedTokensSha256?: string;
};

/** Installed by the embedding runner, outside the request. Inspection must not submit inference. */
export interface NativeAdapter {
  expected: NativeBinding;
  /** Independent per-source reference for this binding and configured smoke settings. */
  expectedRender(sourceSha256: string): { renderedTextSha256: string; inputTokens: number } | undefined;
  inspect(body: string): Promise<NativeObservation>;
  isCurrent(session: string): boolean;
  // Implementations must revalidate the session/peer before writing the supplied bytes.
  send(session: string, endpoint: URL, init: RequestInit): Promise<Response>;
}

export const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const validHash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const whole = (value: number) => Number.isSafeInteger(value) && value >= 0;

export type FormatProvenance = {
  mode: FormatMode; sourceSha256: string; requestSha256: string; renderedTextSha256: string | null;
  renderedTokensSha256: string | null; effectiveSystemSha256: string | null;
  systemEvidence: 'absent' | 'explicit' | 'unobserved'; templateSha256: string | null;
  weightsSha256: string | null; runtimeSha256: string | null;
  inputTokens: number | null; contextTokens: number | null; margin: number | null; outputCap: number;
};

export function canonicalMessages(input: unknown): Message[] | undefined {
  if (!Array.isArray(input) || (input.length !== 1 && input.length !== 2)) return;
  const messages: Message[] = [];
  for (const [index, item] of input.entries()) {
    const role = index === input.length - 1 ? 'user' : 'system';
    if (!item || Object.keys(item).sort().join(',') !== 'content,role' ||
        item.role !== role || typeof item.content !== 'string' || !item.content.trim() ||
        Buffer.from(item.content, 'utf8').toString('utf8') !== item.content || /<\|(?:im_start|im_end|start_of_role|end_of_role|end_of_text)\|>/.test(item.content)) return;
    messages.push({ role, content: item.content });
  }
  if (messages.reduce((sum, m) => sum + Buffer.byteLength(m.content), 0) > 2048) return;
  return messages;
}

export function sourceHash(messages: readonly Message[]) {
  return hash(JSON.stringify(messages.map(({ role, content }) => [role, content])));
}

export async function prepareNative(adapter: NativeAdapter, url: URL, model: string, messages: Message[],
                                    body: string, cap: number) {
  const expected = { ...adapter.expected };
  if (!['granite','qwen'].includes(expected.family) || expected.endpoint !== url.href || expected.model !== model ||
      ![expected.weightsSha256, expected.runtimeSha256, expected.templateSha256].every(validHash) ||
      !whole(expected.contextTokens) || !whole(expected.margin)) return;
  const canonical = sourceHash(messages), request = hash(body);
  const system = messages[0].role === 'system' ? messages[0].content : null;
  const pin = adapter.expectedRender(canonical);
  if (!pin || !validHash(pin.renderedTextSha256) || !whole(pin.inputTokens) || pin.inputTokens < 1) return;
  const { renderedTextSha256, inputTokens } = pin;
  const seen = await adapter.inspect(body);
  if (!seen?.binding || !Object.entries(expected).every(([k,v]) => seen.binding[k as keyof NativeBinding] === v) ||
      typeof seen.session !== 'string' || !seen.session || seen.requestSha256 !== request ||
      seen.sourceSha256 !== canonical || seen.effectiveSystem !== system || seen.temperature !== 0 ||
      seen.outputCap !== cap || !whole(seen.inputTokens) || seen.inputTokens !== inputTokens ||
      seen.inputTokens > expected.contextTokens - expected.margin - cap ||
      !(seen.renderedUtf8 instanceof Uint8Array) || !seen.renderedUtf8.length || hash(seen.renderedUtf8) !== renderedTextSha256 ||
      (seen.renderedTokensSha256 !== undefined && !validHash(seen.renderedTokensSha256))) return;
  // The adapter supplies the actual rendered UTF-8 bytes. Reject invalid encoding.
  new TextDecoder('utf-8', { fatal: true }).decode(seen.renderedUtf8);
  const provenance: FormatProvenance = {
    mode: 'native-chat', sourceSha256: canonical, requestSha256: request, renderedTextSha256,
    renderedTokensSha256: seen.renderedTokensSha256 ?? null, effectiveSystemSha256: system === null ? null : hash(system),
    systemEvidence: system === null ? 'absent' : 'explicit', templateSha256: expected.templateSha256,
    weightsSha256: expected.weightsSha256, runtimeSha256: expected.runtimeSha256,
    inputTokens: seen.inputTokens, contextTokens: expected.contextTokens, margin: expected.margin, outputCap: cap
  };
  return { session: seen.session, provenance };
}
