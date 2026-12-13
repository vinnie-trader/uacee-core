import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SealedRunReport } from './runner.js';

export type RunHistoryEntry = {
  recordedAt: string;
  runId: string;
  planId: string;
  title: string;
  mode: 'LIVE' | 'MOCK';
  fromModel: string;
  toModel: string;
  decision: string;
  fromCorrectness: number | null;
  toCorrectness: number | null;
  regressions: number;
  improvements: number;
  toP95LatencyMs: number | null;
  planDigest: string;
  evidenceDigest: string;
  reportDir: string;
  htmlReport: string;
};

/**
 * Returns `baseOutDir` if empty/unused, or a unique timestamped subfolder
 * if `run-report.json` already exists — preventing accidental overwrites.
 */
export function resolveSafeOutDir(baseOutDir: string, runId: string, completedAt: string): string {
  const existing = join(baseOutDir, 'run-report.json');
  if (!existsSync(existing)) {
    return baseOutDir;
  }
  const stamp = completedAt.replaceAll(':', '-').replace(/\.\d+Z$/, 'Z');
  return join(baseOutDir, `${stamp}-${runId.slice(0, 8)}`);
}

/** Appends a single immutable summary record to the JSONL run ledger. */
export function appendRunHistory(
  historyPath: string,
  report: SealedRunReport,
  reportDir: string
): RunHistoryEntry {
  const { summary } = report;
  const entry: RunHistoryEntry = {
    recordedAt: report.completedAt,
    runId: report.runId,
    planId: report.planId,
    title: report.title,
    mode: report.mode,
    fromModel: report.from.model,
    toModel: report.to.model,
    decision: summary.decision,
    fromCorrectness: summary.from.correctnessRate,
    toCorrectness: summary.to.correctnessRate,
    regressions: summary.paired.regressions,
    improvements: summary.paired.improvements,
    toP95LatencyMs: summary.to.latencyMs.p95,
    planDigest: report.planDigest,
    evidenceDigest: report.evidenceDigest,
    reportDir,
    htmlReport: join(reportDir, 'thanos-report.html')
  };

  mkdirSync(dirname(historyPath), { recursive: true });
  appendFileSync(historyPath, JSON.stringify(entry) + '\n', 'utf8');
  return entry;
}
