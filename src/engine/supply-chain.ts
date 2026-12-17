import type { ArmConfig } from './plan.js';
import type { ArmRuntimeProvenance } from './provenance.js';

export const SAFE_MODEL_FORMATS = new Set(['gguf', 'safetensors', 'mlx']);
export const UNSAFE_MODEL_FORMATS = new Set(['pkl', 'pickle', 'pt', 'pth', 'bin', 'ckpt', 'pytorch']);

export type SupplyChainCheckOptions = {
  requireSafeFormat?: boolean;
  requirePinnedModel?: boolean;
  expectedModelDigest?: string;
  pinnedModelDigests?: Record<string, string>;
};

export type SupplyChainCheckResult =
  | { ok: true }
  | { ok: false; code: 'UNSAFE_MODEL_FORMAT' | 'UNPINNED_MODEL_TAG' | 'MODEL_DIGEST_MISSING' | 'MODEL_DIGEST_MISMATCH'; reason: string };

function normalizeDigest(raw: string): string {
  return raw.trim().toLowerCase().replace(/^sha256:/, '');
}

/**
 * Enforces model supply-chain controls before evaluation:
 * 1. Always rejects known executable/pickle weight formats (.pkl, .pt, .bin, .ckpt).
 * 2. Optionally enforces safe tensor-only formats (gguf, safetensors, mlx).
 * 3. Optionally blocks unpinned ':latest' model tags.
 * 4. Verifies exact SHA-256 weight digest when pinned via arm or operator policy.
 */
export function checkModelSupplyChain(
  arm: Pick<ArmConfig, 'model' | 'provider'>,
  provenance: Pick<ArmRuntimeProvenance, 'modelFormat' | 'modelDigest'>,
  options: SupplyChainCheckOptions = {}
): SupplyChainCheckResult {
  if (arm.provider === 'mock') return { ok: true };

  // 1. Always reject executable pickle / PyTorch bytecode formats
  const rawFmt = provenance.modelFormat?.trim().toLowerCase();
  if (rawFmt) {
    if (UNSAFE_MODEL_FORMATS.has(rawFmt) || /\b(pickle|pkl|pytorch)\b/.test(rawFmt)) {
      return {
        ok: false,
        code: 'UNSAFE_MODEL_FORMAT',
        reason: `Model "${arm.model}" uses unsafe executable format "${provenance.modelFormat}" (only safetensors/GGUF/MLX allowed)`
      };
    }
    if (options.requireSafeFormat && !SAFE_MODEL_FORMATS.has(rawFmt)) {
      return {
        ok: false,
        code: 'UNSAFE_MODEL_FORMAT',
        reason: `Model "${arm.model}" format "${provenance.modelFormat}" is not in allowed safe formats (gguf, safetensors, mlx)`
      };
    }
  } else if (options.requireSafeFormat) {
    return {
      ok: false,
      code: 'UNSAFE_MODEL_FORMAT',
      reason: `Model "${arm.model}" did not report a verifiable safe weight format (gguf, safetensors, mlx)`
    };
  }

  // 2. Reject unpinned ':latest' tags when strict pinning is required
  if (options.requirePinnedModel && /:latest$/i.test(arm.model.trim())) {
    return {
      ok: false,
      code: 'UNPINNED_MODEL_TAG',
      reason: `Model "${arm.model}" uses an unpinned :latest tag; pin an immutable version or digest`
    };
  }

  // 3. Verify pinned SHA-256 weight digest if configured
  const expectedRaw = options.expectedModelDigest ?? options.pinnedModelDigests?.[arm.model];
  if (expectedRaw) {
    if (!provenance.modelDigest) {
      return {
        ok: false,
        code: 'MODEL_DIGEST_MISSING',
        reason: `Model "${arm.model}" requires pinned weight digest (${expectedRaw}) but runtime did not report a digest`
      };
    }
    const expectedHex = normalizeDigest(expectedRaw);
    const actualHex = normalizeDigest(provenance.modelDigest);
    if (expectedHex !== actualHex) {
      return {
        ok: false,
        code: 'MODEL_DIGEST_MISMATCH',
        reason: `Model "${arm.model}" digest mismatch: expected sha256:${expectedHex.slice(0, 12)}…, got sha256:${actualHex.slice(0, 12)}…`
      };
    }
  }

  return { ok: true };
}
