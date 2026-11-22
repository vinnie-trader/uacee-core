import type { PreflightProbes, Side } from '../validation/semantic-preflight.js';

/** Explicit human-managed map: profile endpoint_ref alias -> local LM Studio base URL. */
export type LmStudioDiscoveryConfig = {
  endpoints: Readonly<Record<string, string>>;
  sideEndpointRefs: Readonly<Record<Side, string>>;
  timeoutMs?: number;
};
type ModelListing = { data: { id: string }[] };

function localModelsUrl(base: string): URL | undefined {
  try {
    const url = new URL(base);
    // Restrict to a literal IPv4 loopback host; do not trust DNS, redirects or arbitrary URLs.
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
        !url.port || url.username || url.password || url.search || url.hash ||
        (url.pathname !== '/' && url.pathname !== '')) return;
    return new URL('/v1/models', url);
  } catch {
    return;
  }
}

function isModelListing(value: unknown): value is ModelListing {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const data = (value as { data?: unknown }).data;
  return Array.isArray(data) && data.every(item =>
    typeof item === 'object' && item !== null && !Array.isArray(item) &&
    typeof (item as { id?: unknown }).id === 'string' &&
    (item as { id: string }).id.length > 0
  );
}

/**
 * Read-only model discovery. No prompts, no inference, no runtime version claims.
 * Returns only boolean pass/fail and never creates a false READY on HTTP errors.
 * Model revisions / quantization are NOT independently confirmed by this adapter.
 */
export function createLmStudioDiscoveryProbes(config: LmStudioDiscoveryConfig): Pick<PreflightProbes, 'model' | 'runtime'> {
  const timeoutMs = config.timeoutMs ?? 2000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000)
    throw new RangeError('timeoutMs must be an integer between 1 and 10000');

  // Make a defensive copy so callers cannot change validated endpoint settings later.
  const urls = new Map<string, URL>();
  for (const [alias, base] of Object.entries(config.endpoints)) {
    if (!alias.trim() || typeof base !== 'string') throw new Error('Invalid endpoint configuration');
    const url = localModelsUrl(base);
    if (!url) throw new Error('LM Studio endpoints must use http://127.0.0.1:<port> with no path, query or credentials');
    urls.set(alias, url);
  }
  const refs = { ...config.sideEndpointRefs };

  async function discover(side: Side, endpointRef: string): Promise<ModelListing | undefined> {
    if (refs[side] !== endpointRef) return;
    const url = urls.get(endpointRef);
    if (!url) return;
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: 'application/json' }
      });
      if (!response.ok) return;
      // Bounded response size; avoid unexpectedly large local-server payloads.
      const reader = response.body?.getReader();
      if (!reader) return;
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (true) {
          const result = await reader.read();
          if (result.done) break;
          total += result.value.byteLength;
          if (total > 1024 * 1024) return;
          chunks.push(result.value);
        }
      } finally { await reader.cancel().catch(() => undefined); }
      const raw = Buffer.concat(chunks).toString('utf8');
      const parsed: unknown = JSON.parse(raw);
      return isModelListing(parsed) ? parsed : undefined;
    } catch {
      return;
    }
  }

  return {
    runtime: async (side, runtime) => {
      if (runtime.name.toLowerCase().replace(/\s+/g, '') !== 'lmstudio') return false;
      // This establishes availability of the model-listing API, NOT a runtime version attestation.
      return (await discover(side, runtime.endpoint_ref)) !== undefined;
    },
    model: async (side, model) => {
      const data = await discover(side, refs[side]);
      return data?.data.some(item => item.id === model.id) ?? false;
    }
  };
}
