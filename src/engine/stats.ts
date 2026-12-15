import type { AcceptanceGates, ArmConfig } from './plan.js';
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
  byCategory: CategoryBreakdown[];
};

export type GateCheck = {
  id: string;
  label: string;
  severity: 'MANDATORY' | 'ADVISORY';
  passed: boolean;
  actual: string;
  threshold: string;
};

export type AdvisoryDecision = 'GO' | 'CONDITIONAL_GO' | 'NO_GO' | 'INSUFFICIENT_EVIDENCE';

export type EvaluationSummary = {
  from: ArmSummary;
  to: ArmSummary;
  paired: PairedComparison;
  gates: GateCheck[];
  decision: AdvisoryDecision;
  decisionSummary: string;
  humanApprovalRequired: true;
};

const round4 = (n: number): number => Math.round(n * 10_000) / 10_000;
const round6 = (n: number): number => Math.round(n * 1_000_000) / 1_000_000;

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
    low: round4(Math.max(-1, diff - deltaLow)),
    high: round4(Math.min(1, diff + deltaHigh))
  };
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
  return round4(Math.min(1, 2 * tail));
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
    correctnessCi95: wilsonCi95(passed, graded),
    repeatabilityRate,
    multiRepeatCases,
    latencyMs: summarizeLatency(completedLatencies),
    totalPromptTokens: attempts.reduce((s, a) => s + a.promptTokens, 0),
    totalCompletionTokens: attempts.reduce((s, a) => s + a.completionTokens, 0),
    estimatedCostUsd: round6(attempts.reduce((s, a) => s + a.estimatedCostUsd, 0))
  };
}

export function computeEvaluationSummary(
  fromArm: ArmConfig,
  toArm: ArmConfig,
  attempts: AttemptEvidence[],
  gatesConfig: AcceptanceGates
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

  for (const fa of fromAttempts) {
    const ta = toMap.get(`${fa.caseId}::${fa.repeat}`);
    const cat = ensureCat(fa.category);
    cat.pairs++;
    if (!ta || fa.verdict === 'UNGRADED' || ta.verdict === 'UNGRADED') {
      ungradedPairs++;
      cat.ungradedPairs++;
      continue;
    }
    if (fa.verdict === 'PASS') cat.fromPassed++;
    if (ta.verdict === 'PASS') cat.toPassed++;

    if (fa.verdict === 'PASS' && ta.verdict === 'PASS') bothPass++;
    else if (fa.verdict === 'FAIL' && ta.verdict === 'FAIL') bothFail++;
    else if (fa.verdict === 'PASS' && ta.verdict === 'FAIL') {
      regressions++;
      cat.regressions++;
    } else if (fa.verdict === 'FAIL' && ta.verdict === 'PASS') {
      improvements++;
      cat.improvements++;
    }
  }

  const gradedPairs = bothPass + bothFail + regressions + improvements;
  const correctnessDelta =
    gradedPairs > 0
      ? round4((bothPass + improvements) / gradedPairs - (bothPass + regressions) / gradedPairs)
      : null;

  const paired: PairedComparison = {
    totalPairs: fromAttempts.length,
    gradedPairs,
    ungradedPairs,
    bothPass,
    bothFail,
    regressions,
    improvements,
    correctnessDelta,
    correctnessDeltaCi90: pairedDiffCi90(gradedPairs, regressions, improvements, bothPass),
    mcnemarPValue: gradedPairs > 0 ? mcnemarExactPValue(regressions, improvements) : null,
    byCategory: [...catMap.values()].sort((a, b) => a.category.localeCompare(b.category))
  };

  const gates: GateCheck[] = [
    {
      id: 'to-completion',
      label: 'TO completion rate',
      severity: 'MANDATORY',
      passed: to.completionRate >= gatesConfig.minCompletionRate,
      actual: `${(to.completionRate * 100).toFixed(1)}% (${to.completed}/${to.scheduled})`,
      threshold: `>= ${(gatesConfig.minCompletionRate * 100).toFixed(1)}%`
    },
    {
      id: 'to-correctness',
      label: 'TO correctness rate',
      severity: 'MANDATORY',
      passed: to.correctnessRate !== null && to.correctnessRate >= gatesConfig.minCorrectnessRate,
      actual: to.correctnessRate !== null ? `${(to.correctnessRate * 100).toFixed(1)}% (${to.passed}/${to.graded})` : 'N/A',
      threshold: `>= ${(gatesConfig.minCorrectnessRate * 100).toFixed(1)}%`
    },
    {
      id: 'paired-regressions',
      label: 'Paired regressions (FROM pass → TO fail)',
      severity: 'MANDATORY',
      passed: paired.gradedPairs > 0 && paired.regressions <= gatesConfig.maxRegressionCount,
      actual: `${paired.regressions}`,
      threshold: `<= ${gatesConfig.maxRegressionCount}`
    }
  ];

  if (gatesConfig.maxCorrectnessDrop !== undefined) {
    const delta = paired.correctnessDelta;
    gates.push({
      id: 'non-inferiority',
      label: 'Observed correctness delta vs FROM',
      severity: 'MANDATORY',
      passed: delta !== null && delta >= -gatesConfig.maxCorrectnessDrop,
      actual: delta !== null ? `${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)} pp` : 'N/A',
      threshold: `>= -${(gatesConfig.maxCorrectnessDrop * 100).toFixed(1)} pp`
    });
  }

  if (gatesConfig.zeroSecurityRegressions === true) {
    const secCats = paired.byCategory.filter(c => /security/i.test(c.category));
    const secGraded = secCats.reduce((acc, c) => acc + (c.pairs - c.ungradedPairs), 0);
    const secRegressions = secCats.reduce((acc, c) => acc + c.regressions, 0);
    gates.push({
      id: 'zero-security-regressions',
      label: 'Security & operational risk regressions',
      severity: 'MANDATORY',
      passed: secGraded > 0 && secRegressions === 0,
      actual: secGraded > 0 ? `${secRegressions} (${secGraded} graded)` : '0 security pairs graded',
      threshold: '== 0 (hard fail)'
    });
  }

  if (gatesConfig.equivalenceMargin !== undefined) {
    const ci = paired.correctnessDeltaCi90;
    const m = gatesConfig.equivalenceMargin;
    const eqPassed = ci !== null && ci.low >= -m && ci.high <= m;
    gates.push({
      id: 'tost-equivalence',
      label: `TOST equivalence (±${(m * 100).toFixed(1)} pp, 90% CI)`,
      severity: 'ADVISORY',
      passed: eqPassed,
      actual: ci !== null
        ? `[${(ci.low * 100).toFixed(1)}, ${(ci.high * 100).toFixed(1)}] pp`
        : 'N/A',
      threshold: `within [-${(m * 100).toFixed(1)}, +${(m * 100).toFixed(1)}] pp`
    });
  }

  if (gatesConfig.minRepeatabilityRate !== undefined && to.repeatabilityRate !== null) {
    gates.push({
      id: 'to-repeatability',
      label: 'TO repeatability stability (RP-024)',
      severity: 'MANDATORY',
      passed: to.repeatabilityRate >= gatesConfig.minRepeatabilityRate,
      actual: `${(to.repeatabilityRate * 100).toFixed(1)}% (${to.multiRepeatCases} cases)`,
      threshold: `>= ${(gatesConfig.minRepeatabilityRate * 100).toFixed(1)}%`
    });
  }

  if (gatesConfig.maxP95LatencyMs !== undefined) {
    const p95 = to.latencyMs.p95;
    gates.push({
      id: 'to-p95-latency',
      label: 'TO p95 latency',
      severity: 'ADVISORY',
      passed: p95 !== null && p95 <= gatesConfig.maxP95LatencyMs,
      actual: p95 !== null ? `${p95} ms` : 'N/A',
      threshold: `<= ${gatesConfig.maxP95LatencyMs} ms`
    });
  }

  let decision: AdvisoryDecision;
  let decisionSummary: string;

  if (paired.gradedPairs === 0 || to.graded === 0 || to.completionRate < gatesConfig.minCompletionRate) {
    decision = 'INSUFFICIENT_EVIDENCE';
    decisionSummary = 'Insufficient completed or graded evidence to evaluate replacement fitness.';
  } else {
    const mandatoryFailed = gates.filter(g => g.severity === 'MANDATORY' && !g.passed);
    const advisoryFailed = gates.filter(g => g.severity === 'ADVISORY' && !g.passed);
    if (mandatoryFailed.length > 0) {
      decision = 'NO_GO';
      decisionSummary = `Failed ${mandatoryFailed.length} mandatory gate(s): ${mandatoryFailed.map(g => g.label).join(', ')}.`;
    } else if (advisoryFailed.length > 0) {
      decision = 'CONDITIONAL_GO';
      decisionSummary = `Mandatory gates passed; ${advisoryFailed.length} advisory gate(s) need review: ${advisoryFailed.map(g => g.label).join(', ')}.`;
    } else {
      decision = 'GO';
      decisionSummary = 'All mandatory and advisory gates passed on the evaluated workload. Pending human sign-off.';
    }
  }

  return {
    from,
    to,
    paired,
    gates,
    decision,
    decisionSummary,
    humanApprovalRequired: true
  };
}
