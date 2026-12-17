import { randomUUID } from 'node:crypto';
import { digestObject, type ArmConfig, type RunPlan } from './plan.js';
import { invokeModel, type InferenceTransport } from './adapter.js';
import { evaluateOracle } from './oracles.js';
import {
  captureHostEnvironment,
  probeArmRuntime,
  type ArmRuntimeProvenance,
  type RunProvenance
} from './provenance.js';
import { computeEvaluationSummary, type AttemptEvidence, type EvaluationSummary } from './stats.js';
import type { RemoteOperatorPolicy } from './policy.js';
import { checkModelSupplyChain } from './supply-chain.js';

export type ReusedBaselineMeta = {
  sourceRunId: string;
  sourceCompletedAt: string;
  sourceEvidenceDigest: string;
  sourceModel: string;
};

export type RunReportBody = {
  schemaVersion: '2.0';
  runId: string;
  planId: string;
  title: string;
  planDigest: string;
  fromBaselineDigest?: string;
  startedAt: string;
  completedAt: string;
  mode: 'LIVE' | 'MOCK';
  from: ArmConfig;
  to: ArmConfig;
  provenance?: RunProvenance;
  reusedFrom?: ReusedBaselineMeta;
  attempts: AttemptEvidence[];
  summary: EvaluationSummary;
};

export type SealedRunReport = RunReportBody & {
  evidenceDigest: string;
};

export type RunOptions = {
  transport?: InferenceTransport;
  mode?: 'LIVE' | 'MOCK';
  runId?: string;
  reuseFromReport?: SealedRunReport;
  remotePolicy?: RemoteOperatorPolicy;
  requireRemotePolicy?: boolean;
  requireSafeFormat?: boolean;
  requirePinnedModel?: boolean;
  onArmStart?: (role: 'from' | 'to', arm: ArmConfig) => void | Promise<void>;
  onArmEnd?: (role: 'from' | 'to', arm: ArmConfig) => void | Promise<void>;
  onAttemptComplete?: (attempt: AttemptEvidence, index: number, total: number) => void;
};

export function computeFromBaselineDigest(plan: RunPlan, mode: 'LIVE' | 'MOCK'): string {
  return digestObject({
    mode,
    repetitions: plan.execution.repetitions,
    from: {
      provider: plan.from.provider,
      baseUrl: plan.from.baseUrl,
      model: plan.from.model,
      temperature: plan.from.temperature,
      maxOutputTokens: plan.from.maxOutputTokens,
      timeoutMs: plan.from.timeoutMs,
      seed: plan.from.seed ?? null,
      systemPrompt: plan.from.systemPrompt ?? null,
      extraBody: plan.from.extraBody ?? null
    },
    cases: plan.cases
  });
}

function validateReusableBaseline(plan: RunPlan, mode: 'LIVE' | 'MOCK', prior: SealedRunReport): AttemptEvidence[] {
  if (!verifyRunReportIntegrity(prior)) {
    throw new Error(`Cannot reuse FROM baseline: prior report ${prior.runId} failed SHA-256 integrity verification.`);
  }
  if (prior.mode !== mode) {
    throw new Error(`Cannot reuse FROM baseline: mode mismatch (prior is "${prior.mode}", current run is "${mode}").`);
  }
  const expectedDigest = computeFromBaselineDigest(plan, mode);
  if (!prior.fromBaselineDigest || prior.fromBaselineDigest !== expectedDigest) {
    throw new Error(
      `Cannot reuse FROM baseline: missing or mismatched fromBaselineDigest (cases, oracles, repetitions, or FROM inference/runtime settings differ).`
    );
  }
  if (prior.from.model !== plan.from.model || prior.from.maxOutputTokens !== plan.from.maxOutputTokens || prior.from.temperature !== plan.from.temperature) {
    throw new Error(
      `Cannot reuse FROM baseline: FROM arm config mismatch (model/maxOutputTokens/temperature differ).`
    );
  }
  const fromAttempts = prior.attempts.filter(a => a.armRole === 'from');
  const expectedSlots = new Set<string>();
  for (let repeat = 1; repeat <= plan.execution.repetitions; repeat++) {
    for (const c of plan.cases) {
      expectedSlots.add(`${c.id}::${repeat}`);
    }
  }
  if (fromAttempts.length !== expectedSlots.size) {
    throw new Error(
      `Cannot reuse FROM baseline: slot count mismatch (prior has ${fromAttempts.length} FROM attempts, plan expects ${expectedSlots.size}).`
    );
  }
  const seenSlots = new Set<string>();
  for (const a of fromAttempts) {
    const key = `${a.caseId}::${a.repeat}`;
    if (!expectedSlots.has(key) || seenSlots.has(key)) {
      throw new Error(`Cannot reuse FROM baseline: missing or duplicate (caseId, repeat) slot "${key}".`);
    }
    seenSlots.add(key);
  }
  return fromAttempts.map(a => ({ ...a }));
}

function estimateCost(arm: ArmConfig, promptTokens: number, completionTokens: number): number {
  const inRate = arm.costPer1kInputTokensUsd ?? 0;
  const outRate = arm.costPer1kOutputTokensUsd ?? 0;
  return (promptTokens / 1000) * inRate + (completionTokens / 1000) * outRate;
}

export async function runEvaluationPlan(plan: RunPlan, options: RunOptions = {}): Promise<SealedRunReport> {
  const transport = options.transport ?? invokeModel;
  const mode = options.mode ?? (plan.from.provider === 'mock' || plan.to.provider === 'mock' ? 'MOCK' : 'LIVE');
  const planDigest = digestObject(plan);
  const runId = options.runId ?? randomUUID();
  const startedAt = new Date().toISOString();

  const attempts: AttemptEvidence[] = [];
  const totalSlots = plan.cases.length * plan.execution.repetitions * 2;
  let completedIndex = 0;

  const arms: Array<{ role: 'from' | 'to'; arm: ArmConfig }> = [
    { role: 'from', arm: plan.from },
    { role: 'to', arm: plan.to }
  ];

  const host = captureHostEnvironment();
  const armProvenance: Partial<Record<'from' | 'to', ArmRuntimeProvenance>> = {};
  let reusedFrom: ReusedBaselineMeta | undefined;

  if (options.reuseFromReport) {
    const prior = options.reuseFromReport;
    const cachedAttempts = validateReusableBaseline(plan, mode, prior);
    reusedFrom = {
      sourceRunId: prior.runId,
      sourceCompletedAt: prior.completedAt,
      sourceEvidenceDigest: prior.evidenceDigest,
      sourceModel: prior.from.model
    };
    armProvenance.from = prior.provenance?.from ?? {
      capturedAt: prior.completedAt,
      provider: prior.from.provider,
      baseUrl: prior.from.baseUrl,
      modelRequested: prior.from.model,
      runtimeName: prior.from.hardware?.runtime ?? prior.from.provider
    };
    for (const attempt of cachedAttempts) {
      attempts.push(attempt);
      completedIndex++;
      if (options.onAttemptComplete) {
        options.onAttemptComplete(attempt, completedIndex, totalSlots);
      }
    }
  }

  // Strictly serial across arms so memory-constrained hardware (e.g. 8 GB M2 Air)
  // never holds FROM and TO weights in RAM simultaneously.
  for (const { role, arm } of arms) {
    if (role === 'from' && reusedFrom) continue;
    if (options.onArmStart) {
      await options.onArmStart(role, arm);
    }

    const prov = await probeArmRuntime(arm, mode);
    armProvenance[role] = prov;

    if (mode === 'LIVE') {
      const sc = checkModelSupplyChain(arm, prov, {
        requireSafeFormat: options.requireSafeFormat,
        requirePinnedModel: options.requirePinnedModel,
        expectedModelDigest: arm.expectedModelDigest,
        pinnedModelDigests: options.remotePolicy?.pinnedModelDigests
      });
      if (!sc.ok) {
        throw new Error(`Supply-chain security block (${sc.code}): ${sc.reason}`);
      }
    }

    for (let repeat = 1; repeat <= plan.execution.repetitions; repeat++) {
      for (const evalCase of plan.cases) {
        const response = await transport({
          arm,
          caseId: evalCase.id,
          repeat,
          prompt: evalCase.prompt,
          systemPrompt: evalCase.systemPrompt,
          remotePolicy: options.remotePolicy,
          requireRemotePolicy: options.requireRemotePolicy
        });

        if (response.ok) {
          if (!prov.modelReturned && response.modelReturned) {
            prov.modelReturned = response.modelReturned;
          }
          if (!prov.systemFingerprint && response.systemFingerprint) {
            prov.systemFingerprint = response.systemFingerprint;
          }
        }

        const oracleResult = await evaluateOracle(evalCase.oracle, response);
        const promptTokens = response.ok ? (response.usage.promptTokens ?? 0) : 0;
        const completionTokens = response.ok ? (response.usage.completionTokens ?? 0) : 0;

        const attempt: AttemptEvidence = {
          armRole: role,
          armId: arm.id,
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
          estimatedCostUsd: estimateCost(arm, promptTokens, completionTokens)
        };

        attempts.push(attempt);
        completedIndex++;
        if (options.onAttemptComplete) {
          options.onAttemptComplete(attempt, completedIndex, totalSlots);
        }
      }
    }

    if (options.onArmEnd) {
      await options.onArmEnd(role, arm);
    }
  }

  const completedAt = new Date().toISOString();
  const summary = computeEvaluationSummary(plan.from, plan.to, attempts, plan.gates, {
    cases: plan.cases,
    repetitions: plan.execution.repetitions
  });

  const provenance: RunProvenance = {
    host,
    from: armProvenance.from!,
    to: armProvenance.to!
  };

  const body: RunReportBody = {
    schemaVersion: '2.0',
    runId,
    planId: plan.planId,
    title: plan.title,
    planDigest,
    fromBaselineDigest: computeFromBaselineDigest(plan, mode),
    startedAt,
    completedAt,
    mode,
    from: plan.from,
    to: plan.to,
    provenance,
    ...(reusedFrom ? { reusedFrom } : {}),
    attempts,
    summary
  };

  return {
    ...body,
    evidenceDigest: digestObject(body)
  };
}

export function verifyRunReportIntegrity(report: SealedRunReport): boolean {
  const { evidenceDigest, ...body } = report;
  return digestObject(body) === evidenceDigest;
}
