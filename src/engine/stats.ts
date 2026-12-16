import type { AcceptanceGates, ArmConfig, EvalCase } from './plan.js';
import type { Verdict } from './oracles.js';

export type AttemptEvidence = {
  armRole: 'from' | 'to';
  armId: string;
  caseId: string;
  category: string;
  repeat: number;
  completed: boolean;
  verdict: Verdict;
  reason: string;
  details?: string;
  rawText: string | null;
  elapsedMs: number;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
};

export type ConfidenceInterval = {
  low: number;
  high: number;
};

export type InferenceMode = 'unclustered' | 'clustered';

export type LatencySummary = {
  count: number;
  min: number | null;
  p50: number | null;
  p95: number | null;
  max: number | null;
  mean: number | null;
};

export type ArmSummary = {
  armId: string;
  label: string;
  model: string;
  scheduled: number;
  completed: number;
  graded: number;
  ungraded: number;
  passed: number;
  failed: number;
  completionRate: number;
  correctnessRate: number | null;
  correctnessCi95: ConfidenceInterval | null;
  inferenceMode: InferenceMode;
  gradedCases: number;
  effectiveSampleSize: number;
  designEffect: number | null;
  repeatabilityRate: number | null; // RP-024: fraction of multi-repeat cases with identical verdicts
  multiRepeatCases: number;
  latencyMs: LatencySummary;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  estimatedCostUsd: number;
};

export type CategoryBreakdown = {
  category: string;
  pairs: number;
  fromPassed: number;
  toPassed: number;
  regressions: number;
  improvements: number;
  ungradedPairs: number;
};

export type PairedComparison = {
  totalPairs: number;
  gradedPairs: number;
  ungradedPairs: number;
  bothPass: number;
  bothFail: number;
  regressions: number; // FROM=PASS, TO=FAIL
  improvements: number; // FROM=FAIL, TO=PASS
  correctnessDelta: number | null; // TO - FROM on graded pairs
  correctnessDeltaCi90: ConfidenceInterval | null; // RP-018: paired 90% CI for TOST equivalence
  mcnemarPValue: number | null;
  inferenceMode: InferenceMode;
  gradedCases: number;
  effectiveGradedPairs: number;
  designEffect: number | null;
  byCategory: CategoryBreakdown[];
};

export type CategoryCoverage = {
  category: string;
  required: boolean;
  plannedCases: number;
  gradedCases: number;
  plannedPairs: number;
  gradedPairs: number;
  ungradedPairs: number;
  caseCoverageRate: number;
  gradedCoverageRate: number;
  meetsThreshold: boolean;
};

export type CoverageSummary = {
  repetitions: number;
  plannedCases: number;
  gradedCases: number;
  plannedPairs: number;
  gradedPairs: number;
  ungradedPairs: number;
  caseCoverageRate: number;
  gradedCoverageRate: number;
  minCategoryGradedRate: number;
  byCategory: CategoryCoverage[];
};

export type GateStatus = 'PASS' | 'FAIL' | 'INCONCLUSIVE';

export type GateCheck = {
  id: string;
  label: string;
  severity: 'MANDATORY' | 'ADVISORY';
  status: GateStatus;
  passed: boolean;
  actual: string;
  threshold: string;
};

export type AdvisoryDecision = 'GO' | 'CONDITIONAL_GO' | 'NO_GO' | 'INSUFFICIENT_EVIDENCE';

export type EvaluationSummary = {
  from: ArmSummary;
  to: ArmSummary;
  paired: PairedComparison;
  coverage: CoverageSummary;
  gates: GateCheck[];
  decision: AdvisoryDecision;
  decisionSummary: string;
  humanApprovalRequired: true;
};

export type PlanCoverageContext = {
  cases: ReadonlyArray<Pick<EvalCase, 'id' | 'category'>>;
  repetitions: number;
};

const round4 = (n: number): number => Math.round(n * 10_000) / 10_000;
const round6 = (n: number): number => Math.round(n * 1_000_000) / 1_000_000;

/**
 * Complementary error function erfc(x) via Chebyshev approximation (Press et al., Numerical Recipes),
 * max fractional error < 1.2e-7 across all real x.
 */
export function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const tau =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 +
                                    t * (-0.82215223 + t * 0.17087277))))))))
    );
  const val = x >= 0 ? tau : 2 - tau;
  return Math.min(2, Math.max(0, val));
}

export function wilsonCi95(passed: number, total: number): ConfidenceInterval | null {
  if (total <= 0) return null;
  const z = 1.959963984540054;
  const p = passed / total;
  const denom = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) / denom;
  return {
    low: round4(Math.max(0, center - margin)),
    high: round4(Math.min(1, center + margin))
  };
}

function wilsonBounds(passed: number, total: number, z: number): { low: number; high: number } {
  const p = passed / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  return {
    low: Math.max(0, center - margin),
    high: Math.min(1, center + margin)
  };
}

export type ArmCluster = {
  passed: number;
  graded: number;
};

export type ClusteredCiResult = {
  ci: ConfidenceInterval | null;
  inferenceMode: InferenceMode;
  gradedCases: number;
  effectiveSampleSize: number;
  designEffect: number | null;
};

/**
 * Rao-Scott (1992) design-effect adjusted Wilson 95% CI for clustered binary proportions (r > 1).
 * Reduces identically to wilsonCi95 when max cluster size <= 1.
 * Under zero variance (p = 0 or p = 1) or K < 2, falls back conservatively to N_eff = K clusters.
 */
export function clusteredWilsonCi95(clusters: ReadonlyArray<ArmCluster>): ClusteredCiResult {
  const active = clusters.filter(c => c.graded > 0);
  const K = active.length;
  if (K === 0) {
    return { ci: null, inferenceMode: 'unclustered', gradedCases: 0, effectiveSampleSize: 0, designEffect: null };
  }
  const N = active.reduce((s, c) => s + c.graded, 0);
  const X = active.reduce((s, c) => s + c.passed, 0);
  const maxM = active.reduce((m, c) => Math.max(m, c.graded), 0);

  if (maxM <= 1) {
    return {
      ci: wilsonCi95(X, N),
      inferenceMode: 'unclustered',
      gradedCases: K,
      effectiveSampleSize: N,
      designEffect: 1
    };
  }

  const p = X / N;
  let deff: number;
  let nEff: number;

  if (K < 2 || p <= 0 || p >= 1) {
    nEff = K;
    deff = N / K;
  } else {
    let sumSq = 0;
    for (const c of active) {
      const resid = c.passed - c.graded * p;
      sumSq += resid * resid;
    }
    const varCluster = (K / ((K - 1) * N * N)) * sumSq;
    const varSrs = (p * (1 - p)) / N;
    deff = Math.max(1, varCluster / varSrs);
    nEff = N / deff;
  }

  return {
    ci: wilsonCi95(nEff * p, nEff),
    inferenceMode: 'clustered',
    gradedCases: K,
    effectiveSampleSize: round4(nEff),
    designEffect: round4(deff)
  };
}

/**
 * RP-018: Newcombe (1998) hybrid Wilson score two-sided 90% confidence interval
 * for paired binary proportion difference (TO - FROM), equivalent to TOST at alpha = 0.05.
 * Properly wide on small n (never falsely passes TOST when b = c = 0 on n = 10).
 */
export function pairedDiffCi90(
  gradedPairs: number,
  regressions: number,
  improvements: number,
  bothPass?: number
): ConfidenceInterval | null {
  if (gradedPairs <= 0) return null;
  const z90 = 1.6448536269514722;
  const n = gradedPairs;
  const b = regressions; // FROM=PASS, TO=FAIL
  const c = improvements; // FROM=FAIL, TO=PASS
  const a = bothPass !== undefined ? bothPass : Math.max(0, n - b - c);
  const d = Math.max(0, n - a - b - c);

  const pFrom = (a + b) / n;
  const pTo = (a + c) / n;
  const diff = pTo - pFrom;

  const wFrom = wilsonBounds(a + b, n, z90);
  const wTo = wilsonBounds(a + c, n, z90);

  // Paired correlation phi with Newcombe (1998) continuity adjustment when marginals are non-degenerate
  const denomPhi = Math.sqrt((a + b) * (c + d) * (a + c) * (b + d));
  let phi = 0;
  if (denomPhi > 0) {
    const rawNum = a * d - b * c;
    const adjNum = rawNum > 0 ? Math.max(0, rawNum - n / 2) : rawNum;
    phi = Math.max(-1, Math.min(1, adjNum / denomPhi));
  }

  const dLFrom = pFrom - wFrom.low;
  const dUFrom = wFrom.high - pFrom;
  const dLTo = pTo - wTo.low;
  const dUTo = wTo.high - pTo;

  const deltaLow = Math.sqrt(Math.max(0, dLTo * dLTo - 2 * phi * dLTo * dUFrom + dUFrom * dUFrom));
  const deltaHigh = Math.sqrt(Math.max(0, dUTo * dUTo - 2 * phi * dUTo * dLFrom + dLFrom * dLFrom));

  return {
    low: Math.max(-1, diff - deltaLow),
    high: Math.min(1, diff + deltaHigh)
  };
}

export type PairedCluster = {
  graded: number;
  bothPass: number;
  bothFail: number;
  regressions: number;
  improvements: number;
};

/**
 * Obuchowski (1998) cluster ratio-variance design effect fed into Newcombe (1998) hybrid Wilson 90% CI.
 * Reduces identically to pairedDiffCi90 when max cluster size <= 1.
 * Under zero discordance (b = c = 0) or |delta| = 1, falls back conservatively to N_eff = K clusters.
 */
export function clusteredPairedDiffCi90(clusters: ReadonlyArray<PairedCluster>): ClusteredCiResult {
  const active = clusters.filter(c => c.graded > 0);
  const K = active.length;
  if (K === 0) {
    return { ci: null, inferenceMode: 'unclustered', gradedCases: 0, effectiveSampleSize: 0, designEffect: null };
  }
  const N = active.reduce((s, c) => s + c.graded, 0);
  const a = active.reduce((s, c) => s + c.bothPass, 0);
  const b = active.reduce((s, c) => s + c.regressions, 0);
  const c = active.reduce((s, c) => s + c.improvements, 0);
  const maxM = active.reduce((m, cl) => Math.max(m, cl.graded), 0);

  if (maxM <= 1) {
    return {
      ci: pairedDiffCi90(N, b, c, a),
      inferenceMode: 'unclustered',
      gradedCases: K,
      effectiveSampleSize: N,
      designEffect: 1
    };
  }

  const delta = (c - b) / N;
  const varNaive = ((b + c) / N - delta * delta) / N;

  let deff: number;
  let nEff: number;

  if (K < 2 || varNaive <= 0) {
    nEff = K;
    deff = N / K;
  } else {
    let sumSq = 0;
    for (const cl of active) {
      const Dk = cl.improvements - cl.regressions;
      const resid = Dk - cl.graded * delta;
      sumSq += resid * resid;
    }
    const varCluster = (K / ((K - 1) * N * N)) * sumSq;
    deff = Math.max(1, varCluster / varNaive);
    nEff = N / deff;
  }

  const scale = nEff / N;
  return {
    ci: pairedDiffCi90(nEff, b * scale, c * scale, a * scale),
    inferenceMode: 'clustered',
    gradedCases: K,
    effectiveSampleSize: round4(nEff),
    designEffect: round4(deff)
  };
}

/**
 * Durkalski-Obuchowski (2003) null-centered clustered McNemar score test for r > 1.
 * Z = sum(D_k) / sqrt(sum(D_k^2)), where D_k = improvements_k - regressions_k.
 * Invariant to deterministic repeat inflation (r^2 cancels identically when rho = 1).
 */
export function clusteredMcNemarPValue(clusters: ReadonlyArray<Pick<PairedCluster, 'graded' | 'regressions' | 'improvements'>>): number | null {
  const active = clusters.filter(c => c.graded > 0);
  if (active.length === 0) return null;
  if (active.length < 2) return 1;
  let sumD = 0;
  let sumD2 = 0;
  for (const cl of active) {
    const Dk = cl.improvements - cl.regressions;
    sumD += Dk;
    sumD2 += Dk * Dk;
  }
  if (sumD2 <= 0) return 1;
  const z = Math.abs(sumD) / Math.sqrt(sumD2);
  return Math.min(1, Math.max(0, erfc(z / Math.SQRT2)));
}

/** RP-024: Fraction of multi-repeat cases where all repeats were graded and produced identical verdicts. */
export function computeRepeatability(attempts: AttemptEvidence[]): {
  repeatabilityRate: number | null;
  multiRepeatCases: number;
} {
  const byCase = new Map<string, Verdict[]>();
  for (const a of attempts) {
    const arr = byCase.get(a.caseId) ?? [];
    arr.push(a.verdict);
    byCase.set(a.caseId, arr);
  }
  let multiRepeatCases = 0;
  let stableCases = 0;
  for (const verdicts of byCase.values()) {
    if (verdicts.length < 2) continue;
    multiRepeatCases++;
    // Repeated UNGRADED timeouts/errors must never count as "stable"
    if (verdicts[0] !== 'UNGRADED' && verdicts.every(v => v === verdicts[0])) {
      stableCases++;
    }
  }
  return {
    repeatabilityRate: multiRepeatCases > 0 ? round4(stableCases / multiRepeatCases) : null,
    multiRepeatCases
  };
}

function lgamma(z: number): number {
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  }
  let x = 0.99999999999980993;
  const zm1 = z - 1;
  for (let i = 0; i < p.length; i++) {
    x += p[i] / (zm1 + i + 1);
  }
  const t = zm1 + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

/** Exact two-sided binomial McNemar p-value computed stably in log-space (no float64 underflow at large n). */
export function mcnemarExactPValue(regressions: number, improvements: number): number {
  const n = regressions + improvements;
  if (n === 0) return 1;
  const k = Math.min(regressions, improvements);
  const logFactN = lgamma(n + 1);
  const logHalfN = n * Math.LN2;
  let tail = 0;
  for (let i = 0; i <= k; i++) {
    const logProb = logFactN - lgamma(i + 1) - lgamma(n - i + 1) - logHalfN;
    tail += Math.exp(logProb);
  }
  return Math.min(1, 2 * tail);
}

export function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function summarizeLatency(values: number[]): LatencySummary {
  if (values.length === 0) {
    return { count: 0, min: null, p50: null, p95: null, max: null, mean: null };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: sorted[0],
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: sorted[sorted.length - 1],
    mean: Math.round(sum / sorted.length)
  };
}

export function summarizeArm(arm: ArmConfig, attempts: AttemptEvidence[]): ArmSummary {
  const scheduled = attempts.length;
  const completed = attempts.filter(a => a.completed).length;
  const passed = attempts.filter(a => a.verdict === 'PASS').length;
  const failed = attempts.filter(a => a.verdict === 'FAIL').length;
  const ungraded = attempts.filter(a => a.verdict === 'UNGRADED').length;
  const graded = passed + failed;
  const completionRate = scheduled > 0 ? round4(completed / scheduled) : 0;
  const correctnessRate = graded > 0 ? round4(passed / graded) : null;
  const completedLatencies = attempts.filter(a => a.completed).map(a => a.elapsedMs);
  const { repeatabilityRate, multiRepeatCases } = computeRepeatability(attempts);

  const clusterMap = new Map<string, ArmCluster>();
  for (const a of attempts) {
    if (a.verdict === 'UNGRADED') continue;
    let cl = clusterMap.get(a.caseId);
    if (!cl) {
      cl = { passed: 0, graded: 0 };
      clusterMap.set(a.caseId, cl);
    }
    cl.graded++;
    if (a.verdict === 'PASS') cl.passed++;
  }
  const ciRes = clusteredWilsonCi95([...clusterMap.values()]);

  return {
    armId: arm.id,
    label: arm.label,
    model: arm.model,
    scheduled,
    completed,
    graded,
    ungraded,
    passed,
    failed,
    completionRate,
    correctnessRate,
    correctnessCi95: ciRes.ci,
    inferenceMode: ciRes.inferenceMode,
    gradedCases: ciRes.gradedCases,
    effectiveSampleSize: ciRes.effectiveSampleSize,
    designEffect: ciRes.designEffect,
    repeatabilityRate,
    multiRepeatCases,
    latencyMs: summarizeLatency(completedLatencies),
    totalPromptTokens: attempts.reduce((s, a) => s + a.promptTokens, 0),
    totalCompletionTokens: attempts.reduce((s, a) => s + a.completionTokens, 0),
    estimatedCostUsd: round6(attempts.reduce((s, a) => s + a.estimatedCostUsd, 0))
  };
}

function makeGate(
  id: string,
  label: string,
  severity: 'MANDATORY' | 'ADVISORY',
  status: GateStatus,
  actual: string,
  threshold: string
): GateCheck {
  return { id, label, severity, status, passed: status === 'PASS', actual, threshold };
}

export function computeEvaluationSummary(
  fromArm: ArmConfig,
  toArm: ArmConfig,
  attempts: AttemptEvidence[],
  gatesConfig: AcceptanceGates,
  planContext?: PlanCoverageContext
): EvaluationSummary {
  const fromAttempts = attempts.filter(a => a.armRole === 'from');
  const toAttempts = attempts.filter(a => a.armRole === 'to');

  const from = summarizeArm(fromArm, fromAttempts);
  const to = summarizeArm(toArm, toAttempts);

  const toMap = new Map<string, AttemptEvidence>();
  for (const a of toAttempts) {
    toMap.set(`${a.caseId}::${a.repeat}`, a);
  }

  let bothPass = 0;
  let bothFail = 0;
  let regressions = 0;
  let improvements = 0;
  let ungradedPairs = 0;

  const catMap = new Map<string, CategoryBreakdown>();
  const ensureCat = (category: string): CategoryBreakdown => {
    let entry = catMap.get(category);
    if (!entry) {
      entry = { category, pairs: 0, fromPassed: 0, toPassed: 0, regressions: 0, improvements: 0, ungradedPairs: 0 };
      catMap.set(category, entry);
    }
    return entry;
  };

  const pairedClusterMap = new Map<string, PairedCluster>();
  const gradedCasesByCategory = new Map<string, Set<string>>();

  for (const fa of fromAttempts) {
    const ta = toMap.get(`${fa.caseId}::${fa.repeat}`);
    const cat = ensureCat(fa.category);
    cat.pairs++;
    if (!ta || fa.verdict === 'UNGRADED' || ta.verdict === 'UNGRADED') {
      ungradedPairs++;
      cat.ungradedPairs++;
      continue;
    }

    let cl = pairedClusterMap.get(fa.caseId);
    if (!cl) {
      cl = { graded: 0, bothPass: 0, bothFail: 0, regressions: 0, improvements: 0 };
      pairedClusterMap.set(fa.caseId, cl);
    }
    cl.graded++;

    let catGradedSet = gradedCasesByCategory.get(fa.category);
    if (!catGradedSet) {
      catGradedSet = new Set<string>();
      gradedCasesByCategory.set(fa.category, catGradedSet);
    }
    catGradedSet.add(fa.caseId);

    if (fa.verdict === 'PASS') cat.fromPassed++;
    if (ta.verdict === 'PASS') cat.toPassed++;

    if (fa.verdict === 'PASS' && ta.verdict === 'PASS') {
      bothPass++;
      cl.bothPass++;
    } else if (fa.verdict === 'FAIL' && ta.verdict === 'FAIL') {
      bothFail++;
      cl.bothFail++;
    } else if (fa.verdict === 'PASS' && ta.verdict === 'FAIL') {
      regressions++;
      cat.regressions++;
      cl.regressions++;
    } else if (fa.verdict === 'FAIL' && ta.verdict === 'PASS') {
      improvements++;
      cat.improvements++;
      cl.improvements++;
    }
  }

  const pairedClusters = [...pairedClusterMap.values()];
  const pairedCiRes = clusteredPairedDiffCi90(pairedClusters);
  const gradedPairs = bothPass + bothFail + regressions + improvements;
  const correctnessDelta =
    gradedPairs > 0
      ? (improvements - regressions) / gradedPairs
      : null;

  const mcnemarPValue =
    gradedPairs === 0
      ? null
      : pairedCiRes.inferenceMode === 'clustered'
        ? clusteredMcNemarPValue(pairedClusters)
        : mcnemarExactPValue(regressions, improvements);

  const paired: PairedComparison = {
    totalPairs: fromAttempts.length,
    gradedPairs,
    ungradedPairs,
    bothPass,
    bothFail,
    regressions,
    improvements,
    correctnessDelta,
    correctnessDeltaCi90: pairedCiRes.ci,
    mcnemarPValue,
    inferenceMode: pairedCiRes.inferenceMode,
    gradedCases: pairedCiRes.gradedCases,
    effectiveGradedPairs: pairedCiRes.effectiveSampleSize,
    designEffect: pairedCiRes.designEffect,
    byCategory: [...catMap.values()].sort((a, b) => a.category.localeCompare(b.category))
  };

  // Planned-vs-graded coverage ledger (overall + per category)
  const minCategoryGradedRate = gatesConfig.minCategoryGradedRate ?? gatesConfig.minCompletionRate;
  const explicitRequired = new Set(gatesConfig.requiredCategories ?? []);

  let repetitions: number;
  const plannedCasesByCategory = new Map<string, Set<string>>();

  if (planContext) {
    repetitions = Math.max(1, planContext.repetitions);
    for (const c of planContext.cases) {
      let s = plannedCasesByCategory.get(c.category);
      if (!s) {
        s = new Set<string>();
        plannedCasesByCategory.set(c.category, s);
      }
      s.add(c.id);
    }
  } else {
    const repeatsPerCase = new Map<string, number>();
    for (const fa of fromAttempts) {
      repeatsPerCase.set(fa.caseId, (repeatsPerCase.get(fa.caseId) ?? 0) + 1);
      let s = plannedCasesByCategory.get(fa.category);
      if (!s) {
        s = new Set<string>();
        plannedCasesByCategory.set(fa.category, s);
      }
      s.add(fa.caseId);
    }
    repetitions = repeatsPerCase.size > 0 ? Math.max(...repeatsPerCase.values()) : 1;
  }

  const allCategoryNames = new Set<string>([
    ...plannedCasesByCategory.keys(),
    ...catMap.keys(),
    ...explicitRequired
  ]);

  const coverageByCategory: CategoryCoverage[] = [...allCategoryNames]
    .sort((a, b) => a.localeCompare(b))
    .map(category => {
      const plannedCaseCount = plannedCasesByCategory.get(category)?.size ?? 0;
      const plannedPairCount = plannedCaseCount * repetitions;
      const catStats = catMap.get(category);
      const gradedPairCount = catStats ? catStats.pairs - catStats.ungradedPairs : 0;
      const ungradedPairCount = Math.max(0, plannedPairCount - gradedPairCount);
      const gradedCaseCount = gradedCasesByCategory.get(category)?.size ?? 0;
      const caseCoverageRate = plannedCaseCount > 0 ? round4(gradedCaseCount / plannedCaseCount) : 0;
      const gradedCoverageRate = plannedPairCount > 0 ? round4(gradedPairCount / plannedPairCount) : 0;
      const required =
        explicitRequired.has(category) ||
        (gatesConfig.zeroSecurityRegressions === true && /security/i.test(category));
      const meetsThreshold = plannedPairCount > 0 && gradedCoverageRate >= minCategoryGradedRate;
      return {
        category,
        required,
        plannedCases: plannedCaseCount,
        gradedCases: gradedCaseCount,
        plannedPairs: plannedPairCount,
        gradedPairs: gradedPairCount,
        ungradedPairs: ungradedPairCount,
        caseCoverageRate,
        gradedCoverageRate,
        meetsThreshold
      };
    });

  const totalPlannedCases = coverageByCategory.reduce((s, c) => s + c.plannedCases, 0);
  const totalPlannedPairs = coverageByCategory.reduce((s, c) => s + c.plannedPairs, 0);
  const totalGradedCases = paired.gradedCases;
  const totalUngradedPairs = Math.max(0, totalPlannedPairs - gradedPairs);

  const coverage: CoverageSummary = {
    repetitions,
    plannedCases: totalPlannedCases,
    gradedCases: totalGradedCases,
    plannedPairs: totalPlannedPairs,
    gradedPairs,
    ungradedPairs: totalUngradedPairs,
    caseCoverageRate: totalPlannedCases > 0 ? round4(totalGradedCases / totalPlannedCases) : 0,
    gradedCoverageRate: totalPlannedPairs > 0 ? round4(gradedPairs / totalPlannedPairs) : 0,
    minCategoryGradedRate,
    byCategory: coverageByCategory
  };

  // Evaluate gates with explicit 3-state status (PASS | FAIL | INCONCLUSIVE)
  const gates: GateCheck[] = [
    makeGate(
      'to-completion',
      'TO completion rate',
      'MANDATORY',
      to.scheduled === 0
        ? 'INCONCLUSIVE'
        : to.completionRate >= gatesConfig.minCompletionRate
          ? 'PASS'
          : 'FAIL',
      `${(to.completionRate * 100).toFixed(1)}% (${to.completed}/${to.scheduled})`,
      `>= ${(gatesConfig.minCompletionRate * 100).toFixed(1)}%`
    ),
    makeGate(
      'to-correctness',
      'TO correctness rate',
      'MANDATORY',
      to.correctnessRate === null
        ? 'INCONCLUSIVE'
        : to.correctnessRate >= gatesConfig.minCorrectnessRate
          ? 'PASS'
          : 'FAIL',
      to.correctnessRate !== null ? `${(to.correctnessRate * 100).toFixed(1)}% (${to.passed}/${to.graded})` : 'N/A',
      `>= ${(gatesConfig.minCorrectnessRate * 100).toFixed(1)}%`
    ),
    makeGate(
      'paired-regressions',
      'Paired regressions (FROM pass → TO fail)',
      'MANDATORY',
      paired.gradedPairs === 0
        ? 'INCONCLUSIVE'
        : paired.regressions <= gatesConfig.maxRegressionCount
          ? 'PASS'
          : 'FAIL',
      `${paired.regressions}`,
      `<= ${gatesConfig.maxRegressionCount}`
    )
  ];

  if (gatesConfig.maxCorrectnessDrop !== undefined) {
    const delta = paired.correctnessDelta;
    gates.push(
      makeGate(
        'non-inferiority',
        'Observed correctness delta vs FROM',
        'MANDATORY',
        delta === null ? 'INCONCLUSIVE' : delta >= -gatesConfig.maxCorrectnessDrop ? 'PASS' : 'FAIL',
        delta !== null ? `${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)} pp` : 'N/A',
        `>= -${(gatesConfig.maxCorrectnessDrop * 100).toFixed(1)} pp`
      )
    );
  }

  if (gatesConfig.zeroSecurityRegressions === true) {
    const secCats = paired.byCategory.filter(c => /security/i.test(c.category));
    const secCovCats = coverage.byCategory.filter(c => /security/i.test(c.category));
    const secPlanned = secCovCats.reduce((acc, c) => acc + c.plannedPairs, 0);
    const secGraded = secCats.reduce((acc, c) => acc + (c.pairs - c.ungradedPairs), 0);
    const secRegressions = secCats.reduce((acc, c) => acc + c.regressions, 0);
    const secCovRate = secPlanned > 0 ? secGraded / secPlanned : 0;

    let secStatus: GateStatus;
    let secActual: string;
    if (secRegressions > 0) {
      secStatus = 'FAIL';
      secActual = `${secRegressions} (${secGraded}/${secPlanned} graded)`;
    } else if (secPlanned === 0 || secGraded === 0) {
      secStatus = 'INCONCLUSIVE';
      secActual = `0/${secPlanned} security pairs graded`;
    } else if (secCovRate < minCategoryGradedRate) {
      secStatus = 'INCONCLUSIVE';
      secActual = `0 regressions, but only ${secGraded}/${secPlanned} (${(secCovRate * 100).toFixed(1)}%) graded`;
    } else {
      secStatus = 'PASS';
      secActual = `0 (${secGraded}/${secPlanned} graded)`;
    }

    gates.push(
      makeGate(
        'zero-security-regressions',
        'Security & operational risk regressions',
        'MANDATORY',
        secStatus,
        secActual,
        `== 0 & >= ${(minCategoryGradedRate * 100).toFixed(1)}% graded`
      )
    );
  }

  if (gatesConfig.requiredCategories && gatesConfig.requiredCategories.length > 0) {
    const reqList = gatesConfig.requiredCategories;
    const covByName = new Map(coverage.byCategory.map(c => [c.category, c]));
    const shortCats: string[] = [];
    let metCount = 0;

    for (const reqName of reqList) {
      const c = covByName.get(reqName);
      if (c && c.meetsThreshold) {
        metCount++;
      } else if (!c || c.plannedPairs === 0) {
        shortCats.push(`${reqName} (0 planned)`);
      } else {
        shortCats.push(`${reqName} (${c.gradedPairs}/${c.plannedPairs} = ${(c.gradedCoverageRate * 100).toFixed(1)}%)`);
      }
    }

    const reqStatus: GateStatus = shortCats.length === 0 ? 'PASS' : 'INCONCLUSIVE';
    const reqActual =
      shortCats.length === 0
        ? `${metCount}/${reqList.length} required categories met`
        : `${metCount}/${reqList.length} met (short: ${shortCats.join(', ')})`;

    gates.push(
      makeGate(
        'required-category-coverage',
        'Required category graded coverage',
        'MANDATORY',
        reqStatus,
        reqActual,
        `>= ${(minCategoryGradedRate * 100).toFixed(1)}% per required category`
      )
    );
  }

  if (gatesConfig.equivalenceMargin !== undefined) {
    const ci = paired.correctnessDeltaCi90;
    const m = gatesConfig.equivalenceMargin;
    const eqStatus: GateStatus = ci === null ? 'INCONCLUSIVE' : ci.low >= -m && ci.high <= m ? 'PASS' : 'FAIL';
    gates.push(
      makeGate(
        'tost-equivalence',
        `TOST equivalence (±${(m * 100).toFixed(1)} pp, 90% CI)`,
        'ADVISORY',
        eqStatus,
        ci !== null ? `[${(ci.low * 100).toFixed(1)}, ${(ci.high * 100).toFixed(1)}] pp` : 'N/A',
        `within [-${(m * 100).toFixed(1)}, +${(m * 100).toFixed(1)}] pp`
      )
    );
  }

  if (gatesConfig.minRepeatabilityRate !== undefined) {
    const repStatus: GateStatus =
      to.repeatabilityRate === null
        ? 'INCONCLUSIVE'
        : to.repeatabilityRate >= gatesConfig.minRepeatabilityRate
          ? 'PASS'
          : 'FAIL';
    const repActual =
      to.repeatabilityRate !== null
        ? `${(to.repeatabilityRate * 100).toFixed(1)}% (${to.multiRepeatCases} cases)`
        : `N/A (repetitions = ${coverage.repetitions}; requires >= 2)`;
    gates.push(
      makeGate(
        'to-repeatability',
        'TO repeatability stability (RP-024)',
        'MANDATORY',
        repStatus,
        repActual,
        `>= ${(gatesConfig.minRepeatabilityRate * 100).toFixed(1)}%`
      )
    );
  }

  if (gatesConfig.maxP95LatencyMs !== undefined) {
    const p95 = to.latencyMs.p95;
    gates.push(
      makeGate(
        'to-p95-latency',
        'TO p95 latency',
        'ADVISORY',
        p95 === null ? 'INCONCLUSIVE' : p95 <= gatesConfig.maxP95LatencyMs ? 'PASS' : 'FAIL',
        p95 !== null ? `${p95} ms` : 'N/A',
        `<= ${gatesConfig.maxP95LatencyMs} ms`
      )
    );
  }

  let decision: AdvisoryDecision;
  let decisionSummary: string;

  if (paired.gradedPairs === 0 || to.graded === 0 || to.completionRate < gatesConfig.minCompletionRate) {
    decision = 'INSUFFICIENT_EVIDENCE';
    decisionSummary = 'Insufficient completed or graded evidence to evaluate replacement fitness.';
  } else {
    const mandatoryFailed = gates.filter(g => g.severity === 'MANDATORY' && g.status === 'FAIL');
    const mandatoryInconclusive = gates.filter(g => g.severity === 'MANDATORY' && g.status === 'INCONCLUSIVE');
    const advisoryNotPassed = gates.filter(g => g.severity === 'ADVISORY' && g.status !== 'PASS');
    if (mandatoryFailed.length > 0) {
      decision = 'NO_GO';
      decisionSummary = `Failed ${mandatoryFailed.length} mandatory gate(s): ${mandatoryFailed.map(g => g.label).join(', ')}.`;
    } else if (mandatoryInconclusive.length > 0) {
      decision = 'INSUFFICIENT_EVIDENCE';
      decisionSummary = `Inconclusive mandatory gate(s): ${mandatoryInconclusive.map(g => g.label).join(', ')}.`;
    } else if (advisoryNotPassed.length > 0) {
      decision = 'CONDITIONAL_GO';
      decisionSummary = `Mandatory gates passed; ${advisoryNotPassed.length} advisory gate(s) need review: ${advisoryNotPassed.map(g => g.label).join(', ')}.`;
    } else {
      decision = 'GO';
      decisionSummary = 'All mandatory and advisory gates passed on the evaluated workload. Pending human sign-off.';
    }
  }

  return {
    from,
    to,
    paired,
    coverage,
    gates,
    decision,
    decisionSummary,
    humanApprovalRequired: true
  };
}
