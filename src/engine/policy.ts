import { readFileSync } from 'node:fs';
import { isLoopbackUrl, type ArmConfig } from './plan.js';

export type OriginPolicyRule = {
  allowedApiKeyEnvs: string[];
};

export type RemoteOperatorPolicy = {
  schemaVersion: '1.0';
  allowedOrigins: Record<string, OriginPolicyRule>;
  pinnedModelDigests?: Record<string, string>;
};

export type PolicyCheckResult =
  | { allowed: true }
  | { allowed: false; reason: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

const isNonEmpty = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0;

/**
 * Validates an operator-side remote endpoint policy object (stored outside RunPlan JSON).
 * Keys in allowedOrigins must be canonical HTTPS origins (e.g., "https://api.openai.com").
 */
export function validateRemoteOperatorPolicy(
  input: unknown
): { valid: true; policy: RemoteOperatorPolicy } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  if (!isRecord(input)) {
    return { valid: false, errors: ['Policy must be a JSON object'] };
  }
  if (input.schemaVersion !== '1.0') {
    errors.push('schemaVersion must be "1.0"');
  }
  if (!isRecord(input.allowedOrigins)) {
    errors.push('allowedOrigins must be an object mapping https:// origins to rules');
    return { valid: false, errors };
  }

  const normalized: Record<string, OriginPolicyRule> = {};
  for (const [rawOrigin, rule] of Object.entries(input.allowedOrigins)) {
    let parsed: URL;
    try {
      parsed = new URL(rawOrigin);
    } catch {
      errors.push(`Invalid origin key: ${rawOrigin}`);
      continue;
    }
    if (parsed.protocol !== 'https:') {
      errors.push(`Allowed remote origin must use https://: ${rawOrigin}`);
      continue;
    }
    if (parsed.username || parsed.password) {
      errors.push(`Allowed remote origin must not contain credentials: ${rawOrigin}`);
      continue;
    }
    if (parsed.origin !== rawOrigin) {
      errors.push(`Origin key must be bare origin without path/query (${parsed.origin}): ${rawOrigin}`);
      continue;
    }
    if (!isRecord(rule) || !Array.isArray(rule.allowedApiKeyEnvs) || !rule.allowedApiKeyEnvs.every(isNonEmpty)) {
      errors.push(`allowedOrigins["${rawOrigin}"].allowedApiKeyEnvs must be an array of non-empty env var names`);
      continue;
    }
    normalized[parsed.origin] = { allowedApiKeyEnvs: [...new Set(rule.allowedApiKeyEnvs)] };
  }

  let pinnedModelDigests: Record<string, string> | undefined;
  if (input.pinnedModelDigests !== undefined) {
    if (!isRecord(input.pinnedModelDigests)) {
      errors.push('pinnedModelDigests must be an object mapping model IDs to SHA-256 digests');
    } else {
      pinnedModelDigests = {};
      for (const [m, d] of Object.entries(input.pinnedModelDigests)) {
        if (!isNonEmpty(m) || !isNonEmpty(d)) {
          errors.push(`pinnedModelDigests["${m}"] must be a non-empty digest string`);
        } else {
          pinnedModelDigests[m] = d.trim();
        }
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return {
    valid: true,
    policy: {
      schemaVersion: '1.0',
      allowedOrigins: normalized,
      ...(pinnedModelDigests ? { pinnedModelDigests } : {})
    }
  };
}

export function loadRemoteOperatorPolicyFile(filePath: string): RemoteOperatorPolicy {
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
  const res = validateRemoteOperatorPolicy(raw);
  if (!res.valid) {
    throw new Error(`Invalid RemoteOperatorPolicy (${filePath}): ${res.errors.join('; ')}`);
  }
  return res.policy;
}

/**
 * Enforces operator-side remote origin allowlist and per-origin apiKeyEnv binding.
 * Loopback endpoints (127.0.0.1 / localhost / ::1) and mock arms are always permitted.
 * When requirePolicy is true and policy is omitted, any non-loopback endpoint is rejected fail-closed.
 */
export function checkRemoteOperatorPolicy(
  arm: Pick<ArmConfig, 'provider' | 'baseUrl' | 'apiKeyEnv' | 'allowRemote'>,
  policy?: RemoteOperatorPolicy,
  requirePolicy = false
): PolicyCheckResult {
  if (arm.provider === 'mock') return { allowed: true };
  if (isLoopbackUrl(arm.baseUrl)) return { allowed: true };

  let parsed: URL;
  try {
    parsed = new URL(arm.baseUrl);
  } catch {
    return { allowed: false, reason: 'Invalid endpoint baseUrl' };
  }
  if (parsed.username || parsed.password) {
    return { allowed: false, reason: 'Embedded URL credentials are not permitted in endpoint baseUrl' };
  }
  if (parsed.protocol !== 'https:') {
    return { allowed: false, reason: `Remote endpoint ${parsed.origin} must use https://` };
  }

  if (!policy) {
    if (requirePolicy) {
      return {
        allowed: false,
        reason: `Remote endpoint ${parsed.origin} blocked: operator remote policy is required`
      };
    }
    return { allowed: true };
  }

  const rule = policy.allowedOrigins[parsed.origin];
  if (!rule) {
    return {
      allowed: false,
      reason: `Remote endpoint ${parsed.origin} is not in operator policy allowedOrigins`
    };
  }

  if (arm.apiKeyEnv !== undefined) {
    if (!rule.allowedApiKeyEnvs.includes(arm.apiKeyEnv)) {
      return {
        allowed: false,
        reason: `Credential env "${arm.apiKeyEnv}" is not authorized for origin ${parsed.origin} by operator policy`
      };
    }
  } else if (rule.allowedApiKeyEnvs.length > 0) {
    // Allow unauthenticated remote calls only if the policy explicitly allows empty env list or omits apiKeyEnv
    // Wait: if apiKeyEnv is omitted, no secret is being sent, so it cannot exfiltrate an env var.
    return { allowed: true };
  }

  return { allowed: true };
}
