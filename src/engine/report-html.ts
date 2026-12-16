import type { SealedRunReport } from './runner.js';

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

/**
 * Renders a self-contained, zero-dependency, offline-ready THANOS v2 HTML report
 * combining the Linear Bento shell (Option D), Paired Sankey + Case-by-Case Diff Drawer (Option A),
 * Interactive Provenance & Evidence Graph (Option C), Latency/Determinism Telemetry (Option B/E),
 * and Formal Gate Audit Ledger (Option F).
 */
export function renderThanosHtml(report: SealedRunReport): string {
  const title = escapeHtml(`${report.title} — UACEE THANOS v2`);
  const embeddedData = safeJsonForScript(report);

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    :root, [data-theme="dark"] {
      --bg: #0b0e14;
      --surface: #121722;
      --surface-2: #181f2e;
      --border: #252f42;
      --border-strong: #394866;
      --fg: #eef2f8;
      --muted: #93a1ba;
      --primary: #60a5fa;
      --primary-fg: #08111f;
      --success: #34d399;
      --warning: #fbbf24;
      --error: #f87171;
      --c1: #60a5fa;
      --c2: #34d399;
      --c3: #a78bfa;
      --c4: #fbbf24;
      --shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
    }
    [data-theme="light"] {
      --bg: #f6f8fb;
      --surface: #ffffff;
      --surface-2: #f1f5f9;
      --border: #cbd5e1;
      --border-strong: #64748b;
      --fg: #0f172a;
      --muted: #475569;
      --primary: #2563eb;
      --primary-fg: #ffffff;
      --success: #059669;
      --warning: #d97706;
      --error: #dc2626;
      --c1: #2563eb;
      --c2: #059669;
      --c3: #7c3aed;
      --c4: #d97706;
      --shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
    }
    svg text {
      stroke: none;
      text-rendering: geometricPrecision;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--fg);
      font-size: 13px;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .container { max-width: 1320px; margin: 0 auto; padding: 20px 24px 48px; }
    .topbar {
      position: sticky; top: 0; z-index: 30;
      background: color-mix(in srgb, var(--bg) 92%, transparent);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border);
      padding: 12px 24px;
    }
    .topbar-inner {
      max-width: 1320px; margin: 0 auto;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .pill {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 600;
      border: 1px solid var(--border); background: var(--surface);
    }
    .pill-go { color: var(--success); border-color: color-mix(in srgb, var(--success) 40%, transparent); background: color-mix(in srgb, var(--success) 12%, transparent); }
    .pill-cond { color: var(--warning); border-color: color-mix(in srgb, var(--warning) 40%, transparent); background: color-mix(in srgb, var(--warning) 12%, transparent); }
    .pill-nogo { color: var(--error); border-color: color-mix(in srgb, var(--error) 40%, transparent); background: color-mix(in srgb, var(--error) 12%, transparent); }
    .pill-primary { color: var(--primary); border-color: color-mix(in srgb, var(--primary) 40%, transparent); background: color-mix(in srgb, var(--primary) 12%, transparent); }

    .cmd-bar {
      display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
      background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
      padding: 10px 14px; margin-bottom: 18px;
    }
    .cmd-input {
      flex: 1; min-width: 220px; background: transparent; border: none; outline: none;
      color: var(--fg); font-size: 13px;
    }
    .chip {
      padding: 5px 10px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--surface-2); color: var(--muted); font-size: 11.5px; font-weight: 500;
      cursor: pointer; transition: all 120ms ease;
    }
    .chip:hover { border-color: var(--primary); color: var(--fg); }
    .chip.active { background: color-mix(in srgb, var(--primary) 16%, transparent); border-color: var(--primary); color: var(--primary); font-weight: 600; }

    .bento { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 16px;
      padding: 18px; transition: border-color 150ms ease;
    }
    .card:hover { border-color: var(--border-strong); }
    .span-4 { grid-column: span 4; }
    .span-5 { grid-column: span 5; }
    .span-6 { grid-column: span 6; }
    .span-7 { grid-column: span 7; }
    .span-8 { grid-column: span 8; }
    .span-12 { grid-column: span 12; }
    @media (max-width: 1024px) {
      .span-4, .span-5, .span-6, .span-7, .span-8 { grid-column: span 12; }
    }

    h1 { font-size: 16px; margin: 0; font-weight: 650; }
    h2 { font-size: 14px; margin: 0 0 2px; font-weight: 650; }
    .sub { font-size: 11.5px; color: var(--muted); margin: 0 0 12px; }
    .kpi-hero { font-size: 38px; font-weight: 750; letter-spacing: -0.02em; line-height: 1.05; }
    .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; padding-top: 14px; margin-top: 14px; border-top: 1px solid var(--border); }
    .kpi-label { font-size: 11px; color: var(--muted); }
    .kpi-val { font-size: 14px; font-weight: 650; margin-top: 2px; }

    .svg-hit { cursor: pointer; transition: opacity 120ms ease; }
    .svg-hit:hover { opacity: 0.82; }

    .diff-layout { display: grid; grid-template-columns: 1.35fr 1fr; gap: 16px; align-items: start; }
    @media (max-width: 960px) { .diff-layout { grid-template-columns: 1fr; } }

    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; color: var(--muted); font-weight: 600; padding: 8px 10px; border-bottom: 1px solid var(--border); }
    td { padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
    tbody tr { cursor: pointer; transition: background 100ms ease; }
    tbody tr:hover { background: var(--surface-2); }
    tbody tr.selected { background: color-mix(in srgb, var(--primary) 13%, transparent); }

    .drawer {
      background: var(--bg); border: 1px solid var(--border); border-radius: 12px;
      padding: 16px; display: flex; flex-direction: column; gap: 12px;
    }
    .code-box {
      background: var(--surface); border: 1px solid var(--border); border-radius: 8px;
      padding: 10px; font-size: 11.5px; white-space: pre-wrap; word-break: break-word;
      max-height: 200px; overflow: auto; margin: 0;
    }
    .split-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    @media (max-width: 640px) { .split-2 { grid-template-columns: 1fr; } }

    .gate-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 9px 12px; border: 1px solid var(--border); border-radius: 10px;
      background: var(--bg); margin-bottom: 8px;
    }
    .audit-stamp {
      display: inline-block; padding: 4px 10px; border-radius: 6px;
      font-weight: 800; letter-spacing: 0.06em; font-size: 11px;
    }
    .digest-bar {
      display: flex; flex-wrap: wrap; gap: 12px; padding: 10px 14px;
      border: 1px dashed var(--border-strong); border-radius: 10px;
      background: var(--bg); font-size: 11px; color: var(--muted);
    }
    .tooltip {
      position: fixed; pointer-events: none; z-index: 60;
      background: var(--surface); color: var(--fg); border: 1px solid var(--border-strong);
      border-radius: 8px; padding: 8px 10px; font-size: 11.5px;
      box-shadow: var(--shadow); opacity: 0; transition: opacity 90ms ease; max-width: 280px;
    }
    .btn-export {
      padding: 5px 12px; border-radius: 8px; border: 1px solid var(--primary);
      background: var(--primary); color: var(--primary-fg); font-size: 11.5px; font-weight: 600;
      cursor: pointer; transition: opacity 120ms ease;
    }
    .btn-export:hover { opacity: 0.9; }
    .print-only { display: none; }
    @media print {
      @page { size: A4 portrait; margin: 14mm; }
      :root, [data-theme="dark"], [data-theme="light"] {
        --bg: #ffffff;
        --surface: #ffffff;
        --surface-2: #f1f5f9;
        --border: #cbd5e1;
        --border-strong: #64748b;
        --fg: #0f172a;
        --muted: #334155;
        --primary: #1d4ed8;
        --primary-fg: #ffffff;
        --success: #047857;
        --warning: #b45309;
        --error: #b91c1c;
        --c1: #1d4ed8;
        --c2: #047857;
        --c3: #6d28d9;
        --c4: #b45309;
      }
      body { background: #ffffff !important; color: #0f172a !important; font-size: 11px !important; }
      .topbar, .cmd-bar, #reset-sankey, #viz-dumbbell, #viz-heatmap, .no-print { display: none !important; }
      .print-only { display: block !important; }
      .container { max-width: 100% !important; padding: 0 !important; }
      .bento { display: block !important; margin-bottom: 10px !important; }
      .card {
        background: #ffffff !important; border: 1px solid #cbd5e1 !important;
        border-radius: 8px !important; padding: 12px !important; margin-bottom: 10px !important;
        break-inside: avoid; page-break-inside: avoid;
      }
      .diff-layout { grid-template-columns: 1fr !important; }
      .code-box { max-height: none !important; overflow: visible !important; }
      .audit-signoff {
        margin-top: 14px; padding: 12px; border: 1.5px solid #0f172a; border-radius: 8px;
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div id="tooltip" class="tooltip"></div>

  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <span class="pill pill-primary mono">UACEE THANOS v2</span>
        <div>
          <h1 id="hdr-title"></h1>
          <div id="hdr-sub" class="mono" style="font-size:11px;color:var(--muted)"></div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span id="hdr-verdict" class="pill mono"></span>
        <span class="pill pill-cond mono">HUMAN SIGN-OFF REQUIRED</span>
        <button id="export-pdf" class="btn-export" type="button">Export Audit PDF</button>
        <button id="download-json" class="chip" type="button">Download JSON</button>
        <button id="theme-toggle" class="chip" type="button">Light / Dark</button>
      </div>
    </div>
  </header>

  <main class="container">
    <div id="pdf-iframe-notice" class="cmd-bar no-print" style="display:none;border-color:var(--warning);background:color-mix(in srgb, var(--warning) 10%, var(--surface))">
      <span style="flex:1;font-size:12px">
        <strong>Embedded preview blocks browser print dialogs.</strong>
        Use the auto-generated <code class="mono">thanos-report.pdf</code> in your run output folder, or open <code class="mono">thanos-report.html</code> in Chrome/Safari to save as PDF.
      </span>
      <button type="button" class="chip" onclick="this.parentElement.style.display='none'">Dismiss</button>
    </div>

    <!-- Print-Only Consolidated Executive Audit Brief Header -->
    <section id="print-brief" class="print-only card" style="margin-bottom:14px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px">
        <div>
          <div class="mono" style="font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#475569">UACEE // Consolidated Transition Audit Report</div>
          <h1 id="print-title" style="font-size:18px;margin:2px 0 0"></h1>
          <div id="print-meta" class="mono" style="font-size:10px;color:#475569;margin-top:3px"></div>
        </div>
        <div id="print-verdict-stamp" class="audit-stamp mono" style="font-size:13px;padding:6px 12px"></div>
      </div>
      <div id="print-findings" style="font-size:11.5px;line-height:1.5"></div>
    </section>
    <!-- Command & Filter Bar (Option D) -->
    <div class="cmd-bar">
      <span class="pill mono" style="padding:2px 7px;color:var(--muted)">⌘K</span>
      <input id="search-input" class="cmd-input" type="text" placeholder="Search cases by ID, category, or oracle reason..." />
      <div id="filter-chips" style="display:flex;flex-wrap:wrap;gap:6px"></div>
    </div>

    <!-- ROW 1: Option D Bento (Hero Verdict + 5-Axis Radar + Category Waterfall) -->
    <section class="bento">
      <div class="card span-4" style="display:flex;flex-direction:column;justify-content:space-between">
        <div>
          <div class="kpi-label mono" style="text-transform:uppercase;letter-spacing:.06em">Replacement Verdict</div>
          <div style="display:flex;align-items:baseline;gap:10px;margin-top:8px">
            <span id="hero-to-rate" class="kpi-hero mono"></span>
            <span id="hero-delta" class="pill mono"></span>
          </div>
          <p id="hero-summary" style="color:var(--muted);margin:10px 0 0;font-size:12px"></p>
        </div>
        <div id="hero-kpis" class="kpi-grid mono"></div>
      </div>

      <div class="card span-4">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <h2>5-Axis Capability Fingerprint</h2>
          <div style="font-size:11px;display:flex;gap:10px">
            <span style="color:var(--muted)">● FROM</span>
            <span style="color:var(--primary);font-weight:600">● TO</span>
          </div>
        </div>
        <p class="sub">Normalized 0–100 profile across correctness, completion, speed, stability, and safety</p>
        <div id="chart-radar" style="display:flex;justify-content:center"></div>
      </div>

      <div class="card span-4">
        <h2>Category Accuracy Bridge</h2>
        <p class="sub">FROM → TO correctness contribution across workload categories</p>
        <div id="chart-waterfall"></div>
      </div>
    </section>

    <!-- ROW 2: Paired Transition Flow (Sankey) + Formal Acceptance Gate Ledger & Provenance -->
    <section class="bento">
      <div class="card span-5">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div>
            <h2>Paired Transition Flow (Sankey)</h2>
            <p class="sub">Click any ribbon to filter the Case-by-Case Evidence &amp; Diff table</p>
          </div>
          <button id="reset-sankey" class="chip" type="button">Show All</button>
        </div>
        <div id="chart-sankey"></div>
      </div>

      <div class="card span-7" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
        <div>
          <h2>Formal Acceptance Gate Ledger &amp; Provenance</h2>
          <p class="sub" style="margin-bottom:8px">Non-compensatory mandatory gates, advisory checks, and tamper-evident host/runtime digests</p>
          <div id="gate-ledger" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px"></div>
        </div>
        <div id="digest-bar" class="digest-bar mono"></div>
      </div>
    </section>

    <!-- ROW 2B: Planned vs. Graded Coverage Ledger (Full Width Table) -->
    <section id="coverage-card-wrap" class="bento" style="display:none">
      <div class="card span-12">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
          <div>
            <h2>Planned vs. Graded Coverage Ledger</h2>
            <p class="sub" style="margin-bottom:0">Per-category planned slots versus actually graded pairs (highlights required categories and shortfalls)</p>
          </div>
          <span id="coverage-summary-pill" class="pill mono" style="color:var(--fg)"></span>
        </div>
        <div style="overflow-x:auto;max-height:340px;overflow-y:auto;border:1px solid var(--border);border-radius:10px">
          <table style="width:100%;border-collapse:collapse;font-size:12px">
            <thead style="position:sticky;top:0;background:var(--surface-2);z-index:1">
              <tr class="mono" style="text-align:left;font-size:11px;color:var(--muted);border-bottom:1px solid var(--border)">
                <th style="padding:8px 10px">Category</th>
                <th style="padding:8px 10px;text-align:center">Role</th>
                <th style="padding:8px 10px;text-align:right">Cases (Graded / Planned)</th>
                <th style="padding:8px 10px;text-align:right">Pairs (Graded / Planned)</th>
                <th style="padding:8px 10px;text-align:right">Ungraded</th>
                <th style="padding:8px 10px;min-width:160px">Coverage</th>
                <th style="padding:8px 10px;text-align:center">Status</th>
              </tr>
            </thead>
            <tbody id="coverage-tbody"></tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- ROW 3: Interactive Provenance & Evidence Graph (Full Width) -->
    <section class="bento">
      <div class="card span-12">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div>
            <h2>Interactive Provenance &amp; Evidence Graph</h2>
            <p class="sub">Decision → Gates → Categories → Cases · Click any case node to jump to its diff</p>
          </div>
          <span class="pill mono" style="color:var(--muted)">SHA-256 Lineage</span>
        </div>
        <div id="chart-graph" style="overflow-x:auto"></div>
      </div>
    </section>

    <!-- ROW 4: Consolidated Case-by-Case Evidence, Inline Latency Dumbbell, Determinism & Response Diff -->
    <section class="bento">
      <div class="card span-12">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <div>
            <h2>Case-by-Case Evidence, Latency Dumbbell &amp; Response Diff</h2>
            <p class="sub" style="margin-bottom:0">Consolidated view: repeat determinism squares, inline FROM (●) → TO (●) latency dumbbell, and raw side-by-side response diff</p>
          </div>
          <span id="table-count" class="pill mono" style="color:var(--muted)"></span>
        </div>
        <div class="diff-layout">
          <div style="overflow-x:auto">
            <table>
              <thead>
                <tr>
                  <th>Case ID &amp; Category</th>
                  <th>FROM</th>
                  <th>TO</th>
                  <th>Latency Dumbbell (FROM → TO)</th>
                  <th>Transition</th>
                </tr>
              </thead>
              <tbody id="case-table-body"></tbody>
            </table>
          </div>
          <div id="diff-drawer" class="drawer"></div>
        </div>
      </div>
    </section>

    <!-- Print-Only Human Authority Sign-Off Block -->
    <section class="print-only audit-signoff">
      <div class="mono" style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">
        Human Accountable Authority Sign-Off (Required)
      </div>
      <div style="font-size:11px;color:#334155;margin-bottom:10px">
        Automated UACEE verdicts are advisory only. Final production transition approval remains a human decision.
      </div>
      <div id="print-digests" class="mono" style="font-size:10px;color:#475569;margin-bottom:12px"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;font-size:10.5px;padding-top:12px;border-top:1px solid #cbd5e1">
        <div><strong>Decision Owner:</strong> ____________________</div>
        <div><strong>Disposition:</strong> [ ] GO &nbsp; [ ] COND &nbsp; [ ] NO-GO</div>
        <div><strong>Date (UTC):</strong> ____________________</div>
      </div>
    </section>
  </main>

  <script id="uacee-report-data" type="application/json">${embeddedData}</script>
  <script>
    const REPORT = JSON.parse(document.getElementById('uacee-report-data').textContent);
    const { summary, attempts, from, to } = REPORT;

    // Group attempts by caseId
    const caseIds = [...new Set(attempts.map(a => a.caseId))];
    const CASES = caseIds.map(id => {
      const fRows = attempts.filter(a => a.caseId === id && a.armRole === 'from').sort((a,b) => a.repeat - b.repeat);
      const tRows = attempts.filter(a => a.caseId === id && a.armRole === 'to').sort((a,b) => a.repeat - b.repeat);
      const fPass = fRows.filter(r => r.verdict === 'PASS').length;
      const tPass = tRows.filter(r => r.verdict === 'PASS').length;
      const fUng = fRows.filter(r => r.verdict === 'UNGRADED').length;
      const tUng = tRows.filter(r => r.verdict === 'UNGRADED').length;
      const avg = arr => arr.length ? Math.round(arr.reduce((s, r) => s + r.elapsedMs, 0) / arr.length) : 0;

      let transition = 'BOTH_FAIL';
      if (fUng > 0 || tUng > 0) transition = 'UNGRADED';
      else if (fPass === fRows.length && tPass === tRows.length) transition = 'BOTH_PASS';
      else if (tPass > fPass) transition = 'IMPROVEMENT';
      else if (fPass > tPass) transition = 'REGRESSION';

      return {
        id,
        category: fRows[0]?.category || tRows[0]?.category || 'general',
        fromRows: fRows,
        toRows: tRows,
        fromPass: fPass,
        toPass: tPass,
        repeats: Math.max(fRows.length, tRows.length),
        fromAvgMs: avg(fRows),
        toAvgMs: avg(tRows),
        transition
      };
    });

    let activeFilter = 'ALL';
    let searchQuery = '';
    let selectedCaseId = CASES.find(c => c.transition === 'REGRESSION')?.id
      || CASES.find(c => c.transition === 'IMPROVEMENT')?.id
      || CASES[0]?.id || '';
    let selectedRepeat = 1;
    let telemetryMode = 'dumbbell';

    const tip = document.getElementById('tooltip');
    function showTip(evt, html) {
      tip.innerHTML = html;
      tip.style.opacity = '1';
      tip.style.left = Math.min(window.innerWidth - 290, evt.clientX + 14) + 'px';
      tip.style.top = Math.min(window.innerHeight - 120, evt.clientY + 14) + 'px';
    }
    function hideTip() { tip.style.opacity = '0'; }

    const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const pct = v => v === null || v === undefined ? 'N/A' : (v * 100).toFixed(1) + '%';

    // Theme toggle
    document.getElementById('theme-toggle').addEventListener('click', () => {
      const root = document.documentElement;
      root.setAttribute('data-theme', root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });

    // Export Audit PDF (switches to crisp light ink for print, restores theme after)
    document.getElementById('export-pdf').addEventListener('click', () => {
      if (window.self !== window.top) {
        const notice = document.getElementById('pdf-iframe-notice');
        if (notice) notice.style.display = 'flex';
        return;
      }
      const root = document.documentElement;
      const prevTheme = root.getAttribute('data-theme') || 'dark';
      const restore = () => {
        root.setAttribute('data-theme', prevTheme);
        window.removeEventListener('afterprint', restore);
      };
      window.addEventListener('afterprint', restore);
      root.setAttribute('data-theme', 'light');
      setTimeout(() => {
        window.print();
        setTimeout(restore, 1000);
      }, 60);
    });

    // Download Sealed JSON Report
    document.getElementById('download-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(REPORT, null, 2) + '\\n'], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'uacee-report-' + REPORT.planId + '-' + REPORT.runId.slice(0, 8) + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    // Populate Print-Only Consolidated Audit Brief
    document.getElementById('print-title').textContent = REPORT.title;
    document.getElementById('print-meta').textContent =
      'Run ' + REPORT.runId + ' · Mode: ' + REPORT.mode + ' · Completed: ' + REPORT.completedAt +
      ' · FROM: ' + from.model + ' → TO: ' + to.model;
    const pStamp = document.getElementById('print-verdict-stamp');
    pStamp.textContent = 'ADVISORY: ' + summary.decision;
    const pCol = summary.decision === 'GO' ? '#059669' : summary.decision === 'CONDITIONAL_GO' ? '#d97706' : '#dc2626';
    pStamp.style.color = pCol;
    pStamp.style.border = '2px solid ' + pCol;
    const regList = CASES.filter(c => c.transition === 'REGRESSION').map(c => c.id);
    const impList = CASES.filter(c => c.transition === 'IMPROVEMENT').map(c => c.id);
    document.getElementById('print-findings').innerHTML =
      '<div><strong>Outcome Summary:</strong> ' + esc(summary.decisionSummary) + '</div>' +
      '<div style="margin-top:4px"><strong>Correctness:</strong> FROM ' + pct(summary.from.correctnessRate) +
      ' (' + summary.from.passed + '/' + summary.from.graded + ') → TO ' + pct(summary.to.correctnessRate) +
      ' (' + summary.to.passed + '/' + summary.to.graded + '), McNemar p = ' +
      (summary.paired.mcnemarPValue !== null ? summary.paired.mcnemarPValue : 'N/A') +
      ' · <strong>p95 Latency:</strong> FROM ' + (summary.from.latencyMs.p95 ?? 'N/A') + ' ms → TO ' +
      (summary.to.latencyMs.p95 ?? 'N/A') + ' ms</div>' +
      '<div style="margin-top:4px"><strong>Regressions (' + summary.paired.regressions + '):</strong> ' +
      (regList.length ? esc(regList.join(', ')) : 'None') +
      ' · <strong>Improvements (' + summary.paired.improvements + '):</strong> ' +
      (impList.length ? esc(impList.join(', ')) : 'None') + '</div>';
    function formatArmRuntime(p) {
      if (!p) return 'Not captured';
      const parts = [];
      if (p.runtimeName) parts.push(p.runtimeName + (p.runtimeVersion ? ' ' + p.runtimeVersion : ''));
      if (p.modelFormat) parts.push(p.modelFormat);
      if (p.parameterSize) parts.push(p.parameterSize);
      if (p.quantization) parts.push(p.quantization);
      if (p.loadedContextLength) parts.push('ctx ' + p.loadedContextLength);
      if (p.modelReturned && p.modelReturned !== p.modelRequested) parts.push('resolved: ' + p.modelReturned);
      if (p.systemFingerprint) parts.push('fp: ' + p.systemFingerprint);
      return parts.length ? parts.join(' · ') : p.provider;
    }
    function formatHostEnv(h) {
      if (!h) return '';
      const osLabel = h.platform === 'darwin' && h.osVersion ? 'macOS ' + h.osVersion : h.platform + ' ' + h.osRelease;
      return [osLabel, h.cpuModel, h.totalMemoryGb + ' GB', 'Node ' + h.nodeVersion, h.uaceeGitSha ? 'git ' + h.uaceeGitSha : '']
        .filter(Boolean).join(' · ');
    }
    const provLine = REPORT.provenance
      ? ' | Host: ' + formatHostEnv(REPORT.provenance.host) +
        ' | FROM runtime: ' + formatArmRuntime(REPORT.provenance.from) +
        ' | TO runtime: ' + formatArmRuntime(REPORT.provenance.to)
      : '';
    const reusedLine = REPORT.reusedFrom
      ? ' | REUSED FROM BASELINE: run ' + REPORT.reusedFrom.sourceRunId.slice(0, 8) + ' (' + REPORT.reusedFrom.sourceCompletedAt + ')'
      : '';
    document.getElementById('print-digests').textContent =
      'planDigest: ' + REPORT.planDigest + ' | evidenceDigest: ' + REPORT.evidenceDigest + provLine + reusedLine;

    // Cmd+K focuses search
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('search-input').focus();
      }
    });

    // Header & Hero
    document.getElementById('hdr-title').textContent = REPORT.title;
    document.getElementById('hdr-sub').textContent =
      from.label + ' (' + from.model + ') → ' + to.label + ' (' + to.model + ') · ' + REPORT.mode + ' · Run ' + REPORT.runId.slice(0, 8);

    const vPill = document.getElementById('hdr-verdict');
    vPill.textContent = 'ADVISORY: ' + summary.decision;
    vPill.classList.add(
      summary.decision === 'GO' ? 'pill-go' :
      summary.decision === 'CONDITIONAL_GO' ? 'pill-cond' : 'pill-nogo'
    );

    document.getElementById('hero-to-rate').textContent = pct(summary.to.correctnessRate);
    document.getElementById('hero-to-rate').style.color =
      summary.decision === 'GO' ? 'var(--success)' : summary.decision === 'NO_GO' ? 'var(--error)' : 'var(--warning)';

    const deltaEl = document.getElementById('hero-delta');
    const d = summary.paired.correctnessDelta;
    deltaEl.textContent = d === null ? 'Δ N/A' : (d >= 0 ? '+' : '') + (d * 100).toFixed(1) + ' pp vs FROM';
    deltaEl.classList.add(d !== null && d >= 0 ? 'pill-go' : 'pill-nogo');
    document.getElementById('hero-summary').textContent = summary.decisionSummary;

    const ci90 = summary.paired.correctnessDeltaCi90;
    const ci90Txt = ci90 ? '[' + (ci90.low * 100).toFixed(1) + ', ' + (ci90.high * 100).toFixed(1) + ']pp' : 'N/A';
    const repTxt = summary.to.repeatabilityRate !== null ? (summary.to.repeatabilityRate * 100).toFixed(0) + '%' : 'r=1';
    const pLabel = summary.paired.inferenceMode === 'clustered' ? 'Clustered p' : 'McNemar p';
    const pValTxt = summary.paired.mcnemarPValue !== null
      ? (summary.paired.inferenceMode === 'clustered' && summary.paired.designEffect !== null
          ? Number(summary.paired.mcnemarPValue).toFixed(4) + ' (DEFF ' + summary.paired.designEffect + ')'
          : String(summary.paired.mcnemarPValue))
      : 'N/A';
    const covTxt = summary.coverage
      ? summary.coverage.gradedPairs + '/' + summary.coverage.plannedPairs + ' (' + pct(summary.coverage.gradedCoverageRate) + ')'
      : summary.paired.gradedPairs + '/' + summary.paired.totalPairs;
    document.getElementById('hero-kpis').innerHTML = [
      ['FROM Pass', pct(summary.from.correctnessRate)],
      ['Reg / Imp', '-' + summary.paired.regressions + ' / +' + summary.paired.improvements],
      [pLabel, pValTxt],
      ['TOST 90% CI', ci90Txt],
      ['Coverage', covTxt],
      ['TO p95', summary.to.latencyMs.p95 !== null ? summary.to.latencyMs.p95 + ' ms' : 'N/A'],
      ['Repeatability', repTxt]
    ].map(([k, v]) => '<div><div class="kpi-label">' + k + '</div><div class="kpi-val">' + v + '</div></div>').join('');

    // Filter Chips
    function renderChips() {
      const counts = {
        ALL: CASES.length,
        REGRESSION: CASES.filter(c => c.transition === 'REGRESSION').length,
        IMPROVEMENT: CASES.filter(c => c.transition === 'IMPROVEMENT').length,
        BOTH_PASS: CASES.filter(c => c.transition === 'BOTH_PASS').length,
        UNGRADED: CASES.filter(c => c.transition === 'UNGRADED').length
      };
      const defs = [
        ['ALL', 'All (' + counts.ALL + ')'],
        ['REGRESSION', 'Regressions (' + counts.REGRESSION + ')'],
        ['IMPROVEMENT', 'Improvements (' + counts.IMPROVEMENT + ')'],
        ['BOTH_PASS', 'Both Pass (' + counts.BOTH_PASS + ')'],
        ['UNGRADED', 'Ungraded (' + counts.UNGRADED + ')']
      ];
      const box = document.getElementById('filter-chips');
      box.innerHTML = defs.map(([id, label]) =>
        '<button type="button" data-f="' + id + '" class="chip ' + (activeFilter === id ? 'active' : '') + '">' + label + '</button>'
      ).join('');
      box.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('click', () => { activeFilter = btn.dataset.f; renderChips(); renderTable(); });
      });
    }

    document.getElementById('search-input').addEventListener('input', e => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderTable();
    });

    // 5-Axis Capability Radar (Option D)
    function renderRadar() {
      const maxLat = Math.max(summary.from.latencyMs.p95 || 1, summary.to.latencyMs.p95 || 1, 1);
      const speedScore = p95 => p95 === null ? 0 : Math.max(0.15, Math.min(1, 1 - (p95 / (maxLat * 1.4))));
      const consistency = role => {
        if (!CASES.length) return 0;
        const stable = CASES.filter(c => {
          const rows = role === 'from' ? c.fromRows : c.toRows;
          return rows.length > 0 && rows.every(r => r.verdict === rows[0].verdict);
        }).length;
        return stable / CASES.length;
      };
      const noRegScore = summary.paired.gradedPairs > 0
        ? Math.max(0, 1 - summary.paired.regressions / summary.paired.gradedPairs) : 0;

      const axes = ['Correctness', 'Completion', 'Speed', 'Stability', 'No-Regress'];
      const fVals = [summary.from.correctnessRate ?? 0, summary.from.completionRate, speedScore(summary.from.latencyMs.p95), consistency('from'), 1];
      const tVals = [summary.to.correctnessRate ?? 0, summary.to.completionRate, speedScore(summary.to.latencyMs.p95), consistency('to'), noRegScore];

      const cx = 140, cy = 112, R = 74;
      const pt = (i, v) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
        return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v];
      };
      const rings = [0.25, 0.5, 0.75, 1].map(r =>
        '<polygon points="' + axes.map((_, i) => pt(i, r).join(',')).join(' ') + '" fill="none" stroke="var(--border)" />'
      ).join('');
      const spokes = axes.map((lbl, i) => {
        const [x, y] = pt(i, 1), [lx, ly] = pt(i, 1.25);
        return '<line x1="' + cx + '" y1="' + cy + '" x2="' + x + '" y2="' + y + '" stroke="var(--border)" />' +
          '<text x="' + lx + '" y="' + (ly + 3) + '" text-anchor="middle" fill="var(--muted)" font-size="9.5">' + lbl + '</text>';
      }).join('');
      const poly = (vals, col) =>
        '<polygon points="' + vals.map((v, i) => pt(i, v).join(',')).join(' ') + '" fill="' + col + '" fill-opacity="0.2" stroke="' + col + '" stroke-width="2" />';

      document.getElementById('chart-radar').innerHTML =
        '<svg viewBox="0 0 280 226" style="width:100%;max-width:280px;height:auto">' + rings + spokes +
        poly(fVals, 'var(--muted)') + poly(tVals, 'var(--primary)') + '</svg>';
    }

    // Category Accuracy Bridge — Native HTML Paired Bars (crisp 12px typography, zero SVG downscaling)
    function renderWaterfall() {
      const rawCats = summary.paired.byCategory;
      let cats = rawCats;
      if (rawCats.length > 8 && rawCats.some(c => c.category.includes(' :: '))) {
        const grp = new Map();
        rawCats.forEach(c => {
          const pillar = c.category.split(' :: ')[0];
          const cur = grp.get(pillar) || { category: pillar, pairs: 0, fromPassed: 0, toPassed: 0 };
          cur.pairs += c.pairs;
          cur.fromPassed += c.fromPassed;
          cur.toPassed += c.toPassed;
          grp.set(pillar, cur);
        });
        cats = [...grp.values()];
      }
      const rowsHtml = cats.map(c => {
        const denom = Math.max(1, c.pairs);
        const fPct = Math.round((c.fromPassed / denom) * 100);
        const tPct = Math.round((c.toPassed / denom) * 100);
        const delta = tPct - fPct;
        const tCol = delta > 0 ? 'var(--success)' : delta < 0 ? 'var(--error)' : 'var(--primary)';
        const deltaTxt = (delta >= 0 ? '+' : '') + delta + 'pp';
        return '<div style="margin-bottom:9px" title="' + esc(c.category + ': FROM ' + c.fromPassed + '/' + denom + ' → TO ' + c.toPassed + '/' + denom) + '">' +
          '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:3px">' +
            '<span style="font-size:12px;font-weight:600;color:var(--fg)">' + esc(c.category) + '</span>' +
            '<span class="mono" style="font-size:11.5px;white-space:nowrap">' +
              '<span style="color:var(--muted)">' + fPct + '% → ' + tPct + '%</span> ' +
              '<strong style="color:' + tCol + '">' + deltaTxt + '</strong>' +
            '</span>' +
          '</div>' +
          '<div style="display:flex;flex-direction:column;gap:3px">' +
            '<div style="height:6px;border-radius:4px;background:var(--surface-2);overflow:hidden"><div style="height:100%;width:' + fPct + '%;background:var(--muted);opacity:0.7;border-radius:4px"></div></div>' +
            '<div style="height:8px;border-radius:4px;background:var(--surface-2);overflow:hidden"><div style="height:100%;width:' + tPct + '%;background:' + tCol + ';border-radius:4px"></div></div>' +
          '</div>' +
        '</div>';
      }).join('');
      document.getElementById('chart-waterfall').innerHTML =
        '<div style="display:flex;gap:12px;font-size:11px;color:var(--muted);margin-bottom:8px" class="mono">' +
          '<span>■ FROM (top)</span><span style="color:var(--fg)">■ TO (bottom)</span>' +
        '</div>' + rowsHtml;
    }

    // Paired Flow Sankey (Option A)
    function renderSankey() {
      const p = summary.paired;
      const total = Math.max(1, p.totalPairs);
      const H = 165;
      const yTop = 32;
      const hBP = (p.bothPass / total) * H;
      const hReg = (p.regressions / total) * H;
      const hImp = (p.improvements / total) * H;
      const hBF = (p.bothFail / total) * H;
      const hUng = (p.ungradedPairs / total) * H;

      const ribbons = [
        { id: 'BOTH_PASS', count: p.bothPass, yL: yTop, yR: yTop, h: hBP, col: 'var(--success)', label: p.bothPass + ' Both Pass' },
        { id: 'REGRESSION', count: p.regressions, yL: yTop + hBP, yR: yTop + hBP + hImp, h: hReg, col: 'var(--error)', label: p.regressions + ' Regressions' },
        { id: 'IMPROVEMENT', count: p.improvements, yL: yTop + hBP + hReg, yR: yTop + hBP, h: hImp, col: 'var(--primary)', label: '+' + p.improvements + ' Improvements' },
        { id: 'BOTH_FAIL', count: p.bothFail, yL: yTop + hBP + hReg + hImp, yR: yTop + hBP + hImp + hReg, h: hBF, col: 'var(--muted)', label: p.bothFail + ' Both Fail' },
        { id: 'UNGRADED', count: p.ungradedPairs, yL: yTop + H - hUng, yR: yTop + H - hUng, h: hUng, col: 'var(--warning)', label: p.ungradedPairs + ' Ungraded' }
      ].filter(r => r.count > 0);

      const paths = ribbons.map(r => {
        const hh = Math.max(16, r.h);
        const midY = (r.yL + r.yR) / 2 + hh / 2;
        return '<path data-flow="' + r.id + '" class="svg-hit" d="M 86,' + r.yL + ' C 210,' + r.yL + ' 240,' + r.yR + ' 364,' + r.yR +
          ' L 364,' + (r.yR + hh) + ' C 240,' + (r.yR + hh) + ' 210,' + (r.yL + hh) + ' 86,' + (r.yL + hh) + ' Z" fill="' + r.col + '" fill-opacity="0.22" stroke="' + r.col + '" stroke-width="1" />' +
          '<text x="225" y="' + (midY + 4) + '" text-anchor="middle" fill="var(--fg)" font-size="11" font-weight="600" pointer-events="none">' + r.label + '</text>';
      }).join('');

      const el = document.getElementById('chart-sankey');
      el.innerHTML = '<svg viewBox="0 0 450 225" style="width:100%;height:auto">' +
        '<text x="16" y="18" fill="var(--muted)" font-size="10.5" font-weight="600">FROM (' + summary.from.passed + '/' + summary.from.scheduled + ')</text>' +
        '<text x="434" y="18" text-anchor="end" fill="var(--muted)" font-size="10.5" font-weight="600">TO (' + summary.to.passed + '/' + summary.to.scheduled + ')</text>' +
        '<rect x="16" y="' + yTop + '" width="64" height="' + H + '" rx="6" fill="var(--surface-2)" stroke="var(--border)" />' +
        '<rect x="370" y="' + yTop + '" width="64" height="' + H + '" rx="6" fill="var(--surface-2)" stroke="var(--border)" />' +
        paths + '</svg>';

      el.querySelectorAll('[data-flow]').forEach(pEl => {
        pEl.addEventListener('click', () => {
          activeFilter = pEl.dataset.flow;
          renderChips();
          renderTable();
        });
      });
    }
    document.getElementById('reset-sankey').addEventListener('click', () => { activeFilter = 'ALL'; renderChips(); renderTable(); });

    // Interactive Provenance & Evidence Graph (Option C)
    function renderGraph() {
      const gates = summary.gates.slice(0, 4);
      const cats = summary.paired.byCategory.slice(0, 5);
      const leafCases = CASES.slice(0, 8);
      const H = Math.max(250, leafCases.length * 32 + 30);

      const spread = (arr, x) => arr.map((item, i) => ({
        item, x, y: (H / (arr.length + 1)) * (i + 1)
      }));

      const root = { id: 'ROOT', x: 58, y: H / 2, label: summary.decision, sub: 'Verdict', col: summary.decision === 'GO' ? 'var(--success)' : summary.decision === 'NO_GO' ? 'var(--error)' : 'var(--warning)' };
      const gateCol = item => {
        const st = item.status || (item.passed ? 'PASS' : 'FAIL');
        return st === 'PASS' ? 'var(--success)' : st === 'INCONCLUSIVE' ? 'var(--warning)' : 'var(--error)';
      };
      const gNodes = spread(gates, 200).map((g, i) => ({ id: 'G' + i, x: g.x, y: g.y, label: g.item.label.slice(0, 16), sub: g.item.actual, col: gateCol(g.item) }));
      const cNodes = spread(cats, 365).map((c, i) => ({ id: 'C:' + c.item.category, x: c.x, y: c.y, label: c.item.category, sub: c.item.toPassed + '/' + c.item.pairs, col: 'var(--c' + ((i % 4) + 1) + ')' }));
      const kNodes = spread(leafCases, 545).map(k => ({
        id: k.item.id, x: k.x, y: k.y, category: k.item.category, label: k.item.id.slice(0, 16), sub: k.item.transition.replace('_', ' '),
        col: k.item.transition === 'REGRESSION' ? 'var(--error)' : k.item.transition === 'IMPROVEMENT' ? 'var(--primary)' : k.item.transition === 'BOTH_PASS' ? 'var(--success)' : 'var(--warning)'
      }));

      const link = (a, b, hi) => {
        const mx = (a.x + b.x) / 2;
        return '<path d="M ' + a.x + ',' + a.y + ' C ' + mx + ',' + a.y + ' ' + mx + ',' + b.y + ' ' + b.x + ',' + b.y +
          '" fill="none" stroke="' + (hi ? 'var(--primary)' : 'var(--border)') + '" stroke-width="' + (hi ? 2.4 : 1.3) + '" opacity="' + (hi ? 1 : 0.7) + '" />';
      };

      const selCase = CASES.find(c => c.id === selectedCaseId);
      const selCatId = selCase ? 'C:' + selCase.category : '';

      let edgesSvg = '';
      gNodes.forEach(g => { edgesSvg += link(root, g, true); });
      cNodes.forEach((c, idx) => {
        const parentG = gNodes[idx % Math.max(1, gNodes.length)] || root;
        edgesSvg += link(parentG, c, c.id === selCatId);
      });
      kNodes.forEach(k => {
        const parentC = cNodes.find(c => c.id === 'C:' + k.category) || cNodes[0] || root;
        edgesSvg += link(parentC, k, k.id === selectedCaseId);
      });

      const drawNode = (n, r, clickable) => {
        const active = n.id === selectedCaseId;
        return '<g ' + (clickable ? 'data-case="' + esc(n.id) + '" class="svg-hit"' : '') + '>' +
          '<circle cx="' + n.x + '" cy="' + n.y + '" r="' + r + '" fill="' + n.col + '" fill-opacity="' + (active ? 1 : 0.22) + '" stroke="' + n.col + '" stroke-width="' + (active ? 2.5 : 1.5) + '" />' +
          '<text x="' + (n.x + r + 7) + '" y="' + (n.y + 3) + '" fill="var(--fg)" font-size="10" font-weight="600">' + esc(n.label) + '</text>' +
          '</g>';
      };

      const el = document.getElementById('chart-graph');
      el.innerHTML = '<svg viewBox="0 0 680 ' + H + '" style="width:100%;min-width:560px;height:auto">' +
        edgesSvg +
        drawNode(root, 16, false) +
        gNodes.map(n => drawNode(n, 9, false)).join('') +
        cNodes.map(n => drawNode(n, 9, false)).join('') +
        kNodes.map(n => drawNode(n, 8, true)).join('') +
        '</svg>';

      el.querySelectorAll('g[data-case]').forEach(g => {
        g.addEventListener('click', () => {
          selectedCaseId = g.dataset.case;
          selectedRepeat = 1;
          renderGraph();
          renderTable();
          renderDiffDrawer();
        });
      });
    }

    // Formal Gate Ledger (Option F) + Planned-vs-Graded Coverage Table
    function renderGates() {
      document.getElementById('gate-ledger').innerHTML = summary.gates.map(g => {
        const st = g.status || (g.passed ? 'PASS' : 'FAIL');
        const col = st === 'PASS' ? 'var(--success)' : st === 'INCONCLUSIVE' ? 'var(--warning)' : g.severity === 'MANDATORY' ? 'var(--error)' : 'var(--warning)';
        return '<div class="gate-row" style="border:1px solid var(--border);border-radius:8px;padding:8px 10px;background:var(--bg)">' +
          '<div><div style="font-weight:600">' + esc(g.label) + '</div>' +
          '<div class="mono" style="font-size:11px;color:var(--muted)">Actual: ' + esc(g.actual) + ' · Threshold: ' + esc(g.threshold) + '</div></div>' +
          '<span class="audit-stamp mono" style="color:' + col + ';border:1.5px solid ' + col + '">' + st + '</span>' +
          '</div>';
      }).join('');
      const cov = summary.coverage;
      const covWrap = document.getElementById('coverage-card-wrap');
      if (cov && cov.byCategory && cov.byCategory.length && covWrap) {
        covWrap.style.display = 'grid';
        document.getElementById('coverage-summary-pill').textContent =
          'PLANNED VS GRADED COVERAGE: ' + cov.gradedPairs + '/' + cov.plannedPairs + ' pairs (' + pct(cov.gradedCoverageRate) + ') · ' +
          cov.gradedCases + '/' + cov.plannedCases + ' cases · r=' + cov.repetitions + ' · target ≥ ' + pct(cov.minCategoryGradedRate);
        document.getElementById('coverage-tbody').innerHTML = cov.byCategory.map((c, idx) => {
          const pctNum = Math.round(c.gradedCoverageRate * 1000) / 10;
          const barCol = c.meetsThreshold ? 'var(--success)' : c.required ? 'var(--warning)' : 'var(--muted)';
          const stLabel = c.meetsThreshold ? 'MET' : c.required ? 'SHORT' : 'BELOW';
          const stBg = c.meetsThreshold ? 'rgba(16,185,129,0.14)' : c.required ? 'rgba(245,158,11,0.16)' : 'var(--surface-2)';
          const rowBg = idx % 2 === 1 ? 'background:var(--surface-2)' : '';
          const roleCell = c.required
            ? '<span class="pill mono" style="padding:1px 6px;font-size:10px;color:var(--warning);border-color:var(--warning)">REQUIRED</span>'
            : '<span class="mono" style="font-size:10.5px;color:var(--muted)">Standard</span>';
          return '<tr style="border-bottom:1px solid var(--border);' + rowBg + '">' +
            '<td style="padding:7px 10px;font-weight:500">' + esc(c.category) + '</td>' +
            '<td style="padding:7px 10px;text-align:center">' + roleCell + '</td>' +
            '<td class="mono" style="padding:7px 10px;text-align:right">' + c.gradedCases + ' / ' + c.plannedCases + '</td>' +
            '<td class="mono" style="padding:7px 10px;text-align:right">' + c.gradedPairs + ' / ' + c.plannedPairs + '</td>' +
            '<td class="mono" style="padding:7px 10px;text-align:right;color:' + (c.ungradedPairs > 0 ? 'var(--warning)' : 'var(--muted)') + '">' + c.ungradedPairs + '</td>' +
            '<td style="padding:7px 10px">' +
              '<div style="display:flex;align-items:center;gap:8px">' +
                '<div style="flex:1;height:7px;border-radius:4px;background:var(--border);overflow:hidden">' +
                  '<div style="height:100%;width:' + Math.min(100, pctNum) + '%;background:' + barCol + ';border-radius:4px"></div>' +
                '</div>' +
                '<span class="mono" style="font-size:11px;min-width:44px;text-align:right;color:' + barCol + '">' + pct(c.gradedCoverageRate) + '</span>' +
              '</div>' +
            '</td>' +
            '<td style="padding:7px 10px;text-align:center">' +
              '<span class="mono" style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;color:' + barCol + ';background:' + stBg + '">' + stLabel + '</span>' +
            '</td>' +
          '</tr>';
        }).join('');
      }
      const provHtml = REPORT.provenance
        ? '<div style="width:100%;margin-top:6px;padding-top:6px;border-top:1px dashed var(--border);display:flex;flex-direction:column;gap:2px;font-size:10.5px;color:var(--muted)">' +
          '<div><strong>Host:</strong> ' + esc(formatHostEnv(REPORT.provenance.host)) + '</div>' +
          '<div><strong>FROM runtime:</strong> ' + esc(formatArmRuntime(REPORT.provenance.from)) + '</div>' +
          '<div><strong>TO runtime:</strong> ' + esc(formatArmRuntime(REPORT.provenance.to)) + '</div>' +
          '</div>'
        : '';
      const reusedHtml = REPORT.reusedFrom
        ? '<div style="width:100%;margin-top:6px;padding:6px 8px;border-radius:6px;border:1px solid var(--warning);background:rgba(245,158,11,0.12);font-size:10.5px;color:var(--warning)">' +
          '<strong>REUSED BASELINE:</strong> FROM arm (' + esc(REPORT.reusedFrom.sourceModel) + ') reused from SHA-256-verified run ' +
          esc(REPORT.reusedFrom.sourceRunId.slice(0, 12)) + ' @ ' + esc(REPORT.reusedFrom.sourceCompletedAt) + '</div>'
        : '';
      document.getElementById('digest-bar').innerHTML =
        '<span>planDigest: ' + esc(REPORT.planDigest.slice(0, 26)) + '…</span>' +
        '<span>evidenceDigest: ' + esc(REPORT.evidenceDigest.slice(0, 26)) + '…</span>' + provHtml + reusedHtml;
    }

    // Consolidated Case-by-Case Evidence, Inline Latency Dumbbell, Repeat Determinism & Response Diff
    function renderTable() {
      const filtered = CASES.filter(c => {
        if (activeFilter !== 'ALL' && c.transition !== activeFilter) return false;
        if (!searchQuery) return true;
        return c.id.toLowerCase().includes(searchQuery) || c.category.toLowerCase().includes(searchQuery) ||
          c.fromRows.some(r => r.reason.toLowerCase().includes(searchQuery)) ||
          c.toRows.some(r => r.reason.toLowerCase().includes(searchQuery));
      });
      document.getElementById('table-count').textContent = filtered.length + ' of ' + CASES.length + ' cases';

      const maxMs = Math.max(...CASES.map(c => Math.max(c.fromAvgMs, c.toAvgMs)), 100);
      const badgeFor = t => {
        if (t === 'REGRESSION') return '<span class="pill pill-nogo">Regression</span>';
        if (t === 'IMPROVEMENT') return '<span class="pill pill-primary">Improved</span>';
        if (t === 'BOTH_PASS') return '<span class="pill pill-go">Both Pass</span>';
        if (t === 'UNGRADED') return '<span class="pill pill-cond">Ungraded</span>';
        return '<span class="pill">Both Fail</span>';
      };
      const repeatSquares = rows => rows.map(r => {
        const col = r.verdict === 'PASS' ? 'var(--success)' : r.verdict === 'FAIL' ? 'var(--error)' : 'var(--warning)';
        return '<span title="r' + r.repeat + ': ' + esc(r.verdict) + '" style="display:inline-block;width:9px;height:9px;border-radius:2px;background:' + col + ';margin-right:2px;vertical-align:middle"></span>';
      }).join('');

      const tbody = document.getElementById('case-table-body');
      tbody.innerHTML = filtered.map(c => {
        const diffMs = c.toAvgMs - c.fromAvgMs;
        const sel = c.id === selectedCaseId ? 'selected' : '';
        const xF = 6 + (c.fromAvgMs / (maxMs * 1.05)) * 116;
        const xT = 6 + (c.toAvgMs / (maxMs * 1.05)) * 116;
        const lineCol = diffMs <= 0 ? 'var(--success)' : 'var(--warning)';
        const miniDumbbell =
          '<svg viewBox="0 0 130 16" style="width:128px;height:16px;display:block">' +
            '<line x1="6" y1="8" x2="124" y2="8" stroke="var(--border)" stroke-width="1" />' +
            '<line x1="' + xF.toFixed(1) + '" y1="8" x2="' + xT.toFixed(1) + '" y2="8" stroke="' + lineCol + '" stroke-width="2.2" />' +
            '<circle cx="' + xF.toFixed(1) + '" cy="8" r="3.5" fill="var(--muted)" />' +
            '<circle cx="' + xT.toFixed(1) + '" cy="8" r="4" fill="var(--primary)" />' +
          '</svg>' +
          '<div class="mono" style="font-size:10px;color:' + lineCol + '">' + (diffMs <= 0 ? diffMs : '+' + diffMs) + ' ms <span style="color:var(--muted)">(' + c.fromAvgMs + '→' + c.toAvgMs + ')</span></div>';
        return '<tr data-case="' + esc(c.id) + '" class="' + sel + '">' +
          '<td><div class="mono" style="font-weight:600">' + esc(c.id) + '</div><div style="font-size:10.5px;color:var(--muted)">' + esc(c.category) + '</div></td>' +
          '<td class="mono" style="white-space:nowrap">' + repeatSquares(c.fromRows) + ' <span style="color:' + (c.fromPass === c.repeats ? 'var(--success)' : 'var(--error)') + '">' + c.fromPass + '/' + c.repeats + '</span></td>' +
          '<td class="mono" style="white-space:nowrap">' + repeatSquares(c.toRows) + ' <span style="color:' + (c.toPass === c.repeats ? 'var(--success)' : 'var(--error)') + '">' + c.toPass + '/' + c.repeats + '</span></td>' +
          '<td style="min-width:136px">' + miniDumbbell + '</td>' +
          '<td>' + badgeFor(c.transition) + '</td></tr>';
      }).join('');

      tbody.querySelectorAll('tr').forEach(tr => {
        tr.addEventListener('click', () => {
          selectedCaseId = tr.dataset.case;
          selectedRepeat = 1;
          renderGraph();
          renderTable();
          renderDiffDrawer();
        });
      });
    }

    function renderDiffDrawer() {
      const c = CASES.find(x => x.id === selectedCaseId) || CASES[0];
      const drawer = document.getElementById('diff-drawer');
      if (!c) { drawer.innerHTML = '<div style="color:var(--muted)">No cases recorded.</div>'; return; }

      const fRow = c.fromRows.find(r => r.repeat === selectedRepeat) || c.fromRows[0];
      const tRow = c.toRows.find(r => r.repeat === selectedRepeat) || c.toRows[0];
      const repButtons = Array.from({ length: c.repeats }, (_, i) => i + 1)
        .map(r => '<button type="button" data-rep="' + r + '" class="chip ' + (r === selectedRepeat ? 'active' : '') + '">r' + r + '</button>')
        .join('');

      drawer.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<div><span class="mono" style="font-size:14px;font-weight:700">' + esc(c.id) + '</span> ' +
          '<span class="pill pill-primary" style="margin-left:6px">' + esc(c.category) + '</span></div>' +
          '<div style="display:flex;gap:4px">' + repButtons + '</div>' +
        '</div>' +
        '<div class="mono" style="font-size:11px;color:var(--muted)">Lineage: ' + esc(summary.decision) + ' ← ' + esc(c.category) + ' ← ' + esc(c.id) + ' (repeat ' + selectedRepeat + ')</div>' +
        '<div class="split-2">' +
          '<div>' +
            '<div class="mono" style="font-weight:600;margin-bottom:4px;color:' + (fRow?.verdict === 'PASS' ? 'var(--success)' : 'var(--error)') + '">FROM · ' + esc(fRow?.verdict || 'N/A') + ' (' + (fRow?.elapsedMs ?? 0) + ' ms)</div>' +
            '<div style="font-size:11px;color:var(--muted);margin-bottom:6px">' + esc(fRow?.reason || '') + (fRow?.details ? ' — ' + esc(fRow.details) : '') + '</div>' +
            '<pre class="code-box mono">' + esc(fRow?.rawText ?? '[No response]') + '</pre>' +
          '</div>' +
          '<div>' +
            '<div class="mono" style="font-weight:600;margin-bottom:4px;color:' + (tRow?.verdict === 'PASS' ? 'var(--success)' : 'var(--error)') + '">TO · ' + esc(tRow?.verdict || 'N/A') + ' (' + (tRow?.elapsedMs ?? 0) + ' ms)</div>' +
            '<div style="font-size:11px;color:var(--muted);margin-bottom:6px">' + esc(tRow?.reason || '') + (tRow?.details ? ' — ' + esc(tRow.details) : '') + '</div>' +
            '<pre class="code-box mono">' + esc(tRow?.rawText ?? '[No response]') + '</pre>' +
          '</div>' +
        '</div>';

      drawer.querySelectorAll('button[data-rep]').forEach(b => {
        b.addEventListener('click', () => { selectedRepeat = Number(b.dataset.rep); renderDiffDrawer(); });
      });
    }

    renderChips();
    renderRadar();
    renderWaterfall();
    renderSankey();
    renderGraph();
    renderGates();
    renderTable();
    renderDiffDrawer();
  </script>
</body>
</html>
`;
}
