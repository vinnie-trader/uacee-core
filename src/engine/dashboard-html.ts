import type { SealedRunReport } from './runner.js';

export type DashboardRunInput = {
  report: SealedRunReport;
  relativeHtmlPath: string;
  relativePdfPath?: string;
  absoluteHtmlPath?: string;
  absolutePdfPath?: string;
};

type ModelAggregate = {
  key: string;
  model: string;
  runtime: string;
  runs: number;
  scheduled: number;
  completed: number;
  graded: number;
  passed: number;
  ungraded: number;
  codingPassed: number;
  codingGraded: number;
  jsonPassed: number;
  jsonGraded: number;
  latencies: number[];
  totalCostUsd: number;
  caseVerdicts: Record<string, 'PASS' | 'FAIL' | 'UNGRADED'>;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function buildDashboardPayload(inputs: DashboardRunInput[]) {
  const sortedInputs = [...inputs].sort((a, b) =>
    a.report.completedAt.localeCompare(b.report.completedAt)
  );

  const modelMap = new Map<string, ModelAggregate>();
  const allCaseIds = new Set<string>();

  for (const { report } of sortedInputs) {
    for (const role of ['from', 'to'] as const) {
      const arm = report[role];
      const runtime = arm.hardware?.runtime ?? arm.provider;
      const key = `${arm.model} @ ${runtime}`;
      let agg = modelMap.get(key);
      if (!agg) {
        agg = {
          key,
          model: arm.model,
          runtime,
          runs: 0,
          scheduled: 0,
          completed: 0,
          graded: 0,
          passed: 0,
          ungraded: 0,
          codingPassed: 0,
          codingGraded: 0,
          jsonPassed: 0,
          jsonGraded: 0,
          latencies: [],
          totalCostUsd: 0,
          caseVerdicts: {}
        };
        modelMap.set(key, agg);
      }
      agg.runs += 1;
      const armAttempts = report.attempts.filter(a => a.armRole === role);
      for (const a of armAttempts) {
        allCaseIds.add(a.caseId);
        agg.scheduled += 1;
        if (a.completed) {
          agg.completed += 1;
          agg.latencies.push(a.elapsedMs);
        }
        if (a.verdict === 'UNGRADED') {
          agg.ungraded += 1;
        } else {
          agg.graded += 1;
          if (a.verdict === 'PASS') agg.passed += 1;
          if (
            a.category === 'coding' ||
            /^software testing\b/i.test(a.category) ||
            /code-synthesis|bug-repair|unit-test|git-patch|secure-code-audit/i.test(a.category)
          ) {
            agg.codingGraded += 1;
            if (a.verdict === 'PASS') agg.codingPassed += 1;
          }
          if (
            a.category === 'structured-json' ||
            /json|function-calling-schema|strict-format-compliance/i.test(a.category)
          ) {
            agg.jsonGraded += 1;
            if (a.verdict === 'PASS') agg.jsonPassed += 1;
          }
        }
        agg.totalCostUsd += a.estimatedCostUsd;
        agg.caseVerdicts[a.caseId] = a.verdict;
      }
    }
  }

  const models = [...modelMap.values()].map(m => {
    const sortedLat = [...m.latencies].sort((a, b) => a - b);
    const completionRate = m.scheduled > 0 ? m.completed / m.scheduled : 0;
    const correctnessRate = m.graded > 0 ? m.passed / m.graded : 0;
    const effectivePassRate = m.scheduled > 0 ? m.passed / m.scheduled : 0;
    return {
      key: m.key,
      model: m.model,
      runtime: m.runtime,
      runs: m.runs,
      scheduled: m.scheduled,
      completed: m.completed,
      graded: m.graded,
      passed: m.passed,
      ungraded: m.ungraded,
      completionRate,
      correctnessRate,
      effectivePassRate,
      codingRate: m.codingGraded > 0 ? m.codingPassed / m.codingGraded : null,
      jsonRate: m.jsonGraded > 0 ? m.jsonPassed / m.jsonGraded : null,
      p50Ms: percentile(sortedLat, 50),
      p95Ms: percentile(sortedLat, 95),
      totalCostUsd: Math.round(m.totalCostUsd * 1_000_000) / 1_000_000,
      caseVerdicts: m.caseVerdicts
    };
  }).sort((a, b) => b.effectivePassRate - a.effectivePassRate || (a.p50Ms ?? 999999) - (b.p50Ms ?? 999999));

  const runs = sortedInputs.map(({ report, relativeHtmlPath, relativePdfPath, absoluteHtmlPath, absolutePdfPath }) => ({
    runId: report.runId,
    planId: report.planId,
    title: report.title,
    mode: report.mode,
    completedAt: report.completedAt,
    fromModel: report.from.model,
    fromRuntime: report.from.hardware?.runtime ?? report.from.provider,
    toModel: report.to.model,
    toRuntime: report.to.hardware?.runtime ?? report.to.provider,
    decision: report.summary.decision,
    fromCompletion: report.summary.from.completionRate,
    toCompletion: report.summary.to.completionRate,
    fromCorrectness: report.summary.from.correctnessRate,
    toCorrectness: report.summary.to.correctnessRate,
    regressions: report.summary.paired.regressions,
    improvements: report.summary.paired.improvements,
    ungradedPairs: report.summary.paired.ungradedPairs,
    toP50Ms: report.summary.to.latencyMs.p50,
    toP95Ms: report.summary.to.latencyMs.p95,
    fromCostUsd: report.summary.from.estimatedCostUsd,
    toCostUsd: report.summary.to.estimatedCostUsd,
    evidenceDigest: report.evidenceDigest,
    provenance: report.provenance ?? null,
    reusedFrom: report.reusedFrom ?? null,
    relativeHtmlPath,
    relativePdfPath: relativePdfPath ?? null,
    absoluteHtmlPath: absoluteHtmlPath ?? relativeHtmlPath,
    absolutePdfPath: absolutePdfPath ?? relativePdfPath ?? null,
    gates: report.summary.gates,
    decisionSummary: report.summary.decisionSummary,
    cases: [...new Set(report.attempts.map(a => a.caseId))].map(cid => {
      const f = report.attempts.find(a => a.caseId === cid && a.armRole === 'from');
      const t = report.attempts.find(a => a.caseId === cid && a.armRole === 'to');
      return {
        id: cid,
        category: f?.category ?? t?.category ?? 'general',
        fromVerdict: f?.verdict ?? 'UNGRADED',
        fromReason: f?.reason ?? '',
        fromMs: f?.elapsedMs ?? 0,
        fromText: f?.rawText ?? null,
        toVerdict: t?.verdict ?? 'UNGRADED',
        toReason: t?.reason ?? '',
        toMs: t?.elapsedMs ?? 0,
        toText: t?.rawText ?? null
      };
    })
  }));

  // Automated hardware-aware recommendations (Local 8 GB M2 Air vs Cloud)
  const isLocalRuntime = (rt: string) =>
    /lm-studio|ollama|llama-server|local|mlx|gguf/i.test(rt);
  const localModels = models.filter(m => isLocalRuntime(m.runtime));
  const cloudModels = models.filter(m => !isLocalRuntime(m.runtime));

  const bestLocalAccuracy = localModels[0] ?? null;
  const bestLocalFast = [...localModels]
    .filter(m => m.completionRate >= 0.9 && m.p50Ms !== null)
    .sort((a, b) => (a.p50Ms ?? 999999) - (b.p50Ms ?? 999999))[0] ?? null;
  const avoidLocal = localModels.filter(m => m.completionRate < 0.5);
  const bestCloud = cloudModels[0] ?? null;

  const recommendations = {
    hardwareTarget: 'Apple MacBook Air M2 · 8 GB Unified Memory',
    bestLocalOverall: bestLocalAccuracy
      ? {
          model: bestLocalAccuracy.model,
          runtime: bestLocalAccuracy.runtime,
          summary: `${(bestLocalAccuracy.effectivePassRate * 100).toFixed(1)}% effective pass (${(bestLocalAccuracy.correctnessRate * 100).toFixed(1)}% graded, ${(bestLocalAccuracy.completionRate * 100).toFixed(0)}% completion) at $0 cost and 100% offline privacy. Best local choice for private coding & reasoning (apply .trim() in client code for exact-string outputs).`
        }
      : null,
    bestLocalFast: bestLocalFast
      ? {
          model: bestLocalFast.model,
          runtime: bestLocalFast.runtime,
          summary: `${((bestLocalFast.p50Ms ?? 0) / 1000).toFixed(2)}s p50 latency, ${(bestLocalFast.completionRate * 100).toFixed(0)}% completion${bestLocalFast.jsonRate === 1 ? ', 100% Structured JSON pass' : ''}. Best local choice for low-latency JSON extraction & formatting on 8 GB RAM.`
        }
      : null,
    notRecommendedLocal: avoidLocal.map(m => ({
      model: m.model,
      runtime: m.runtime,
      reason: `Only ${(m.completionRate * 100).toFixed(0)}% completion (${m.ungraded}/${m.scheduled} ungraded due to token cap / timeout) — do not deploy with default thinking enabled on 8 GB RAM.`
    })),
    bestCloudEscalation: bestCloud
      ? {
          model: bestCloud.model,
          runtime: bestCloud.runtime,
          summary: `${(bestCloud.effectivePassRate * 100).toFixed(1)}% effective pass at ${((bestCloud.p50Ms ?? 0) / 1000).toFixed(2)}s p50. Use as cloud escalation for non-sensitive, multi-constraint coding workloads when sub-second speed is required.`
        }
      : null
  };

  // Automated operational observations
  const observations: string[] = [];
  if (models.length > 0) {
    const best = models[0];
    observations.push(
      `Highest overall effective pass rate: ${best.model} (${best.runtime}) at ${(best.effectivePassRate * 100).toFixed(1)}% (${best.passed}/${best.scheduled} scheduled, ${(best.completionRate * 100).toFixed(0)}% completion).`
    );
    const fastest = [...models].filter(m => m.p50Ms !== null).sort((a, b) => (a.p50Ms ?? 0) - (b.p50Ms ?? 0))[0];
    if (fastest && fastest.p50Ms !== null) {
      observations.push(
        `Fastest median response time: ${fastest.model} (${fastest.runtime}) at ${(fastest.p50Ms / 1000).toFixed(2)}s p50 / ${((fastest.p95Ms ?? fastest.p50Ms) / 1000).toFixed(2)}s p95.`
      );
    }
    const lowComp = models.filter(m => m.completionRate < 0.8);
    if (lowComp.length > 0) {
      observations.push(
        `Completion bottleneck flagged on ${lowComp.map(m => `${m.model} (${m.runtime}: ${(m.completionRate * 100).toFixed(0)}%)`).join(', ')} — fail-closed gating prevented truncated outputs from inflating scores.`
      );
    }
    const bestJson = [...models].filter(m => m.jsonRate === 1);
    if (bestJson.length > 0) {
      observations.push(
        `100% Structured JSON compliance achieved by: ${bestJson.map(m => `${m.model} (${m.runtime})`).join(', ')}.`
      );
    }
    const totalCloudCost = runs.reduce((s, r) => s + r.fromCostUsd + r.toCostUsd, 0);
    if (totalCloudCost > 0) {
      observations.push(
        `Total metered cloud API spend across all runs: $${totalCloudCost.toFixed(4)} vs $0.00 for local Apple Silicon runs.`
      );
    } else {
      observations.push(
        `All ${runs.length} recorded run(s) executed at $0.00 API cost on local hardware; add Option 3 Cloud → Local runs to benchmark against paid cloud baselines.`
      );
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    totalRuns: runs.length,
    totalModels: models.length,
    caseIds: [...allCaseIds],
    models,
    runs,
    observations,
    recommendations
  };
}

export function renderConsolidatedDashboardHtml(inputs: DashboardRunInput[]): string {
  const payload = buildDashboardPayload(inputs);
  const embedded = safeJsonForScript(payload);

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>UACEE — Consolidated Multi-Run Evaluation Dashboard</title>
  <style>
    :root, [data-theme="dark"] {
      --bg: #0b0e14; --surface: #121722; --surface-2: #181f2e;
      --border: #252f42; --border-strong: #394866;
      --fg: #eef2f8; --muted: #93a1ba;
      --primary: #60a5fa; --primary-fg: #08111f;
      --success: #34d399; --warning: #fbbf24; --error: #f87171;
      --c1: #60a5fa; --c2: #34d399; --c3: #a78bfa; --c4: #fbbf24;
    }
    [data-theme="light"] {
      --bg: #f6f8fb; --surface: #ffffff; --surface-2: #f1f5f9;
      --border: #cbd5e1; --border-strong: #64748b;
      --fg: #0f172a; --muted: #475569;
      --primary: #2563eb; --primary-fg: #ffffff;
      --success: #059669; --warning: #d97706; --error: #dc2626;
      --c1: #2563eb; --c2: #059669; --c3: #7c3aed; --c4: #d97706;
    }
    svg text { stroke: none; text-rendering: geometricPrecision; }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      background: var(--bg); color: var(--fg); font-size: 13px; line-height: 1.45;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .topbar {
      position: sticky; top: 0; z-index: 30;
      background: color-mix(in srgb, var(--bg) 92%, transparent); backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border); padding: 12px 24px;
    }
    .topbar-inner { max-width: 1360px; margin: 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .container { max-width: 1360px; margin: 0 auto; padding: 20px 24px 48px; }
    .bento { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 18px; }
    .span-3 { grid-column: span 3; } .span-4 { grid-column: span 4; }
    .span-5 { grid-column: span 5; } .span-6 { grid-column: span 6; }
    .span-7 { grid-column: span 7; } .span-8 { grid-column: span 8; }
    .span-12 { grid-column: span 12; }
    @media (max-width: 1024px) { .span-3, .span-4, .span-5, .span-6, .span-7, .span-8 { grid-column: span 12; } }
    h1 { font-size: 16px; margin: 0; font-weight: 650; }
    h2 { font-size: 14px; margin: 0 0 2px; font-weight: 650; }
    .sub { font-size: 11.5px; color: var(--muted); margin: 0 0 12px; }
    .pill {
      display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px;
      border-radius: 999px; font-size: 11px; font-weight: 600; border: 1px solid var(--border);
    }
    .pill-go { color: var(--success); border-color: color-mix(in srgb, var(--success) 40%, transparent); background: color-mix(in srgb, var(--success) 12%, transparent); }
    .pill-warn { color: var(--warning); border-color: color-mix(in srgb, var(--warning) 40%, transparent); background: color-mix(in srgb, var(--warning) 12%, transparent); }
    .pill-err { color: var(--error); border-color: color-mix(in srgb, var(--error) 40%, transparent); background: color-mix(in srgb, var(--error) 12%, transparent); }
    .pill-pri { color: var(--primary); border-color: color-mix(in srgb, var(--primary) 40%, transparent); background: color-mix(in srgb, var(--primary) 12%, transparent); }
    .chip { padding: 5px 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: var(--fg); font-size: 11.5px; cursor: pointer; }
    .kpi-val { font-size: 26px; font-weight: 750; margin-top: 4px; }
    .kpi-lbl { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; color: var(--muted); font-weight: 600; padding: 8px 10px; border-bottom: 1px solid var(--border); }
    td { padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
    a { color: var(--primary); text-decoration: none; }
    a:hover { text-decoration: underline; }
    ul.obs { margin: 0; padding-left: 18px; }
    ul.obs li { margin-bottom: 7px; color: var(--fg); font-size: 12.5px; }
    .cell-badge { display: inline-block; width: 22px; height: 22px; line-height: 22px; text-align: center; border-radius: 5px; font-size: 11px; font-weight: 700; }
    @media print {
      @page { size: A4 landscape; margin: 12mm; }
      :root, [data-theme="dark"], [data-theme="light"] {
        --bg: #ffffff; --surface: #ffffff; --surface-2: #f1f5f9;
        --border: #cbd5e1; --border-strong: #64748b;
        --fg: #0f172a; --muted: #475569;
        --primary: #2563eb; --success: #059669; --warning: #d97706; --error: #dc2626;
        --c1: #2563eb; --c2: #059669; --c3: #7c3aed; --c4: #d97706;
      }
      .topbar { display: none !important; }
      .card { break-inside: avoid; border: 1px solid #cbd5e1 !important; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div style="display:flex;align-items:center;gap:10px">
        <span class="pill pill-pri mono">UACEE · MASTER DASHBOARD</span>
        <div>
          <h1>Consolidated Multi-Run Evaluation &amp; Observations</h1>
          <div id="sub-meta" class="mono" style="font-size:11px;color:var(--muted)"></div>
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button id="theme-btn" class="chip" type="button">Light / Dark</button>
      </div>
    </div>
  </header>

  <main class="container">
    <!-- Iframe link toast -->
    <div id="link-toast" class="card" style="display:none;margin-bottom:14px;padding:10px 14px;border-color:var(--primary);background:color-mix(in srgb,var(--primary) 10%,var(--surface))">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <span id="link-toast-msg" class="mono" style="font-size:11.5px"></span>
        <button type="button" class="chip" onclick="document.getElementById('link-toast').style.display='none'">Dismiss</button>
      </div>
    </div>

    <!-- KPI Row -->
    <section id="kpi-row" class="bento"></section>

    <!-- Hardware-Specific Recommendation Card (Mac M2 Air 8 GB RAM) -->
    <section class="bento">
      <div class="card span-12" style="border-color:color-mix(in srgb,var(--success) 40%,var(--border))">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
          <div>
            <h2>Recommended Deployment Strategy · Apple MacBook Air M2 (8 GB RAM)</h2>
            <p class="sub" style="margin-bottom:0">Data-backed local vs. cloud routing guidance synthesized from all executed runs</p>
          </div>
          <span class="pill pill-go mono">8 GB UNIFIED MEMORY SAFE</span>
        </div>
        <div id="rec-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px"></div>
      </div>
    </section>

    <!-- Frontier Scatter + Automated Observations -->
    <section class="bento">
      <div class="card span-7">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
          <div>
            <h2>Accuracy vs. Latency Frontier (All Tested Models)</h2>
            <p class="sub" style="margin-bottom:0">Log-scale latency spreads fast cloud &amp; local models cleanly · Hover any marker or toggle Ranked Bars</p>
          </div>
          <div style="display:flex;gap:6px">
            <button id="btn-frontier" class="chip" type="button" style="border-color:var(--primary);color:var(--primary)">Log Frontier</button>
            <button id="btn-bars" class="chip" type="button">Ranked Bars</button>
          </div>
        </div>
        <div id="chart-frontier" style="margin-top:8px"></div>
        <div id="frontier-legend" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);font-size:11px"></div>
      </div>
      <div class="card span-5">
        <h2>Key Operational Observations</h2>
        <p class="sub">Synthesized automatically from all sealed run evidence</p>
        <ul id="obs-list" class="obs"></ul>
      </div>
    </section>

    <!-- Model Leaderboard -->
    <section class="bento">
      <div class="card span-12" style="overflow-x:auto">
        <h2>Model &amp; Runtime Leaderboard</h2>
        <p class="sub">Aggregated across all runs — effective pass rate penalizes ungraded/timed-out attempts fairly</p>
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Runtime</th>
              <th>Runs</th>
              <th>Completion</th>
              <th>Graded Pass</th>
              <th>Effective Pass</th>
              <th>Coding</th>
              <th>JSON</th>
              <th>p50 / p95</th>
              <th>Cost (USD)</th>
            </tr>
          </thead>
          <tbody id="model-table"></tbody>
        </table>
      </div>
    </section>

    <!-- Case-Level Matrix Across All Models -->
    <section class="bento">
      <div class="card span-12" style="overflow-x:auto">
        <h2>Case-by-Case Matrix (All Models Side by Side)</h2>
        <p class="sub">Latest verdict per case for every evaluated model/runtime (✓ Pass · ✕ Fail · ? Ungraded)</p>
        <table>
          <thead id="matrix-head"></thead>
          <tbody id="matrix-body"></tbody>
        </table>
      </div>
    </section>

    <!-- Individual Run Registry -->
    <section class="bento">
      <div class="card span-12" style="overflow-x:auto">
        <h2>Individual Run Registry</h2>
        <p class="sub">Click <strong>Inspect</strong> on any run to view its full gates and FROM vs. TO case diffs right here, or open its standalone HTML/PDF file in Chrome/Preview</p>
        <table>
          <thead>
            <tr>
              <th>Completed (UTC)</th>
              <th>Plan / Direction</th>
              <th>TO Comp</th>
              <th>FROM → TO Pass</th>
              <th>Reg / Imp</th>
              <th>TO p95</th>
              <th>Verdict</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="runs-table"></tbody>
        </table>
      </div>
    </section>

    <!-- Inline Run Drill-Down Inspector (works everywhere, including embedded previews) -->
    <section id="run-inspector-sec" class="bento" style="display:none">
      <div class="card span-12" style="border-color:var(--primary)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <h2 id="insp-title"></h2>
            <p id="insp-sub" class="sub mono" style="margin-bottom:0"></p>
          </div>
          <button type="button" class="chip" onclick="document.getElementById('run-inspector-sec').style.display='none'">Close Inspector</button>
        </div>
        <div id="insp-gates" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px"></div>
        <div id="insp-cases" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:12px"></div>
      </div>
    </section>
  </main>

  <script id="uacee-dashboard-data" type="application/json">${embedded}</script>
  <script>
    const D = JSON.parse(document.getElementById('uacee-dashboard-data').textContent);
    const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const pct = v => v === null || v === undefined ? 'N/A' : (v * 100).toFixed(1) + '%';
    const sec = ms => ms === null || ms === undefined ? 'N/A' : (ms / 1000).toFixed(2) + 's';

    document.getElementById('theme-btn').addEventListener('click', () => {
      const r = document.documentElement;
      r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });

    document.getElementById('sub-meta').textContent =
      D.totalRuns + ' sealed run(s) · ' + D.totalModels + ' model/runtime config(s) · Generated ' + D.generatedAt.slice(0, 19).replace('T', ' ') + ' UTC';

    const topModel = D.models[0];
    const goCount = D.runs.filter(r => r.decision === 'GO').length;
    const nogoCount = D.runs.filter(r => r.decision === 'NO_GO').length;
    const insuffCount = D.runs.filter(r => r.decision === 'INSUFFICIENT_EVIDENCE').length;

    document.getElementById('kpi-row').innerHTML = [
      ['Sealed Runs Audited', String(D.totalRuns), 'GO: ' + goCount + ' · NO_GO: ' + nogoCount + ' · INSUFF: ' + insuffCount],
      ['Models / Runtimes', String(D.totalModels), 'Across local & cloud baselines'],
      ['Leading Candidate', topModel ? topModel.model : 'N/A', topModel ? topModel.runtime + ' · ' + pct(topModel.effectivePassRate) + ' effective' : ''],
      ['Benchmark Cases', String(D.caseIds.length), 'Executable coding, JSON & reasoning']
    ].map(([l, v, s]) => '<div class="card span-3"><div class="kpi-lbl">' + l + '</div><div class="kpi-val mono">' + esc(v) + '</div><div style="font-size:11px;color:var(--muted);margin-top:4px">' + esc(s) + '</div></div>').join('');

    document.getElementById('obs-list').innerHTML = D.observations.map(o => '<li>' + esc(o) + '</li>').join('');

    // Render 8 GB M2 Air Recommendations
    (function renderRecs() {
      const rec = D.recommendations || {};
      const cards = [];
      if (rec.bestLocalOverall) {
        cards.push({
          tag: 'BEST LOCAL · CODING & REASONING ($0)',
          col: 'var(--success)',
          title: rec.bestLocalOverall.model + ' (' + rec.bestLocalOverall.runtime + ')',
          body: rec.bestLocalOverall.summary
        });
      }
      if (rec.bestLocalFast) {
        cards.push({
          tag: 'BEST LOCAL · FAST JSON / LOW LATENCY ($0)',
          col: 'var(--primary)',
          title: rec.bestLocalFast.model + ' (' + rec.bestLocalFast.runtime + ')',
          body: rec.bestLocalFast.summary
        });
      }
      if (rec.bestCloudEscalation) {
        cards.push({
          tag: 'BEST CLOUD ESCALATION (NON-SENSITIVE)',
          col: 'var(--c3)',
          title: rec.bestCloudEscalation.model + ' (' + rec.bestCloudEscalation.runtime + ')',
          body: rec.bestCloudEscalation.summary
        });
      }
      if (rec.notRecommendedLocal && rec.notRecommendedLocal.length) {
        const bad = rec.notRecommendedLocal[0];
        cards.push({
          tag: 'AVOID ON 8 GB RAM (DEFAULT CONFIG)',
          col: 'var(--error)',
          title: bad.model + ' (' + bad.runtime + ')',
          body: bad.reason
        });
      }
      document.getElementById('rec-grid').innerHTML = cards.map(c =>
        '<div style="padding:12px 14px;border-radius:12px;background:var(--bg);border:1px solid var(--border);border-left:3.5px solid ' + c.col + '">' +
        '<div class="mono" style="font-size:10px;font-weight:700;color:' + c.col + ';letter-spacing:.05em">' + esc(c.tag) + '</div>' +
        '<div class="mono" style="font-size:13px;font-weight:700;margin:4px 0 6px">' + esc(c.title) + '</div>' +
        '<div style="font-size:11.5px;color:var(--muted)">' + esc(c.body) + '</div></div>'
      ).join('');
    })();

    // Frontier Scatter (Log10 X-axis + numbered markers + legend) & Ranked Bars Toggle
    const PALETTE = ['#60a5fa', '#34d399', '#a78bfa', '#fbbf24', '#f87171', '#38bdf8', '#fb7185', '#4ade80', '#c084fc'];
    let frontierMode = 'scatter';

    function renderFrontierView() {
      const box = document.getElementById('chart-frontier');
      const legend = document.getElementById('frontier-legend');
      const btnF = document.getElementById('btn-frontier');
      const btnB = document.getElementById('btn-bars');
      btnF.style.borderColor = frontierMode === 'scatter' ? 'var(--primary)' : 'var(--border)';
      btnF.style.color = frontierMode === 'scatter' ? 'var(--primary)' : 'var(--fg)';
      btnB.style.borderColor = frontierMode === 'bars' ? 'var(--primary)' : 'var(--border)';
      btnB.style.color = frontierMode === 'bars' ? 'var(--primary)' : 'var(--fg)';

      if (frontierMode === 'scatter') {
        // Log10 X-axis from 0.2s (200ms) to 120s (120000ms) so fast & slow models never crowd together
        const minLog = Math.log10(200);
        const maxLog = Math.log10(120000);
        const sx = ms => {
          const clamped = Math.max(200, Math.min(120000, ms || 100000));
          return 58 + ((Math.log10(clamped) - minLog) / (maxLog - minLog)) * 555;
        };
        const sy = rate => 212 - rate * 176;
        const ticks = [
          [300, '0.3s'], [1000, '1s'], [3000, '3s'], [10000, '10s'], [30000, '30s'], [100000, '100s']
        ];
        const gridX = ticks.map(([ms, lbl]) => {
          const x = sx(ms);
          return '<line x1="' + x + '" y1="28" x2="' + x + '" y2="212" stroke="var(--border)" stroke-dasharray="3 3" opacity="0.6" />' +
            '<text x="' + x + '" y="226" text-anchor="middle" fill="var(--muted)" font-size="9.5" class="mono">' + lbl + '</text>';
        }).join('');
        const gridY = [0, 0.25, 0.5, 0.75, 1].map(r => {
          const y = sy(r);
          return '<line x1="58" y1="' + y + '" x2="620" y2="' + y + '" stroke="var(--border)" stroke-dasharray="3 3" opacity="0.5" />' +
            '<text x="50" y="' + (y + 3) + '" text-anchor="end" fill="var(--muted)" font-size="9.5" class="mono">' + Math.round(r * 100) + '%</text>';
        }).join('');

        // Slight deterministic jitter if two models share near-identical coordinates
        const placed = [];
        const pts = D.models.map((m, i) => {
          let x = sx(m.p50Ms ?? 95000);
          let y = sy(m.effectivePassRate);
          for (const prev of placed) {
            if (Math.hypot(prev.x - x, prev.y - y) < 22) { y += 14; x += 8; }
          }
          placed.push({ x, y });
          const col = PALETTE[i % PALETTE.length];
          const r = 10 + m.completionRate * 5;
          const tip = esc(m.model + ' (' + m.runtime + ') — Effective: ' + pct(m.effectivePassRate) + ', Comp: ' + pct(m.completionRate) + ', p50: ' + sec(m.p50Ms));
          return '<g><title>' + tip + '</title>' +
            '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + col + '" fill-opacity="0.28" stroke="' + col + '" stroke-width="2.2" />' +
            '<text x="' + x + '" y="' + (y + 3.5) + '" text-anchor="middle" fill="var(--fg)" font-size="10" font-weight="700" class="mono">' + (i + 1) + '</text>' +
            '</g>';
        }).join('');

        box.innerHTML =
          '<svg viewBox="0 0 650 248" style="width:100%;height:auto">' +
          '<rect x="58" y="28" width="230" height="58" rx="8" fill="var(--success)" fill-opacity="0.07" stroke="var(--success)" stroke-dasharray="4 3" stroke-opacity="0.4" />' +
          '<text x="66" y="43" fill="var(--success)" font-size="9.5" font-weight="600">Ideal Zone (Fast &amp; Accurate)</text>' +
          gridX + gridY +
          '<line x1="58" y1="212" x2="620" y2="212" stroke="var(--border-strong)" />' +
          '<line x1="58" y1="28" x2="58" y2="212" stroke="var(--border-strong)" />' +
          '<text x="340" y="243" text-anchor="middle" fill="var(--muted)" font-size="10">Median Latency p50 (Log Scale)</text>' +
          '<text x="14" y="120" text-anchor="middle" fill="var(--muted)" font-size="10" transform="rotate(-90 14 120)">Effective Pass Rate (%)</text>' +
          pts + '</svg>';

        legend.style.display = 'flex';
        legend.innerHTML = D.models.map((m, i) => {
          const col = PALETTE[i % PALETTE.length];
          return '<span style="display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:6px;background:var(--bg);border:1px solid var(--border)">' +
            '<span class="mono" style="display:inline-block;width:16px;height:16px;line-height:16px;text-align:center;border-radius:999px;background:' + col + ';color:#08111f;font-size:10px;font-weight:700">' + (i + 1) + '</span>' +
            '<span class="mono" style="font-weight:600">' + esc(m.model) + '</span>' +
            '<span style="color:var(--muted)">(' + esc(m.runtime) + ' · ' + pct(m.effectivePassRate) + ' · ' + sec(m.p50Ms) + ')</span></span>';
        }).join('');
      } else {
        // Ranked Horizontal Bars (100% overlap-proof for any number of models)
        const H = Math.max(160, D.models.length * 34 + 24);
        const rows = D.models.map((m, i) => {
          const y = 16 + i * 34;
          const col = PALETTE[i % PALETTE.length];
          const w = Math.max(4, m.effectivePassRate * 310);
          return '<text x="215" y="' + (y + 11) + '" text-anchor="end" fill="var(--fg)" font-size="10.5" font-weight="600" class="mono">' + esc(m.model.slice(0, 26)) + '</text>' +
            '<text x="215" y="' + (y + 23) + '" text-anchor="end" fill="var(--muted)" font-size="9">' + esc(m.runtime) + '</text>' +
            '<rect x="225" y="' + (y + 4) + '" width="310" height="16" rx="4" fill="var(--surface-2)" />' +
            '<rect x="225" y="' + (y + 4) + '" width="' + w + '" height="16" rx="4" fill="' + col + '" fill-opacity="0.85" />' +
            '<text x="544" y="' + (y + 16) + '" fill="var(--fg)" font-size="10" font-weight="600" class="mono">' + pct(m.effectivePassRate) + ' · ' + sec(m.p50Ms) + '</text>';
        }).join('');
        box.innerHTML = '<svg viewBox="0 0 650 ' + H + '" style="width:100%;height:auto">' + rows + '</svg>';
        legend.style.display = 'none';
      }
    }

    document.getElementById('btn-frontier').addEventListener('click', () => { frontierMode = 'scatter'; renderFrontierView(); });
    document.getElementById('btn-bars').addEventListener('click', () => { frontierMode = 'bars'; renderFrontierView(); });
    renderFrontierView();

    // Model Table
    document.getElementById('model-table').innerHTML = D.models.map(m =>
      '<tr><td class="mono" style="font-weight:600">' + esc(m.model) + '</td>' +
      '<td style="color:var(--muted)">' + esc(m.runtime) + '</td>' +
      '<td class="mono">' + m.runs + '</td>' +
      '<td class="mono">' + pct(m.completionRate) + ' (' + m.completed + '/' + m.scheduled + ')</td>' +
      '<td class="mono">' + pct(m.correctnessRate) + '</td>' +
      '<td class="mono" style="font-weight:700;color:' + (m.effectivePassRate >= 0.8 ? 'var(--success)' : m.effectivePassRate >= 0.5 ? 'var(--warning)' : 'var(--error)') + '">' + pct(m.effectivePassRate) + '</td>' +
      '<td class="mono">' + pct(m.codingRate) + '</td>' +
      '<td class="mono">' + pct(m.jsonRate) + '</td>' +
      '<td class="mono">' + sec(m.p50Ms) + ' / ' + sec(m.p95Ms) + '</td>' +
      '<td class="mono">$' + m.totalCostUsd.toFixed(4) + '</td></tr>'
    ).join('');

    // Case Matrix
    document.getElementById('matrix-head').innerHTML =
      '<tr><th>Case ID</th>' + D.models.map(m => '<th class="mono">' + esc(m.model) + '<br/><span style="font-weight:400;font-size:10px">' + esc(m.runtime) + '</span></th>').join('') + '</tr>';
    document.getElementById('matrix-body').innerHTML = D.caseIds.map(cid => {
      const cells = D.models.map(m => {
        const v = m.caseVerdicts[cid];
        if (v === 'PASS') return '<td><span class="cell-badge" style="background:color-mix(in srgb,var(--success) 18%,transparent);color:var(--success)">✓</span></td>';
        if (v === 'FAIL') return '<td><span class="cell-badge" style="background:color-mix(in srgb,var(--error) 18%,transparent);color:var(--error)">✕</span></td>';
        if (v === 'UNGRADED') return '<td><span class="cell-badge" style="background:color-mix(in srgb,var(--warning) 18%,transparent);color:var(--warning)">?</span></td>';
        return '<td style="color:var(--muted)">—</td>';
      }).join('');
      return '<tr><td class="mono" style="font-weight:600">' + esc(cid) + '</td>' + cells + '</tr>';
    }).join('');

    // Runs Registry
    const pillCls = d => d === 'GO' ? 'pill-go' : d === 'NO_GO' ? 'pill-err' : 'pill-warn';
    const fileUrl = p => p && p.startsWith('/') ? 'file://' + p : p;
    function fmtArmProv(p) {
      if (!p) return '';
      const parts = [];
      if (p.runtimeName) parts.push(p.runtimeName + (p.runtimeVersion ? ' ' + p.runtimeVersion : ''));
      if (p.modelFormat) parts.push(p.modelFormat);
      if (p.quantization) parts.push(p.quantization);
      if (p.loadedContextLength) parts.push('ctx ' + p.loadedContextLength);
      if (p.systemFingerprint) parts.push('fp:' + p.systemFingerprint);
      return parts.join(' · ');
    }
    function fmtHostProv(h) {
      if (!h) return '';
      const osLbl = h.platform === 'darwin' && h.osVersion ? 'macOS ' + h.osVersion : h.platform + ' ' + h.osRelease;
      return [osLbl, h.cpuModel, h.totalMemoryGb + ' GB', 'Node ' + h.nodeVersion, h.uaceeGitSha ? 'git ' + h.uaceeGitSha : '']
        .filter(Boolean).join(' · ');
    }
    document.getElementById('runs-table').innerHTML = D.runs.map((r, idx) => {
      const provBadge = r.provenance
        ? '<div class="mono" style="font-size:10px;color:var(--primary);margin-top:2px">' +
          esc(fmtArmProv(r.provenance.from)) + ' → ' + esc(fmtArmProv(r.provenance.to)) + '</div>'
        : '';
      const reusedTag = r.reusedFrom
        ? ' <span class="pill pill-warn mono" style="font-size:9.5px" title="FROM reused from ' + esc(r.reusedFrom.sourceRunId) + '">REUSED FROM</span>'
        : '';
      return '<tr><td class="mono" style="color:var(--muted)">' + esc(r.completedAt.slice(0, 16).replace('T', ' ')) + '</td>' +
      '<td><div style="font-weight:600">' + esc(r.title) + reusedTag + '</div><div class="mono" style="font-size:11px;color:var(--muted)">' + esc(r.fromModel) + ' → ' + esc(r.toModel) + '</div>' + provBadge + '</td>' +
      '<td class="mono">' + pct(r.toCompletion) + '</td>' +
      '<td class="mono">' + pct(r.fromCorrectness) + ' → ' + pct(r.toCorrectness) + '</td>' +
      '<td class="mono"><span style="color:var(--error)">-' + r.regressions + '</span> / <span style="color:var(--success)">+' + r.improvements + '</span></td>' +
      '<td class="mono">' + sec(r.toP95Ms) + '</td>' +
      '<td><span class="pill ' + pillCls(r.decision) + ' mono">' + esc(r.decision) + '</span></td>' +
      '<td class="mono" style="white-space:nowrap">' +
        '<button type="button" class="chip inspect-btn" data-idx="' + idx + '" style="margin-right:6px;border-color:var(--primary);color:var(--primary)">Inspect</button>' +
        '<a href="' + esc(r.relativeHtmlPath) + '" data-abs="' + esc(r.absoluteHtmlPath) + '" target="_blank" class="run-link">HTML</a>' +
        (r.relativePdfPath ? ' · <a href="' + esc(r.relativePdfPath) + '" data-abs="' + esc(r.absolutePdfPath) + '" target="_blank" class="run-link">PDF</a>' : '') +
      '</td></tr>';
    }).join('');

    function openInspector(idx) {
      const r = D.runs[idx];
      if (!r) return;
      const secEl = document.getElementById('run-inspector-sec');
      document.getElementById('insp-title').textContent = r.title + ' — ' + r.decision;
      const provSummary = r.provenance
        ? ' · Host: ' + fmtHostProv(r.provenance.host) + ' · Runtimes: ' + fmtArmProv(r.provenance.from) + ' → ' + fmtArmProv(r.provenance.to)
        : ' · Runtime provenance: pre-v2.0.0 run (not captured)';
      document.getElementById('insp-sub').textContent =
        r.fromModel + ' → ' + r.toModel + ' · ' + r.decisionSummary + ' · Digest: ' + r.evidenceDigest.slice(0, 26) + '…' + provSummary;
      document.getElementById('insp-gates').innerHTML = (r.gates || []).map(g => {
        const st = g.status || (g.passed ? 'PASS' : 'FAIL');
        const cls = st === 'PASS' ? 'pill-go' : st === 'INCONCLUSIVE' ? 'pill-warn' : 'pill-err';
        const icon = st === 'PASS' ? '✓ ' : st === 'INCONCLUSIVE' ? '? ' : '✕ ';
        return '<span class="pill ' + cls + ' mono">' + icon + esc(g.label) + ': ' + esc(g.actual) + ' (' + esc(g.threshold) + ')</span>';
      }).join('');
      const vCol = v => v === 'PASS' ? 'var(--success)' : v === 'FAIL' ? 'var(--error)' : 'var(--warning)';
      document.getElementById('insp-cases').innerHTML = (r.cases || []).map(c =>
        '<div style="padding:12px;border-radius:10px;background:var(--bg);border:1px solid var(--border)">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
            '<span class="mono" style="font-weight:700">' + esc(c.id) + '</span>' +
            '<span class="mono" style="font-size:10.5px;color:var(--muted)">' + esc(c.category) + '</span>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:11px">' +
            '<div><div class="mono" style="font-weight:600;color:' + vCol(c.fromVerdict) + '">FROM: ' + esc(c.fromVerdict) + ' (' + c.fromMs + 'ms)</div>' +
              '<pre class="mono" style="margin:4px 0 0;padding:6px;border-radius:6px;background:var(--surface);border:1px solid var(--border);white-space:pre-wrap;word-break:break-word;max-height:110px;overflow:auto">' + esc(c.fromText ?? '[' + c.fromReason + ']') + '</pre></div>' +
            '<div><div class="mono" style="font-weight:600;color:' + vCol(c.toVerdict) + '">TO: ' + esc(c.toVerdict) + ' (' + c.toMs + 'ms)</div>' +
              '<pre class="mono" style="margin:4px 0 0;padding:6px;border-radius:6px;background:var(--surface);border:1px solid var(--border);white-space:pre-wrap;word-break:break-word;max-height:110px;overflow:auto">' + esc(c.toText ?? '[' + c.toReason + ']') + '</pre></div>' +
          '</div>' +
        '</div>'
      ).join('');
      secEl.style.display = 'grid';
      secEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    document.querySelectorAll('button.inspect-btn').forEach(btn => {
      btn.addEventListener('click', () => openInspector(Number(btn.dataset.idx)));
    });

    // In embedded iframe previews (where relative file links are sandboxed), show exact open command on click
    if (window.self !== window.top) {
      document.querySelectorAll('a.run-link').forEach(a => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          const abs = a.dataset.abs;
          const cmd = 'open "' + abs + '"';
          const toast = document.getElementById('link-toast');
          document.getElementById('link-toast-msg').textContent =
            'Embedded preview cannot launch external files. Use the Inspect button above, or run in Terminal: ' + cmd;
          toast.style.display = 'block';
          if (navigator.clipboard) navigator.clipboard.writeText(cmd).catch(() => {});
        });
      });
    }
  </script>
</body>
</html>
`;
}
