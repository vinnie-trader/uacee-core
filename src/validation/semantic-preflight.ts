import { validateProfile } from './profile-validator.js';

export type Side = 'from' | 'to';
type Model = { id: string; revision: string; quantization: string; context_window_tokens: number };
type Runtime = { name: string; version: string; endpoint_ref: string };
type Config = { model: Model; runtime: Runtime; machine: { ram_gb: number }; generation: { max_output_tokens: number } };
type Profile = {
  from: Config; to: Config;
  task_suite: { fixture_ids: string[]; evidence: { source_ref: string; rights_confirmed: boolean } };
  oracle: { expected_result_ref: string; verified_by: string };
  tools: { mcp_allowlist: string[]; network_access: boolean };
  execution: { sandbox_required: boolean };
  acceptance: { max_peak_ram_gb: number };
  provenance: { source_commit: string; harness_version: string };
};
export type PreflightStatus = 'READY' | 'WARNING' | 'BLOCKED';
export type Finding = { code: string; severity: 'WARNING' | 'BLOCKED'; path: string; message: string };
export type PreflightResult = { status: PreflightStatus; executionReady: boolean; schemaValid: boolean; findings: Finding[]; verifiedChecks: string[] };

/** Probes must perform real checks in the caller's authorised environment. */
export type PreflightProbes = {
  model?: (side: Side, model: Model) => Promise<boolean>;
  runtime?: (side: Side, runtime: Runtime) => Promise<boolean>;
  hardware?: (side: Side, config: Config) => Promise<boolean>;
  fixtures?: (ids: string[], sourceRef: string) => Promise<boolean>;
  oracle?: (expectedRef: string, verifiedBy: string) => Promise<boolean>;
  sandbox?: () => Promise<boolean>;
  mcpPermissions?: (allowlist: string[]) => Promise<boolean>;
  networkPermission?: () => Promise<boolean>;
  telemetry?: () => Promise<boolean>;
};
const isPlaceholder = (value: string): boolean =>
  /^(?:unknown|pending|latest|head|main|not[-_ ]|to[-_ ]not[-_ ]|to[-_ ]unconfigured)/i.test(value.trim()) ||
  /NOT.YET.AUTHORED/i.test(value);

/** Structural validity never implies execution readiness. */
export async function preflightProfile(input: unknown, probes: PreflightProbes = {}): Promise<PreflightResult> {
  const schema = await validateProfile(input);
  const findings: Finding[] = [];
  const verifiedChecks: string[] = [];
  const add = (severity: Finding['severity'], code: string, path: string, message: string): void => {
    findings.push({ severity, code, path, message });
  };
  if (!schema.valid) {
    for (const error of schema.issues) add('BLOCKED', 'SCHEMA_INVALID', error.path, error.message);
    return { status: 'BLOCKED', executionReady: false, schemaValid: false, findings, verifiedChecks };
  }
  // The JSON Schema validator has already verified every field used below.
  const p = input as Profile;
  const check = async (name: string, path: string, operation?: () => Promise<boolean>): Promise<void> => {
    if (!operation) { add('BLOCKED', 'CHECK_UNAVAILABLE', path, name + ' verification adapter not supplied'); return; }
    try {
      if ((await operation()) === true) verifiedChecks.push(name);
      else add('BLOCKED', 'CHECK_FAILED', path, name + ' verification failed');
    } catch {
      add('BLOCKED', 'CHECK_ERROR', path, name + ' verification threw an error');
    }
  };

  for (const side of ['from', 'to'] as const) {
    const c = p[side];
    if (isPlaceholder(c.model.id)) add('BLOCKED', 'MODEL_UNSELECTED', `/${side}/model/id`, 'Model is not selected');
    if (isPlaceholder(c.model.revision)) add('BLOCKED', 'REVISION_UNPINNED', `/${side}/model/revision`, 'Model revision not pinned');
    if (isPlaceholder(c.model.quantization)) add('BLOCKED', 'QUANTIZATION_UNKNOWN', `/${side}/model/quantization`, 'Quantization not identified');
    if (isPlaceholder(c.runtime.version)) add('BLOCKED', 'RUNTIME_VERSION_UNKNOWN', `/${side}/runtime/version`, 'Runtime version not identified');
    if (isPlaceholder(c.runtime.endpoint_ref)) add('BLOCKED', 'ENDPOINT_UNCONFIGURED', `/${side}/runtime/endpoint_ref`, 'Runtime endpoint not configured');
    if (c.generation.max_output_tokens >= c.model.context_window_tokens)
      add('BLOCKED', 'CONTEXT_BUDGET', `/${side}/generation/max_output_tokens`, 'Output budget leaves no room for the prompt');
    if (p.acceptance.max_peak_ram_gb > c.machine.ram_gb)
      add('WARNING', 'RAM_BUDGET', `/${side}/machine/ram_gb`, 'RAM limit exceeds declared machine RAM; hardware probe must assess fit');
    await check(`${side}.model`, `/${side}/model`, probes.model && (() => probes.model!(side, c.model)));
    await check(`${side}.runtime`, `/${side}/runtime`, probes.runtime && (() => probes.runtime!(side, c.runtime)));
    await check(`${side}.hardware`, `/${side}/machine`, probes.hardware && (() => probes.hardware!(side, c)));
  }

  if (!p.task_suite.evidence.rights_confirmed)
    add('BLOCKED', 'RIGHTS_DENIED', '/task_suite/evidence/rights_confirmed', 'Evidence use rights are not confirmed');
  if (isPlaceholder(p.task_suite.evidence.source_ref))
    add('BLOCKED', 'FIXTURES_UNAVAILABLE', '/task_suite/evidence/source_ref', 'Fixture source is a placeholder');
  await check('fixtures', '/task_suite', probes.fixtures && (() => probes.fixtures!(p.task_suite.fixture_ids, p.task_suite.evidence.source_ref)));

  if (isPlaceholder(p.oracle.expected_result_ref) || isPlaceholder(p.oracle.verified_by))
    add('BLOCKED', 'ORACLE_UNVERIFIED', '/oracle', 'Independent oracle is missing or unverified');
  await check('oracle', '/oracle', probes.oracle && (() => probes.oracle!(p.oracle.expected_result_ref, p.oracle.verified_by)));

  if (!/^[a-f0-9]{7,40}$/i.test(p.provenance.source_commit))
    add('BLOCKED', 'COMMIT_UNPINNED', '/provenance/source_commit', 'Harness must use a pinned commit hash');
  if (isPlaceholder(p.provenance.harness_version))
    add('BLOCKED', 'HARNESS_UNIMPLEMENTED', '/provenance/harness_version', 'Harness version is unverified');

  await check('sandbox', '/execution/sandbox_required', probes.sandbox);
  if (p.tools.mcp_allowlist.length)
    await check('mcpPermissions', '/tools/mcp_allowlist', probes.mcpPermissions && (() => probes.mcpPermissions!(p.tools.mcp_allowlist)));
  if (p.tools.network_access)
    await check('networkPermission', '/tools/network_access', probes.networkPermission);

  if (!probes.telemetry) add('WARNING', 'TELEMETRY_UNAVAILABLE', '/execution', 'Optional telemetry check unavailable');
  else {
    try {
      if ((await probes.telemetry()) === true) verifiedChecks.push('telemetry');
      else add('WARNING', 'TELEMETRY_UNAVAILABLE', '/execution', 'Optional telemetry unavailable');
    } catch {
      add('WARNING', 'TELEMETRY_UNAVAILABLE', '/execution', 'Optional telemetry check raised an error');
    }
  }

  const status: PreflightStatus = findings.some(f => f.severity === 'BLOCKED')
    ? 'BLOCKED' : findings.length ? 'WARNING' : 'READY';
  return { status, schemaValid: true, executionReady: status === 'READY', findings, verifiedChecks };
}
