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

export type RunReportBody = {
  schemaVersion: '2.0';
  runId: string;
  planId: string;
  title: string;
  planDigest: string;
  startedAt: string;
  completedAt: string;
  mode: 'LIVE' | 'MOCK';
  from: ArmConfig;
  to: ArmConfig;
  provenance?: RunProvenance;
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
  onArmStart?: (role: 'from' | 'to', arm: ArmConfig) => void | Promise<void>;
  onArmEnd?: (role: 'from' | 'to', arm: ArmConfig) => void | Promise<void>;
  onAttemptComplete?: (attempt: AttemptEvidence, index: number, total: number) => void;
};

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

  // Strictly serial across arms so memory-constrained hardware (e.g. 8 GB M2 Air)
  // never holds FROM and TO weights in RAM simultaneously.
  for (const { role, arm } of arms) {
    if (options.onArmStart) {
      await options.onArmStart(role, arm);
    }

    const prov = await probeArmRuntime(arm, mode);
    armProvenance[role] = prov;

    for (let repeat = 1; repeat <= plan.execution.repetitions; repeat++) {
      for (const evalCase of plan.cases) {
        const response = await transport({
          arm,
          caseId: evalCase.id,
          repeat,
          prompt: evalCase.prompt,
          systemPrompt: evalCase.systemPrompt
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
  const summary = computeEvaluationSummary(plan.from, plan.to, attempts, plan.gates);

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
    startedAt,
    completedAt,
    mode,
    from: plan.from,
    to: plan.to,
    provenance,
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
