import { randomUUID } from 'node:crypto';
import { invokeModel, type InferenceTransport } from './adapter.js';
import { evaluateOracle } from './oracles.js';
import { digestObject, type ArmConfig, type EvalCase, type RunPlan } from './plan.js';
import { captureHostEnvironment, probeArmRuntime } from './provenance.js';
import {
  computeFromBaselineDigest,
  verifyRunReportIntegrity,
  type ReusedBaselineMeta,
  type RunReportBody,
  type SealedRunReport
} from './runner.js';
import { computeEvaluationSummary, summarizeLatency, type AttemptEvidence, type LatencySummary } from './stats.js';
import type { RemoteOperatorPolicy } from './policy.js';

export type RouteTarget = {
  name: string;
  categoryPrefixes: string[];
  arm: ArmConfig;
};

export type RouteTelemetry = {
  routeName: string;
  model: string;
  casesAssigned: number;
  scheduled: number;
  completed: number;
  graded: number;
  passed: number;
  failed: number;
  ungraded: number;
  latencyMs: LatencySummary;
  totalElapsedMs: number;
};

export type RoutedRunOptions = {
  routes: RouteTarget[];
  defaultRouteIndex?: number;
  routedArmId?: string;
  routedArmLabel?: string;
  transport?: InferenceTransport;
  mode?: 'LIVE' | 'MOCK';
  runId?: string;
  reuseFromReport?: SealedRunReport;
  remotePolicy?: RemoteOperatorPolicy;
  requireRemotePolicy?: boolean;
  onFromStart?: (arm: ArmConfig) => void | Promise<void>;
  onFromEnd?: (arm: ArmConfig) => void | Promise<void>;
  onRouteStart?: (route: RouteTarget, caseCount: number) => void | Promise<void>;
  onRouteEnd?: (route: RouteTarget) => void | Promise<void>;
  onAttemptComplete?: (attempt: AttemptEvidence, routeName: string, index: number, total: number) => void;
};

export type RoutedRunResult = {
  report: SealedRunReport;
  routeTelemetry: RouteTelemetry[];
};

/**
 * Pure deterministic category-prefix router. Never inspects prompts or ground truth.
 */
export function resolveRouteIndex(
  evalCase: Pick<EvalCase, 'category'>,
  routes: ReadonlyArray<RouteTarget>,
  defaultRouteIndex = 0
): number {
  const catLower = evalCase.category.toLowerCase();
  for (let i = 0; i < routes.length; i++) {
    for (const prefix of routes[i].categoryPrefixes) {
      if (catLower.startsWith(prefix.toLowerCase())) {
        return i;
      }
    }
  }
  return Math.min(Math.max(0, defaultRouteIndex), routes.length - 1);
}

function estimateCost(arm: ArmConfig, promptTokens: number, completionTokens: number): number {
  const inRate = arm.costPer1kInputTokensUsd ?? 0;
  const outRate = arm.costPer1kOutputTokensUsd ?? 0;
  return (promptTokens / 1000) * inRate + (completionTokens / 1000) * outRate;
}

/**
 * Executes a paired evaluation where the TO arm is a serial multi-model category router.
 * Runs one route (model) at a time so 8 GB unified-memory hardware never loads two models simultaneously.
 */
export async function runRoutedEvaluation(
  plan: RunPlan,
  options: RoutedRunOptions
): Promise<RoutedRunResult> {
  if (options.routes.length === 0) {
    throw new Error('runRoutedEvaluation requires at least one route');
  }
  const transport = options.transport ?? invokeModel;
  const mode =
    options.mode ??
    (plan.from.provider === 'mock' || options.routes.some(r => r.arm.provider === 'mock') ? 'MOCK' : 'LIVE');
  const runId = options.runId ?? randomUUID();
  const startedAt = new Date().toISOString();
  const planDigest = digestObject(plan);
  const host = captureHostEnvironment();

  const routedModelSummary = `routed(${options.routes.map(r => r.arm.model).join(' + ')})`;
  const routedToArm: ArmConfig = {
    ...plan.to,
    id: options.routedArmId ?? 'to-routed-local',
    label: options.routedArmLabel ?? `TO · Routed (${options.routes.map(r => r.name).join(' + ')})`,
    model: routedModelSummary
  };

  // Validate and reuse FROM baseline if provided, otherwise run FROM serially first
  let fromAttempts: AttemptEvidence[] = [];
  let reusedFrom: ReusedBaselineMeta | undefined;
  let fromProv = await probeArmRuntime(plan.from, mode);

  if (options.reuseFromReport) {
    const prior = options.reuseFromReport;
    if (!verifyRunReportIntegrity(prior)) {
      throw new Error(`Cannot reuse FROM baseline: prior report ${prior.runId} failed SHA-256 integrity verification.`);
    }
    if (prior.mode !== mode) {
      throw new Error(`Cannot reuse FROM baseline: mode mismatch (prior is "${prior.mode}", current run is "${mode}").`);
    }
    const expectedDigest = computeFromBaselineDigest(plan, mode);
    if (!prior.fromBaselineDigest || prior.fromBaselineDigest !== expectedDigest) {
      throw new Error('Cannot reuse FROM baseline: missing or mismatched fromBaselineDigest.');
    }
    fromAttempts = prior.attempts.filter(a => a.armRole === 'from').map(a => ({ ...a }));
    if (prior.provenance?.from) {
      fromProv = prior.provenance.from;
    }
    reusedFrom = {
      sourceRunId: prior.runId,
      sourceEvidenceDigest: prior.evidenceDigest,
      sourceCompletedAt: prior.completedAt,
      sourceModel: prior.from.model
    };
  } else {
    if (options.onFromStart) {
      await options.onFromStart(plan.from);
    }
    const fromTotal = plan.cases.length * plan.execution.repetitions;
    let fromDone = 0;
    for (let repeat = 1; repeat <= plan.execution.repetitions; repeat++) {
      for (const evalCase of plan.cases) {
        const response = await transport({
          arm: plan.from,
          caseId: evalCase.id,
          repeat,
          prompt: evalCase.prompt,
          systemPrompt: evalCase.systemPrompt,
          remotePolicy: options.remotePolicy,
          requireRemotePolicy: options.requireRemotePolicy
        });
        const oracleResult = await evaluateOracle(evalCase.oracle, response);
        const promptTokens = response.ok ? (response.usage.promptTokens ?? 0) : 0;
        const completionTokens = response.ok ? (response.usage.completionTokens ?? 0) : 0;
        const attempt: AttemptEvidence = {
          armRole: 'from',
          armId: plan.from.id,
          caseId: evalCase.id,
          category: evalCase.category,
          repeat,
          completed: response.ok,
          verdict: oracleResult.verdict,
          reason: oracleResult.reason,
          ...(oracleResult.details ? { details: oracleResult.details } : {}),
          rawText: response.ok ? response.text : null,
          elapsedMs: response.elapsedMs,
          promptTokens,
          completionTokens,
          estimatedCostUsd: estimateCost(plan.from, promptTokens, completionTokens)
        };
        fromAttempts.push(attempt);
        fromDone++;
        if (options.onAttemptComplete) {
          options.onAttemptComplete(attempt, 'from-baseline', fromDone, fromTotal);
        }
      }
    }
    if (options.onFromEnd) {
      await options.onFromEnd(plan.from);
    }
  }

  // Partition cases across routes deterministically by category prefix
  const defaultIdx = options.defaultRouteIndex ?? 0;
  const buckets: EvalCase[][] = options.routes.map(() => []);
  for (const evalCase of plan.cases) {
    const idx = resolveRouteIndex(evalCase, options.routes, defaultIdx);
    buckets[idx].push(evalCase);
  }

  const totalToSlots = plan.cases.length * plan.execution.repetitions;
  let completedToSlots = 0;
  const toAttemptMap = new Map<string, AttemptEvidence>();
  const routeTelemetry: RouteTelemetry[] = [];

  // Execute each route strictly serially (load -> evaluate assigned cases -> unload)
  for (let rIdx = 0; rIdx < options.routes.length; rIdx++) {
    const route = options.routes[rIdx];
    const assigned = buckets[rIdx];
    const routeAttempts: AttemptEvidence[] = [];

    if (assigned.length > 0 && options.onRouteStart) {
      await options.onRouteStart(route, assigned.length);
    }

    for (let repeat = 1; repeat <= plan.execution.repetitions; repeat++) {
      for (const evalCase of assigned) {
        const response = await transport({
          arm: route.arm,
          caseId: evalCase.id,
          repeat,
          prompt: evalCase.prompt,
          systemPrompt: evalCase.systemPrompt,
          remotePolicy: options.remotePolicy,
          requireRemotePolicy: options.requireRemotePolicy
        });
        const oracleResult = await evaluateOracle(evalCase.oracle, response);
        const promptTokens = response.ok ? (response.usage.promptTokens ?? 0) : 0;
        const completionTokens = response.ok ? (response.usage.completionTokens ?? 0) : 0;

        const attempt: AttemptEvidence = {
          armRole: 'to',
          armId: routedToArm.id,
          caseId: evalCase.id,
          category: evalCase.category,
          repeat,
          completed: response.ok,
          verdict: oracleResult.verdict,
          reason: `[route:${route.name}:${route.arm.model}] ${oracleResult.reason}`,
          ...(oracleResult.details ? { details: oracleResult.details } : {}),
          rawText: response.ok ? response.text : null,
          elapsedMs: response.elapsedMs,
          promptTokens,
          completionTokens,
          estimatedCostUsd: estimateCost(route.arm, promptTokens, completionTokens)
        };

        routeAttempts.push(attempt);
        toAttemptMap.set(`${evalCase.id}::${repeat}`, attempt);
        completedToSlots++;
        if (options.onAttemptComplete) {
          options.onAttemptComplete(attempt, route.name, completedToSlots, totalToSlots);
        }
      }
    }

    if (assigned.length > 0 && options.onRouteEnd) {
      await options.onRouteEnd(route);
    }

    const passed = routeAttempts.filter(a => a.verdict === 'PASS').length;
    const failed = routeAttempts.filter(a => a.verdict === 'FAIL').length;
    const ungraded = routeAttempts.filter(a => a.verdict === 'UNGRADED').length;
    const completedLatencies = routeAttempts.filter(a => a.completed).map(a => a.elapsedMs);
    routeTelemetry.push({
      routeName: route.name,
      model: route.arm.model,
      casesAssigned: assigned.length,
      scheduled: routeAttempts.length,
      completed: routeAttempts.filter(a => a.completed).length,
      graded: passed + failed,
      passed,
      failed,
      ungraded,
      latencyMs: summarizeLatency(completedLatencies),
      totalElapsedMs: routeAttempts.reduce((s, a) => s + a.elapsedMs, 0)
    });
  }

  // Reassemble TO attempts in canonical plan order
  const toAttempts: AttemptEvidence[] = [];
  for (let repeat = 1; repeat <= plan.execution.repetitions; repeat++) {
    for (const evalCase of plan.cases) {
      const a = toAttemptMap.get(`${evalCase.id}::${repeat}`);
      if (a) toAttempts.push(a);
    }
  }

  const attempts = [...fromAttempts, ...toAttempts];
  const completedAt = new Date().toISOString();
  const summary = computeEvaluationSummary(plan.from, routedToArm, attempts, plan.gates, {
    cases: plan.cases,
    repetitions: plan.execution.repetitions
  });

  const toProv = {
    provider: routedToArm.provider,
    baseUrl: options.routes.map(r => r.arm.baseUrl).join(' + '),
    modelRequested: routedModelSummary,
    runtimeName: options.routes.map(r => `${r.name}=${r.arm.hardware?.runtime ?? r.arm.provider}`).join(' | '),
    capturedAt: completedAt
  };

  const body: RunReportBody = {
    schemaVersion: '2.0',
    runId,
    planId: plan.planId,
    title: `${plan.title} — Two-Model Local Routed Validation`,
    planDigest,
    fromBaselineDigest: computeFromBaselineDigest(plan, mode),
    startedAt,
    completedAt,
    mode,
    from: plan.from,
    to: routedToArm,
    provenance: {
      host,
      from: fromProv,
      to: toProv
    },
    ...(reusedFrom ? { reusedFrom } : {}),
    attempts,
    summary
  };

  return {
    report: {
      ...body,
      evidenceDigest: digestObject(body)
    },
    routeTelemetry
  };
}
