import { compareRuns } from "./compare";
import type { Finding, Project, Run } from "./types";

export const STANDARDS = [
  ["Page load time", "Under 3 s is good, over 3 s = medium, over 5 s = high (common web performance guidance)."],
  ["HTTP status", "Pages and resources must return 2xx/3xx. 4xx = broken, 5xx = server fault (critical)."],
  ["Failed resources", "No failed network requests (images, scripts, API calls) while a page loads."],
  ["JavaScript console", "No uncaught exceptions or console errors on page load."],
  ["API / step response time", "p95 under 2 s is acceptable, over 2 s = medium, over 5 s = high."],
  ["Error rate under load", "Below the configured threshold (default 1%). Over 5% = critical."],
  ["Authentication", "Every configured user must be able to log in."],
] as const;

let n = 0;
const F = (f: Omit<Finding, "id">): Finding => ({ id: `B-${String(++n).padStart(3, "0")}`, ...f });
const order = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;
const path = (u: string) => { try { const x = new URL(u); return x.pathname + x.search; } catch { return u; } };

export function buildFindings(project: Project, run: Run | null, prev: Run | null = null): Finding[] {
  n = 0;
  const out: Finding[] = [];
  const d = project.discovery;

  if (project.credentials.length && d.status === "done" && d.loginOk === false)
    out.push(F({ severity: "high", category: "Authentication", title: "Login could not be completed", where: project.loginUrl || project.baseUrl,
      detail: "The crawler could not log in with the first credential, so only public pages were checked.", standard: "Every configured user must be able to log in." }));
  for (const s of run?.sessions ?? [])
    if (!s.loggedIn) out.push(F({ severity: "high", category: "Authentication", title: `Login failed for user "${s.label}"`, where: project.loginUrl || project.baseUrl,
      detail: "This user was not used in the load test.", standard: "Every configured user must be able to log in." }));

  const grouped = new Map<string, { severity: Finding["severity"]; category: Finding["category"]; title: string; detail: string; standard: string; pages: string[] }>();
  const group = (x: { severity: Finding["severity"]; category: Finding["category"]; title: string; detail: string; standard: string; page: string }) => {
    const k = `${x.category}|${x.title}|${x.detail}`;
    const g = grouped.get(k);
    if (g) { if (!g.pages.includes(x.page)) g.pages.push(x.page); } else grouped.set(k, { ...x, pages: [x.page] });
  };
  for (const p of d.pages) {
    if (p.status === 0 || p.status >= 500)
      out.push(F({ severity: "critical", category: "Availability", title: p.status ? `Page returns HTTP ${p.status}` : "Page did not load", where: p.url, detail: "Server error or no response while opening the page.", standard: "Pages must return 2xx/3xx." }));
    else if (p.status >= 400)
      out.push(F({ severity: "high", category: "Availability", title: `Page not available (HTTP ${p.status})`, where: p.url, detail: "Link found on the site leads to an error page.", standard: "Pages must return 2xx/3xx." }));
    if (p.loadMs > 5000) out.push(F({ severity: "high", category: "Performance", title: `Slow page: ${p.loadMs} ms`, where: p.url, detail: "Page took more than 5 s to load (single user, no load).", standard: "Page load under 3 s." }));
    else if (p.loadMs > 3000) out.push(F({ severity: "medium", category: "Performance", title: `Slow page: ${p.loadMs} ms`, where: p.url, detail: "Page took more than 3 s to load (single user, no load).", standard: "Page load under 3 s." }));
    for (const f of p.failedRequests) {
      const important = /\.(js|mjs|json)(\?|$)|\/api\//i.test(f.url); // scripts and API calls matter more than images/fonts/css
      const sev: Finding["severity"] = f.status >= 500 ? "critical" : important && (f.status === 0 || f.status >= 400) ? "high" : "medium";
      group({ severity: sev, category: "Functional",
        title: f.status ? `${f.method} ${path(f.url)} returned ${f.status}` : `${f.method} ${path(f.url)} failed to load`, page: p.url,
        detail: f.reason ? `Network error: ${f.reason}` : `A resource requested by this page returned HTTP ${f.status}.`, standard: "No failed network requests on page load." });
    }
    for (const c of p.consoleErrors)
      group({ severity: "medium", category: "Console", title: "JavaScript console error", page: p.url, detail: c.split(p.url + "/").join("this page").split(p.url).join("this page"), standard: "No console errors on page load." });
  }
  // issues that repeat on many pages are reported once, with the list of pages
  for (const g of grouped.values()) {
    const more = g.pages.length - 1;
    out.push(F({ severity: g.severity, category: g.category, title: more > 0 ? `${g.title} (on ${g.pages.length} pages)` : g.title,
      where: more > 0 ? `${g.pages[0]} and ${more} more page${more > 1 ? "s" : ""}` : g.pages[0],
      detail: more > 0 ? `${g.detail} Seen on: ${g.pages.map(path).join(", ")}` : g.detail, standard: g.standard }));
  }

  if (run) {
    const t = run.profile.thresholds;
    if (run.totals.errorRatePct > 5) out.push(F({ severity: "critical", category: "Load test", title: `Error rate ${run.totals.errorRatePct}% under load`, where: "Whole test", detail: `${run.totals.errors} of ${run.totals.requests} requests failed with ${run.profile.users} users.`, standard: "Error rate below threshold." }));
    else if (run.totals.errorRatePct > t.errorRatePct) out.push(F({ severity: "high", category: "Load test", title: `Error rate ${run.totals.errorRatePct}% exceeds ${t.errorRatePct}%`, where: "Whole test", detail: `${run.totals.errors} of ${run.totals.requests} requests failed.`, standard: "Error rate below threshold." }));
    if (run.totals.p95Ms > t.p95Ms) out.push(F({ severity: "high", category: "Load test", title: `Overall p95 ${run.totals.p95Ms} ms exceeds ${t.p95Ms} ms`, where: "Whole test", detail: "95% of requests should complete within the threshold.", standard: "p95 below threshold." }));
    for (const s of run.steps) {
      const where = `${s.method} ${s.url}`;
      if (s.errors > 0) {
        const pctE = (s.errors / s.count) * 100;
        out.push(F({ severity: pctE > 50 ? "critical" : pctE > 5 ? "high" : "medium", category: "Load test", title: `${s.errors}/${s.count} requests failed (${pctE.toFixed(1)}%)`, where, detail: `Scenario "${s.scenario}", step "${s.step}".`, standard: "Error rate below threshold." }));
      }
      if (s.p95 > 5000) out.push(F({ severity: "high", category: "Performance", title: `Very slow under load: p95 ${s.p95} ms`, where, detail: `Scenario "${s.scenario}", step "${s.step}". Average ${s.avgMs} ms, max ${s.maxMs} ms.`, standard: "Step p95 under 2 s." }));
      else if (s.p95 > 2000) out.push(F({ severity: "medium", category: "Performance", title: `Slow under load: p95 ${s.p95} ms`, where, detail: `Scenario "${s.scenario}", step "${s.step}". Average ${s.avgMs} ms, max ${s.maxMs} ms.`, standard: "Step p95 under 2 s." }));
    }
    if (prev) {
      for (const d of compareRuns(prev, run).steps) {
        if (d.verdict === "new-errors" && d.b)
          out.push(F({ severity: "high", category: "Load test", title: "Regression: step now fails", where: `${d.method} ${d.url}`, detail: `Error rate went from ${((d.a!.errors / d.a!.count) * 100).toFixed(1)}% to ${((d.b.errors / d.b.count) * 100).toFixed(1)}% compared with the previous run.`, standard: "No new failures between runs." }));
        else if (d.verdict === "slower" && d.a && d.b)
          out.push(F({ severity: "medium", category: "Performance", title: `Regression: p95 ${d.a.p95} ms → ${d.b.p95} ms`, where: `${d.method} ${d.url}`, detail: `${Math.round(d.p95Pct ?? 0)}% slower than the previous run (scenario "${d.scenario}").`, standard: "No slowdown over 20% and 100 ms between runs." }));
      }
    }
    const msg = run.message;
    if (msg) out.push(F({ severity: "info", category: "Load test", title: "Run notes", where: "Whole test", detail: msg, standard: "-" }));
  }
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

const e = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const COLORS = { critical: "#b91c1c", high: "#ea580c", medium: "#ca8a04", low: "#2563eb", info: "#64748b" };

function chart(run: Run): string {
  const tl = run.timeline;
  if (tl.length < 2) return "<p class=muted>Not enough data for a chart.</p>";
  const W = 760, H = 180, maxT = tl[tl.length - 1].t || 1;
  const maxMs = Math.max(...tl.map((p) => p.avgMs), 1), maxV = Math.max(...tl.map((p) => p.vus), 1);
  const line = (f: (p: (typeof tl)[0]) => number, max: number, col: string) =>
    `<polyline fill="none" stroke="${col}" stroke-width="2" points="${tl.map((p) => `${(p.t / maxT) * W},${H - (f(p) / max) * (H - 10)}`).join(" ")}"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px">${line((p) => p.avgMs, maxMs, "#2563eb")}${line((p) => p.vus, maxV, "#16a34a")}${line((p) => p.errors, Math.max(...tl.map((x) => x.errors), 1), "#dc2626")}</svg>
<p class=muted><span style="color:#2563eb">■</span> avg response (max ${maxMs} ms) &nbsp; <span style="color:#16a34a">■</span> active users (max ${maxV}) &nbsp; <span style="color:#dc2626">■</span> errors/sec &nbsp; · x axis: 0–${maxT} s</p>`;
}

export function renderReport(project: Project, run: Run | null, prev: Run | null = null): string {
  const findings = buildFindings(project, run, prev);
  const count = (s: Finding["severity"]) => findings.filter((f) => f.severity === s).length;
  const d = project.discovery, r = project.restrictions;
  const verdict = run?.verdict
    ? run.verdict.passed && !count("critical") ? ["PASS", "#16a34a"] : ["FAIL", "#b91c1c"]
    : count("critical") || count("high") ? ["ISSUES FOUND", "#ea580c"] : ["NO MAJOR ISSUES", "#16a34a"];
  const row = (cells: unknown[], raw = false) => `<tr>${cells.map((c) => `<td>${raw ? c : e(c)}</td>`).join("")}</tr>`;
  const table = (head: string[], rows: string) => `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td colspan=${head.length} class=muted>None</td></tr>`}</tbody></table>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Performance report - ${e(project.name)}</title><style>
body{font:14px/1.5 system-ui,Segoe UI,sans-serif;color:#0f172a;max-width:1000px;margin:24px auto;padding:0 16px}
h1{margin:0}h2{border-bottom:2px solid #e2e8f0;padding-bottom:4px;margin-top:32px}.muted{color:#64748b;font-size:12px}
table{border-collapse:collapse;width:100%;font-size:12.5px}th,td{border:1px solid #e2e8f0;padding:5px 8px;text-align:left;vertical-align:top;word-break:break-word}th{background:#f1f5f9}
.cards{display:flex;flex-wrap:wrap;gap:10px}.card{border:1px solid #e2e8f0;border-radius:8px;padding:8px 14px;min-width:110px}.card b{display:block;font-size:20px}
.sev{color:#fff;border-radius:4px;padding:1px 7px;font-size:11px;font-weight:600;text-transform:uppercase}
.verdict{display:inline-block;color:#fff;padding:4px 14px;border-radius:6px;font-weight:700;font-size:18px}
@media print{body{margin:0}h2{break-after:avoid}tr{break-inside:avoid}}</style></head><body>
<h1>Performance &amp; Health Report</h1>
<p class=muted>${e(project.name)} · ${e(project.baseUrl)} · generated ${new Date().toLocaleString()}</p>
<p><span class=verdict style="background:${verdict[1]}">${verdict[0]}</span></p>

<h2>1. Summary</h2><div class=cards>
${(["critical", "high", "medium", "low"] as const).map((s) => `<div class=card><b style="color:${COLORS[s]}">${count(s)}</b>${s} bugs</div>`).join("")}
<div class=card><b>${d.pages.length}</b>pages checked</div>
${run ? `<div class=card><b>${run.totals.requests}</b>requests</div><div class=card><b>${run.totals.errorRatePct}%</b>error rate</div><div class=card><b>${run.totals.avgMs} ms</b>avg response</div><div class=card><b>${run.totals.p95Ms} ms</b>p95</div><div class=card><b>${run.totals.rps}</b>req/sec</div>` : ""}</div>
${run?.verdict?.reasons.length ? `<p><b>Threshold breaches:</b> ${run.verdict.reasons.map(e).join("; ")}</p>` : ""}

<h2>2. Bugs &amp; findings</h2>
<p class=muted>Each finding is measured against the standards in the last section.</p>
${table(["ID", "Severity", "Category", "Title", "Where", "Detail", "Standard"], findings.map((f) => row([f.id, `<span class=sev style="background:${COLORS[f.severity]}">${f.severity}</span>`, f.category, e(f.title), e(f.where), e(f.detail), e(f.standard)], true)).join(""))}

<h2>3. Test setup</h2>
${table(["Item", "Value"], [
  row(["Target", project.baseUrl]), row(["Login URL", project.loginUrl || "(auto-detected)"]),
  row(["API authentication", project.apiAuth.type === "none" ? "none" : project.apiAuth.type]),
  row(["Users (credentials)", project.credentials.map((c) => c.label).join(", ") || "none - anonymous"]),
  row(["Read-only mode", r.readOnly ? "ON - no create/update/delete sent" : "off"]),
  row(["Excluded paths", r.excludePaths.join(", ") || "none"]), row(["No-CRUD paths", r.noCrudPaths.join(", ") || "none"]),
  row(["Limitations / notes", r.notes || "none"]),
  ...(run ? [row(["Load profile", `${run.profile.users} users, ramp-up ${run.profile.rampUpSec}s, duration ${run.profile.durationSec}s, think ${run.profile.thinkTimeMs} ms`]), row(["Run", `${run.status}, ${run.elapsedSec}s elapsed, started ${run.startedAt}`])] : []),
].join(""))}

<h2>4. Page navigation results</h2>
${table(["Status", "Page", "Title", "Load (ms)", "Forms", "API calls", "Failed res.", "Console err."], d.pages.map((p) => row([p.status, p.url, p.title, p.loadMs, p.forms.length, p.apiCalls.length, p.failedRequests.length, p.consoleErrors.length])).join(""))}

<h2>5. Scenarios</h2>
${table(["Scenario", "Type", "Enabled", "Weight", "Steps", "Note"], project.scenarios.map((s) => row([s.name, s.type, s.enabled ? "yes" : "no", s.weight, s.steps.length, s.note || ""])).join(""))}
<p class=muted>CRUD scenarios are generated disabled so write operations only run after you review them.</p>

${run ? `<h2>6. Load test results</h2>${chart(run)}
${table(["Scenario", "Step", "Method", "Count", "Errors", "Avg", "p50", "p90", "p95", "p99", "Max"], run.steps.map((s) => row([s.scenario, s.step, s.method, s.count, s.errors, s.avgMs, s.p50, s.p90, s.p95, s.p99, s.maxMs])).join(""))}
<h3>Status codes</h3>${table(["Code", "Count"], Object.entries(run.statusCodes).map(([k, v]) => row([k, v])).join(""))}
<h3>Error samples</h3>${table(["Step", "Status", "Message"], run.errorSamples.slice(0, 25).map((x) => row([x.step, x.status, x.message])).join(""))}
<h3>Users logged in</h3>${table(["User", "Logged in"], run.sessions.map((s) => row([s.label, s.loggedIn ? "yes" : "NO"])).join(""))}` : "<h2>6. Load test results</h2><p class=muted>No load test has been run yet - this report covers discovery only.</p>"}

${run && prev ? (() => {
  const c = compareRuns(prev, run);
  const tag: Record<string, [string, string]> = { "new-errors": ["NEW ERRORS", "#dc2626"], slower: ["SLOWER", "#ea580c"], "new-step": ["NEW STEP", "#7c3aed"], missing: ["NOT RUN", "#64748b"], fixed: ["FIXED", "#16a34a"], faster: ["FASTER", "#16a34a"], same: ["SAME", "#94a3b8"] };
  return `<h2>7. Changes since the previous run</h2><p class=muted>Compared with the run from ${e(new Date(prev.startedAt).toLocaleString())} (${prev.profile.users} users, ${prev.profile.durationSec}s). ${c.newErrors} new errors · ${c.slower} slower · ${c.faster} faster · ${c.fixed} fixed. ${prev.profile.users !== run.profile.users || prev.profile.durationSec !== run.profile.durationSec ? "<b>The load settings differ, so treat the comparison with care.</b>" : ""}</p>
<div class=cards><div class=card><b>${prev.totals.p95Ms} → ${run.totals.p95Ms} ms</b>p95</div><div class=card><b>${prev.totals.avgMs} → ${run.totals.avgMs} ms</b>average</div><div class=card><b>${prev.totals.errorRatePct}% → ${run.totals.errorRatePct}%</b>error rate</div></div>
${table(["Result", "Step", "p95 before → after (ms)", "Errors before → after"], c.steps.map((d) => row([`<span class=sev style="background:${tag[d.verdict][1]}">${tag[d.verdict][0]}</span>`, e(`${d.scenario}: ${d.method} ${d.url}`), d.a && d.b ? `${d.a.p95} → ${d.b.p95}` : "-", d.a && d.b ? `${d.a.errors}/${d.a.count} → ${d.b.errors}/${d.b.count}` : "-"], true)).join(""))}`;
})() : ""}

<h2>${run && prev ? 8 : 7}. Discovery log</h2><pre style="font-size:11px;white-space:pre-wrap">${e(d.log.join("\n"))}</pre>

<h2>${run && prev ? 9 : 8}. Standards used</h2>${table(["Check", "Rule"], STANDARDS.map(([a, b]) => row([a, b])).join(""))}
<p class=muted>Load figures come from this tool's HTTP-level generator, measured from the machine running it. Single-user page times come from headless Chromium. Use Ctrl+P to save as PDF.</p>
</body></html>`;
}
