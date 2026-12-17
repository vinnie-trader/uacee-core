import type { SealedRunReport } from './runner.js';
import type { AdvisoryDecision } from './stats.js';

export type GateExitOptions = {
  failOnConditionalGo?: boolean;
  failOnInconclusive?: boolean;
};

/**
 * Deterministic CI exit code mapping for UACEE PR/Release Gates:
 *   0 = PASS (GO, or CONDITIONAL_GO when failOnConditionalGo is false)
 *   1 = BLOCKED (NO_GO, or CONDITIONAL_GO when failOnConditionalGo is true)
 *   2 = INCONCLUSIVE / INSUFFICIENT_EVIDENCE (blocks merge by default)
 */
export function evaluateGateExitCode(
  decision: AdvisoryDecision,
  options: GateExitOptions = {}
): number {
  switch (decision) {
    case 'GO':
      return 0;
    case 'CONDITIONAL_GO':
      return options.failOnConditionalGo ? 1 : 0;
    case 'NO_GO':
      return 1;
    case 'INSUFFICIENT_EVIDENCE':
      return options.failOnInconclusive === false ? 0 : 2;
  }
}

const pct = (v: number | null | undefined): string =>
  v === null || v === undefined ? 'N/A' : `${(v * 100).toFixed(1)}%`;

const badgeForDecision = (d: AdvisoryDecision): string => {
  switch (d) {
    case 'GO':
      return '🟢 **GO**';
    case 'CONDITIONAL_GO':
      return '🟡 **CONDITIONAL_GO**';
    case 'NO_GO':
      return '🔴 **NO_GO**';
    case 'INSUFFICIENT_EVIDENCE':
      return '🟠 **INSUFFICIENT_EVIDENCE**';
  }
};

/**
 * Renders a concise, audit-ready GitHub PR comment / Step Summary Markdown report.
 */
export function renderPrGateMarkdown(report: SealedRunReport): string {
  const { summary } = report;
  const delta = summary.paired.correctnessDelta;
  const deltaTxt = delta === null ? 'N/A' : `${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)} pp`;
  const ci90 = summary.paired.correctnessDeltaCi90;
  const ci90Txt = ci90 ? `[${(ci90.low * 100).toFixed(1)}, ${(ci90.high * 100).toFixed(1)}] pp` : 'N/A';
  const pVal = summary.paired.mcnemarPValue !== null ? summary.paired.mcnemarPValue.toFixed(4) : 'N/A';
  const pLabel = summary.paired.inferenceMode === 'clustered' ? 'Clustered p' : 'McNemar p';
  const cov = summary.coverage;

  const lines: string[] = [
    `## UACEE Model Change-Control Gate — ${badgeForDecision(summary.decision)}`,
    '',
    `> ${summary.decisionSummary}`,
    '',
    `**Transition:** \`${report.from.model}\` (FROM) → \`${report.to.model}\` (TO) · **Mode:** \`${report.mode}\` · **Run:** \`${report.runId.slice(0, 8)}\``,
    '',
    '| Metric | Value |',
    '| :--- | :--- |',
    `| FROM Correctness | ${pct(summary.from.correctnessRate)} (${summary.from.passed}/${summary.from.graded} graded) |`,
    `| TO Correctness | ${pct(summary.to.correctnessRate)} (${summary.to.passed}/${summary.to.graded} graded) |`,
    `| Paired Delta (TO − FROM) | **${deltaTxt}** (+${summary.paired.improvements} imp / -${summary.paired.regressions} reg) |`,
    `| ${pLabel} | \`${pVal}\` (${summary.paired.inferenceMode}${summary.paired.designEffect && summary.paired.designEffect > 1 ? `, DEFF=${summary.paired.designEffect}` : ''}) |`,
    `| TOST 90% CI | \`${ci90Txt}\` |`,
    `| Planned vs. Graded Coverage | ${cov.gradedPairs}/${cov.plannedPairs} pairs (${pct(cov.gradedCoverageRate)}) · ${cov.gradedCases}/${cov.plannedCases} cases (r=${cov.repetitions}) |`,
    '',
    '### Acceptance Gates',
    '',
    '| Gate | Severity | Status | Actual | Threshold |',
    '| :--- | :---: | :---: | :--- | :--- |'
  ];

  for (const g of summary.gates) {
    const stIcon = g.status === 'PASS' ? '✅ PASS' : g.status === 'INCONCLUSIVE' ? '⚠️ INCONCLUSIVE' : '❌ FAIL';
    lines.push(`| ${g.label} | ${g.severity} | ${stIcon} | ${g.actual} | ${g.threshold} |`);
  }

  lines.push(
    '',
    `<details><summary>Cryptographic Receipt &amp; Human Sign-Off</summary>`,
    '',
    `- **planDigest:** \`${report.planDigest}\``,
    `- **evidenceDigest:** \`${report.evidenceDigest}\``,
    `- **humanApprovalRequired:** \`${String(summary.humanApprovalRequired)}\``,
    '',
    '</details>',
    ''
  );

  return lines.join('\n');
}
