import { verifyRunReportIntegrity, type SealedRunReport } from './runner.js';

export type DriftSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export type DriftSignal = {
  kind:
    | 'FINGERPRINT_CHANGED'
    | 'MODEL_RETURNED_CHANGED'
    | 'SECURITY_REGRESSION'
    | 'ACCURACY_DROP'
    | 'CASE_REGRESSIONS'
    | 'COMPLETION_DROP'
    | 'LATENCY_SPIKE';
  severity: DriftSeverity;
  message: string;
};

export type DriftCheckOptions = {
  armRole?: 'from' | 'to';
  maxAccuracyDrop?: number; // default 0.03 (3 pp)
  maxCompletionDrop?: number; // default 0.05 (5 pp)
  maxRegressions?: number; // default 0
  maxLatencyIncreaseRatio?: number; // default 0.50 (+50% p95)
  failOnFingerprintChange?: boolean; // default false (WARNING unless true)
};

export type DriftReport = {
  status: 'STABLE' | 'WARNING' | 'DRIFT_DETECTED';
  armRole: 'from' | 'to';
  baselineRunId: string;
  currentRunId: string;
  baselineModel: string;
  currentModel: string;
  baselineCorrectness: number | null;
  currentCorrectness: number | null;
  correctnessDelta: number | null;
  baselineCompletion: number;
  currentCompletion: number;
  commonGradedCases: number;
  caseRegressions: string[];
  securityRegressions: string[];
  caseImprovements: string[];
  baselineFingerprint: string | null;
  currentFingerprint: string | null;
  baselineP95Ms: number | null;
  currentP95Ms: number | null;
  signals: DriftSignal[];
  exitCode: 0 | 1;
};

/**
 * Compares a current sealed run report against a verified golden baseline run report
 * to detect silent provider weight/fingerprint drift, accuracy drops, security regressions,
 * completion drops, and p95 latency spikes.
 */
export function evaluateModelDrift(
  baseline: SealedRunReport,
  current: SealedRunReport,
  options: DriftCheckOptions = {}
): DriftReport {
  if (!verifyRunReportIntegrity(baseline)) {
    throw new Error(`Baseline report ${baseline.runId} failed SHA-256 integrity verification`);
  }
  if (!verifyRunReportIntegrity(current)) {
    throw new Error(`Current report ${current.runId} failed SHA-256 integrity verification`);
  }

  const armRole = options.armRole ?? 'to';
  const maxAccuracyDrop = options.maxAccuracyDrop ?? 0.03;
  const maxCompletionDrop = options.maxCompletionDrop ?? 0.05;
  const maxRegressions = options.maxRegressions ?? 0;
  const maxLatencyIncreaseRatio = options.maxLatencyIncreaseRatio ?? 0.5;

  const baseArm = baseline.summary[armRole];
  const currArm = current.summary[armRole];
  const baseProv = baseline.provenance?.[armRole];
  const currProv = current.provenance?.[armRole];

  const signals: DriftSignal[] = [];

  // 1. Provider fingerprint & resolved model drift
  const baseFp = baseProv?.systemFingerprint ?? null;
  const currFp = currProv?.systemFingerprint ?? null;
  if (baseFp && currFp && baseFp !== currFp) {
    signals.push({
      kind: 'FINGERPRINT_CHANGED',
      severity: options.failOnFingerprintChange ? 'CRITICAL' : 'WARNING',
      message: `Provider system_fingerprint changed: "${baseFp}" → "${currFp}"`
    });
  }
  if (baseProv?.modelReturned && currProv?.modelReturned && baseProv.modelReturned !== currProv.modelReturned) {
    signals.push({
      kind: 'MODEL_RETURNED_CHANGED',
      severity: 'CRITICAL',
      message: `Resolved model ID changed behind alias: "${baseProv.modelReturned}" → "${currProv.modelReturned}"`
    });
  }

  // 2. Case-by-case regression analysis (matching caseId + repeat)
  const baseAttempts = baseline.attempts.filter(a => a.armRole === armRole);
  const currMap = new Map(
    current.attempts.filter(a => a.armRole === armRole).map(a => [`${a.caseId}::${a.repeat}`, a])
  );

  let commonGradedCases = 0;
  const caseRegressions: string[] = [];
  const securityRegressions: string[] = [];
  const caseImprovements: string[] = [];

  for (const ba of baseAttempts) {
    const ca = currMap.get(`${ba.caseId}::${ba.repeat}`);
    if (!ca || ba.verdict === 'UNGRADED' || ca.verdict === 'UNGRADED') continue;
    commonGradedCases++;
    if (ba.verdict === 'PASS' && ca.verdict === 'FAIL') {
      caseRegressions.push(ba.caseId);
      if (/security/i.test(ba.category)) {
        securityRegressions.push(ba.caseId);
      }
    } else if (ba.verdict === 'FAIL' && ca.verdict === 'PASS') {
      caseImprovements.push(ba.caseId);
    }
  }

  if (securityRegressions.length > 0) {
    signals.push({
      kind: 'SECURITY_REGRESSION',
      severity: 'CRITICAL',
      message: `${securityRegressions.length} Security regression(s) detected: ${securityRegressions.join(', ')}`
    });
  }

  if (caseRegressions.length > maxRegressions) {
    signals.push({
      kind: 'CASE_REGRESSIONS',
      severity: 'CRITICAL',
      message: `${caseRegressions.length} case regression(s) exceed threshold <= ${maxRegressions}: ${caseRegressions.slice(0, 8).join(', ')}`
    });
  }

  // 3. Correctness & completion drops
  const correctnessDelta =
    baseArm.correctnessRate !== null && currArm.correctnessRate !== null
      ? currArm.correctnessRate - baseArm.correctnessRate
      : null;

  if (correctnessDelta !== null && correctnessDelta < -maxAccuracyDrop) {
    signals.push({
      kind: 'ACCURACY_DROP',
      severity: 'CRITICAL',
      message: `Correctness dropped ${(correctnessDelta * 100).toFixed(1)} pp (threshold >= -${(maxAccuracyDrop * 100).toFixed(1)} pp)`
    });
  }

  const completionDelta = currArm.completionRate - baseArm.completionRate;
  if (completionDelta < -maxCompletionDrop) {
    signals.push({
      kind: 'COMPLETION_DROP',
      severity: 'CRITICAL',
      message: `Completion rate dropped ${(completionDelta * 100).toFixed(1)} pp (${(baseArm.completionRate * 100).toFixed(1)}% → ${(currArm.completionRate * 100).toFixed(1)}%)`
    });
  }

  // 4. Latency p95 spike
  const baseP95 = baseArm.latencyMs.p95;
  const currP95 = currArm.latencyMs.p95;
  if (baseP95 !== null && currP95 !== null && baseP95 > 0) {
    const ratio = (currP95 - baseP95) / baseP95;
    if (ratio > maxLatencyIncreaseRatio) {
      signals.push({
        kind: 'LATENCY_SPIKE',
        severity: 'WARNING',
        message: `p95 latency spiked +${(ratio * 100).toFixed(0)}% (${baseP95} ms → ${currP95} ms)`
      });
    }
  }

  const hasCritical = signals.some(s => s.severity === 'CRITICAL');
  const hasWarning = signals.some(s => s.severity === 'WARNING');
  const status: DriftReport['status'] = hasCritical ? 'DRIFT_DETECTED' : hasWarning ? 'WARNING' : 'STABLE';

  return {
    status,
    armRole,
    baselineRunId: baseline.runId,
    currentRunId: current.runId,
    baselineModel: baseArm.model,
    currentModel: currArm.model,
    baselineCorrectness: baseArm.correctnessRate,
    currentCorrectness: currArm.correctnessRate,
    correctnessDelta,
    baselineCompletion: baseArm.completionRate,
    currentCompletion: currArm.completionRate,
    commonGradedCases,
    caseRegressions,
    securityRegressions,
    caseImprovements,
    baselineFingerprint: baseFp,
    currentFingerprint: currFp,
    baselineP95Ms: baseP95,
    currentP95Ms: currP95,
    signals,
    exitCode: hasCritical ? 1 : 0
  };
}

export function renderDriftMarkdown(report: DriftReport): string {
  const icon = report.status === 'STABLE' ? '🟢' : report.status === 'WARNING' ? '🟡' : '🔴';
  const pct = (v: number | null) => (v === null ? 'N/A' : `${(v * 100).toFixed(1)}%`);
  const delta = report.correctnessDelta === null
    ? 'N/A'
    : `${report.correctnessDelta >= 0 ? '+' : ''}${(report.correctnessDelta * 100).toFixed(1)} pp`;

  const lines = [
    `## UACEE Model Drift Watchdog — ${icon} **${report.status}**`,
    '',
    `**Arm:** \`${report.armRole.toUpperCase()}\` · **Baseline:** \`${report.baselineModel}\` (\`${report.baselineRunId.slice(0, 8)}\`) → **Current:** \`${report.currentModel}\` (\`${report.currentRunId.slice(0, 8)}\`)`,
    '',
    '| Metric | Baseline | Current | Delta / Status |',
    '| :--- | :--- | :--- | :--- |',
    `| Correctness | ${pct(report.baselineCorrectness)} | ${pct(report.currentCorrectness)} | **${delta}** |`,
    `| Completion | ${pct(report.baselineCompletion)} | ${pct(report.currentCompletion)} | ${report.commonGradedCases} common graded |`,
    `| Case Regressions | 0 | ${report.caseRegressions.length} (${report.securityRegressions.length} Security) | +${report.caseImprovements.length} improvements |`,
    `| p95 Latency | ${report.baselineP95Ms ?? 'N/A'} ms | ${report.currentP95Ms ?? 'N/A'} ms | — |`,
    `| Fingerprint | \`${report.baselineFingerprint ?? 'N/A'}\` | \`${report.currentFingerprint ?? 'N/A'}\` | — |`,
    ''
  ];

  if (report.signals.length === 0) {
    lines.push('✅ No drift signals detected.');
  } else {
    lines.push('### Drift Signals', '');
    for (const s of report.signals) {
      lines.push(`- **[${s.severity}] \`${s.kind}\`:** ${s.message}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}
