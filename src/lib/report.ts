import { barsSvg, stackedBarSvg, timelineSvg } from "./charts";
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
    const blocked = (run.statusCodes["403"] || 0) + (run.statusCodes["429"] || 0);
    if (run.totals.requests > 0 && blocked / run.totals.requests > 0.2)
      out.push(F({ severity: "info", category: "Load test", title: `${Math.round((blocked / run.totals.requests) * 100)}% of requests were refused (HTTP 403/429)`, where: "Whole test",
        detail: "This usually means the site, its firewall (WAF) or a CDN is rate-limiting or blocking the test machine, not that the site is broken. The error rate below is probably caused by this block. Ask the site owner to allow the test machine's address, or run with fewer users.", standard: "-" }));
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

/** A short, plain-language suggestion for what to do about a finding. */
export function fixHint(f: Finding): string {
  if (f.category === "Authentication") return "Check the test username and password, and the login address. Then run the analysis again.";
  if (f.category === "Availability") return /5\d\d|did not load/.test(f.title) ? "Look at the server logs for this address and fix the server error before load testing it." : "Fix or remove the broken link, or restore the missing page.";
  if (f.category === "Functional") return "Open the failing address on its own. Fix the path, permissions or CORS setting, or remove references to files that no longer exist.";
  if (f.category === "Console") return "Open the page in a browser, press F12 and fix the script error shown in the Console tab.";
  if (/Regression/.test(f.title)) return "Compare what changed since the previous run (code, data, configuration) and review that change first.";
  if (f.category === "Performance" && /Slow page/.test(f.title)) return "Check the page's biggest files and the server response time. Compress and cache files, and consider a CDN.";
  if (f.category === "Performance") return "Profile this endpoint: look for slow database queries, missing caching and heavy responses.";
  if (f.category === "Load test") return "Check server logs and resource limits (CPU, memory, database connections) at this load. Re-run with fewer users to find the breaking point.";
  return "";
}

function verdictOf(project: Project, run: Run | null, findings: Finding[]) {
  const crit = findings.filter((f) => f.severity === "critical").length, high = findings.filter((f) => f.severity === "high").length;
  if (run?.verdict) {
    const t = run.profile.thresholds;
    if (run.verdict.passed && !crit) return { label: "PASS", color: "#16a34a", text: `All limits were met: p95 ${run.totals.p95Ms} ms (limit ${t.p95Ms} ms) and error rate ${run.totals.errorRatePct}% (limit ${t.errorRatePct}%).` + (high ? ` ${high} high-severity issue${high > 1 ? "s" : ""} still need attention.` : "") };
    return { label: "FAIL", color: "#b91c1c", text: run.verdict.reasons.length ? run.verdict.reasons.join("; ") + "." : `${crit} critical issue${crit === 1 ? "" : "s"} found.` };
  }
  return crit || high
    ? { label: "ISSUES FOUND", color: "#ea580c", text: `The site analysis found ${crit} critical and ${high} high-severity issues. No load test has been run yet.` }
    : { label: "NO MAJOR ISSUES", color: "#16a34a", text: "The site analysis found no critical or high-severity issues. No load test has been run yet." };
}

export function renderReport(project: Project, run: Run | null, prev: Run | null = null): string {
  const findings = buildFindings(project, run, prev);
  const bugs = findings.filter((f) => f.severity !== "info");
  const count = (s: Finding["severity"]) => findings.filter((f) => f.severity === s).length;
  const d = project.discovery, r = project.restrictions;
  const v = verdictOf(project, run, findings);
  const t = run?.profile.thresholds;
  const row = (cells: unknown[], raw = false) => `<tr>${cells.map((c) => `<td>${raw ? c : e(c)}</td>`).join("")}</tr>`;
  const table = (head: string[], rows: string) => `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows || `<tr><td colspan=${head.length} class=muted>None</td></tr>`}</tbody></table>`;
  const tile = (value: string, label: string, color = "#0f172a", note = "") => `<div class=tile><b style="color:${color}">${value}</b><span>${label}</span>${note ? `<i>${note}</i>` : ""}</div>`;
  const okc = (bad: boolean, warn = false) => (bad ? "#dc2626" : warn ? "#ca8a04" : "#16a34a");

  // plain-language summary points
  const pts: string[] = [];
  const slowest = [...d.pages].sort((a, b) => b.loadMs - a.loadMs)[0];
  if (d.pages.length) pts.push(`<b>${d.pages.length}</b> page${d.pages.length > 1 ? "s were" : " was"} opened. ${d.pages.filter((p) => p.status >= 400 || p.status === 0).length ? `<b>${d.pages.filter((p) => p.status >= 400 || p.status === 0).length}</b> failed to load.` : "All of them loaded."} ${slowest ? `The slowest was <b>${e(path(slowest.url))}</b> at <b>${slowest.loadMs} ms</b>.` : ""}`);
  if (run) {
    pts.push(`The load test used <b>${run.profile.users}</b> virtual users for <b>${run.profile.durationSec} s</b> and made <b>${run.totals.requests}</b> requests with an error rate of <b>${run.totals.errorRatePct}%</b>.`);
    const worst = [...run.steps].sort((a, b) => b.p95 - a.p95)[0];
    if (worst) pts.push(`The slowest step under load was <b>${e(worst.method)} ${e(path(worst.url))}</b> with p95 <b>${worst.p95} ms</b>.`);
  }
  pts.push(bugs.length ? `<b>${bugs.length}</b> issue${bugs.length > 1 ? "s were" : " was"} found. ${count("critical") + count("high") ? `<b>${count("critical") + count("high")}</b> are critical or high and should be fixed first.` : "None are critical or high."}` : "No issues were found.");

  const top = bugs.slice(0, 3);
  const nav = [["summary", "Summary"], ["bugs", "Bugs & findings"], ["pages", "Pages"], ...(run ? [["load", "Load test"]] : []), ...(run && prev ? [["changes", "Changes"]] : []), ["setup", "Setup"], ["standards", "Standards"]];
  let sec = 0;
  const h2 = (id: string, title: string) => `<h2 id="${id}"><span>${++sec}</span>${title}</h2>`;
  const pageBars = barsSvg(d.pages.map((p) => ({ label: path(p.url) || "/", value: p.loadMs })).sort((a, b) => b.value - a.value).slice(0, 15), { warn: 3000, bad: 5000, max: 6000 });
  const stepBars = run ? barsSvg(run.steps.map((s) => ({ label: `${s.method} ${path(s.url)}`, value: s.p95 })).sort((a, b) => b.value - a.value).slice(0, 15), { warn: t!.p95Ms, bad: Math.max(t!.p95Ms * 2.5, 5000) }) : "";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Performance report - ${e(project.name)}</title><style>
*{box-sizing:border-box}body{font:14px/1.55 system-ui,"Segoe UI",sans-serif;color:#0f172a;margin:0;background:#f1f5f9}
.wrap{max-width:1040px;margin:0 auto;padding:0 18px 40px}
.cover{background:linear-gradient(135deg,#0f172a,#312e81);color:#fff;padding:34px 0 26px}
.cover .wrap{padding-bottom:0}.cover h1{margin:6px 0 4px;font-size:30px}.cover p{margin:0;color:#c7d2fe}.kicker{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#a5b4fc}
.verdict{display:flex;align-items:center;gap:16px;margin-top:20px;background:rgba(255,255,255,.08);border-radius:14px;padding:14px 18px}
.verdict .badge{font-size:26px;font-weight:800;padding:6px 20px;border-radius:10px;color:#fff;white-space:nowrap}.verdict span{font-size:15px;color:#e0e7ff}
nav{position:sticky;top:0;background:#fff;border-bottom:1px solid #e2e8f0;z-index:5}nav .wrap{display:flex;gap:6px;flex-wrap:wrap;padding:8px 18px}
nav a{color:#4338ca;text-decoration:none;font-size:13px;font-weight:600;padding:4px 10px;border-radius:8px}nav a:hover{background:#eef2ff}
section{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:6px 22px 20px;margin-top:18px}
h2{display:flex;align-items:center;gap:10px;font-size:20px;margin:18px 0 12px}h2 span{background:#4f46e5;color:#fff;border-radius:50%;width:26px;height:26px;font-size:13px;display:grid;place-items:center}
h3{margin:20px 0 8px;font-size:15px}.muted{color:#64748b;font-size:12.5px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;margin:10px 0}
.tile{border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;background:#f8fafc}.tile b{display:block;font-size:24px;line-height:1.2}.tile span{font-size:12.5px;color:#475569}.tile i{display:block;font-size:11px;color:#94a3b8;font-style:normal}
ul.points{margin:8px 0;padding-left:20px}ul.points li{margin:4px 0}
table{border-collapse:collapse;width:100%;font-size:12.5px;margin:6px 0}th,td{border-bottom:1px solid #e2e8f0;padding:6px 9px;text-align:left;vertical-align:top;word-break:break-word}th{background:#f8fafc;color:#475569;font-size:11.5px;text-transform:uppercase;letter-spacing:.03em}
.sev{color:#fff;border-radius:999px;padding:1px 9px;font-size:11px;font-weight:700;text-transform:uppercase}
.bug{border:1px solid #e2e8f0;border-left:5px solid #94a3b8;border-radius:10px;padding:10px 14px;margin:10px 0;break-inside:avoid}
.bug h4{margin:0 0 4px;font-size:14.5px}.bug .meta{font-size:12px;color:#64748b;margin-bottom:4px;word-break:break-all}.bug .fix{margin-top:6px;background:#f0fdf4;border-radius:8px;padding:6px 10px;font-size:13px;color:#166534}.bug .std{font-size:12px;color:#64748b;margin-top:4px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:18px}@media(max-width:760px){.two{grid-template-columns:1fr}.verdict{flex-direction:column;align-items:flex-start}}
details summary{cursor:pointer;color:#4338ca;font-weight:600}pre{font-size:11px;white-space:pre-wrap;background:#f8fafc;padding:10px;border-radius:8px}
footer{margin:22px 0 0;text-align:center}
@media print{body{background:#fff}nav{display:none}.cover{-webkit-print-color-adjust:exact;print-color-adjust:exact}.tile,.sev,.bug,.badge,th{-webkit-print-color-adjust:exact;print-color-adjust:exact}section{break-inside:auto;border:0;padding:0}h2{break-after:avoid}tr{break-inside:avoid}}
</style></head><body>
<header class="cover"><div class="wrap"><div class="kicker">Performance &amp; health report</div><h1>${e(project.name)}</h1>
<p>${e(project.baseUrl)} · generated ${e(new Date().toLocaleString())}${run ? ` · load test ${e(new Date(run.startedAt).toLocaleString())}` : ""}</p>
<div class="verdict"><div class="badge" style="background:${v.color}">${v.label}</div><span>${e(v.text)}</span></div></div></header>
<nav><div class="wrap">${nav.map(([id, l]) => `<a href="#${id}">${l}</a>`).join("")}</div></nav>
<div class="wrap">

<section>${h2("summary", "Summary")}
<div class="tiles">
${tile(String(count("critical") + count("high")), "critical + high bugs", okc(count("critical") > 0, count("high") > 0))}
${tile(String(bugs.length), "bugs in total")}
${tile(String(d.pages.length), "pages checked", "#0f172a", slowest ? `slowest ${slowest.loadMs} ms` : "")}
${run ? tile(String(run.totals.requests), "requests", "#0f172a", `${run.totals.rps} per second`) + tile(`${run.totals.errorRatePct}%`, "error rate", okc(run.totals.errorRatePct > t!.errorRatePct), `limit ${t!.errorRatePct}%`) + tile(`${run.totals.avgMs} ms`, "average response") + tile(`${run.totals.p95Ms} ms`, "p95 response", okc(run.totals.p95Ms > t!.p95Ms), `limit ${t!.p95Ms} ms`) : ""}
</div>
<ul class="points">${pts.map((x) => `<li>${x}</li>`).join("")}</ul>
<h3>Bugs by severity</h3>${stackedBarSvg((["critical", "high", "medium", "low"] as const).map((s) => ({ label: s, value: count(s), color: COLORS[s] })))}
${top.length ? `<h3>Fix these first</h3><ol style="margin:6px 0;padding-left:20px">${top.map((f) => `<li><b>${e(f.title)}</b> <span class=muted>(${e(f.severity)}, ${e(f.category)})</span></li>`).join("")}</ol>` : ""}
</section>

<section>${h2("bugs", "Bugs &amp; findings")}
<p class=muted>Every finding is measured against the standards listed at the end of this report.</p>
${bugs.length ? bugs.map((f) => `<div class="bug" style="border-left-color:${COLORS[f.severity]}"><h4><span class=sev style="background:${COLORS[f.severity]}">${f.severity}</span> &nbsp;${e(f.id)} · ${e(f.title)}</h4>
<div class=meta>${e(f.category)} · ${e(f.where)}</div><div>${e(f.detail)}</div>${fixHint(f) ? `<div class=fix><b>What to do:</b> ${e(fixHint(f))}</div>` : ""}<div class=std>Standard: ${e(f.standard)}</div></div>`).join("") : `<p style="padding:12px 16px;border-radius:10px;background:#dcfce7;color:#166534;font-weight:600">✔ No bugs were found.</p>`}
${findings.filter((f) => f.severity === "info").map((f) => `<div style="margin:10px 0;padding:10px 14px;border-radius:10px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a">ℹ <b>${e(f.title)}.</b> ${e(f.detail)}</div>`).join("")}
</section>

<section>${h2("pages", "Page navigation results")}
<p class=muted>Single-user page load times in a real browser (headless Chromium), no load. Green is under 3 s, amber is over 3 s, red is over 5 s.</p>
${pageBars}
${table(["Status", "Page", "Title", "Load (ms)", "Forms", "API calls", "Failed res.", "Console err."], d.pages.map((p) => row([`<span class=sev style="background:${p.status >= 400 || p.status === 0 ? "#dc2626" : "#16a34a"}">${p.status || "ERR"}</span>`, e(p.url), e(p.title), p.loadMs, p.forms.length, p.apiCalls.length, p.failedRequests.length, p.consoleErrors.length], true)).join(""))}
</section>

${run ? `<section>${h2("load", "Load test results")}
<div class="tiles">${tile(String(run.profile.users), "virtual users")}${tile(`${run.profile.durationSec} s`, "duration", "#0f172a", `ramp-up ${run.profile.rampUpSec} s`)}${tile(`${run.profile.thinkTimeMs} ms`, "think time")}${tile(String(run.totals.requests), "requests")}</div>
<h3>Response time, users and errors over time</h3>${timelineSvg(run.timeline, { limitMs: t!.p95Ms })}
<h3>p95 response time per step</h3><p class=muted>Amber starts at your limit (${t!.p95Ms} ms).</p>${stepBars}
${table(["Scenario", "Step", "Method", "Count", "Errors", "Avg", "p50", "p90", "p95", "p99", "Max"], run.steps.map((s) => row([s.scenario, s.step, s.method, s.count, s.errors, s.avgMs, s.p50, s.p90, s.p95, s.p99, s.maxMs])).join(""))}
<div class="two"><div><h3>Status codes</h3>${table(["Code", "Count"], Object.entries(run.statusCodes).map(([k, c]) => row([k, c])).join(""))}</div>
<div><h3>Users logged in</h3>${table(["User", "Logged in"], run.sessions.map((s) => row([s.label, s.loggedIn ? "yes" : "NO"])).join(""))}</div></div>
<h3>Error samples</h3>${table(["Step", "Status", "Message", "Times seen"], (() => { const m = new Map<string, { x: (typeof run.errorSamples)[0]; n: number }>(); for (const x of run.errorSamples) { const k = `${x.step}|${x.status}|${x.message}`; const g = m.get(k); if (g) g.n++; else m.set(k, { x, n: 1 }); } return [...m.values()].slice(0, 25).map(({ x, n }) => row([x.step, x.status, x.message, n])).join(""); })())}
</section>` : `<section><h2><span>·</span>Load test</h2><p class=muted>No load test has been run yet, so this report covers the site analysis only.</p></section>`}

${run && prev ? (() => {
  const c = compareRuns(prev, run);
  const tag: Record<string, [string, string]> = { "new-errors": ["NEW ERRORS", "#dc2626"], slower: ["SLOWER", "#ea580c"], "new-step": ["NEW STEP", "#7c3aed"], missing: ["NOT RUN", "#64748b"], fixed: ["FIXED", "#16a34a"], faster: ["FASTER", "#16a34a"], same: ["SAME", "#94a3b8"] };
  return `<section>${h2("changes", "Changes since the previous run")}<p class=muted>Compared with the run from ${e(new Date(prev.startedAt).toLocaleString())} (${prev.profile.users} users, ${prev.profile.durationSec}s). ${c.newErrors} new errors · ${c.slower} slower · ${c.faster} faster · ${c.fixed} fixed. ${prev.profile.users !== run.profile.users || prev.profile.durationSec !== run.profile.durationSec ? "<b>The load settings differ, so treat the comparison with care.</b>" : ""}</p>
<div class="tiles">${tile(`${prev.totals.p95Ms} → ${run.totals.p95Ms} ms`, "p95", okc(run.totals.p95Ms > prev.totals.p95Ms * 1.2 && run.totals.p95Ms - prev.totals.p95Ms > 100))}${tile(`${prev.totals.avgMs} → ${run.totals.avgMs} ms`, "average")}${tile(`${prev.totals.errorRatePct}% → ${run.totals.errorRatePct}%`, "error rate", okc(run.totals.errorRatePct > prev.totals.errorRatePct + 1))}</div>
${table(["Result", "Step", "p95 before → after (ms)", "Errors before → after"], c.steps.map((x) => row([`<span class=sev style="background:${tag[x.verdict][1]}">${tag[x.verdict][0]}</span>`, e(`${x.scenario}: ${x.method} ${x.url}`), x.a && x.b ? `${x.a.p95} → ${x.b.p95}` : "-", x.a && x.b ? `${x.a.errors}/${x.a.count} → ${x.b.errors}/${x.b.count}` : "-"], true)).join(""))}</section>`;
})() : ""}

<section>${h2("setup", "Test setup")}
${table(["Item", "Value"], [
  row(["Target", project.baseUrl]), row(["Login URL", project.loginUrl || "(auto-detected)"]),
  row(["API authentication", project.apiAuth.type === "none" ? "none" : project.apiAuth.type]),
  row(["Users (credentials)", project.credentials.map((c) => c.label).join(", ") || "none - anonymous"]),
  row(["Read-only mode", r.readOnly ? "ON - no create/update/delete sent" : "off"]),
  row(["Excluded paths", r.excludePaths.join(", ") || "none"]), row(["No-CRUD paths", r.noCrudPaths.join(", ") || "none"]),
  row(["Limitations / notes", r.notes || "none"]),
  ...(run ? [row(["How the user count was chosen", run.profile.basis || "Chosen by the tester (no traffic figures were entered)"]), row(["Load profile", `${run.profile.users} users, ramp-up ${run.profile.rampUpSec}s, duration ${run.profile.durationSec}s, think ${run.profile.thinkTimeMs} ms`]), row(["Run", `${run.status}, ${run.elapsedSec}s elapsed, started ${run.startedAt}`])] : []),
].join(""))}
<h3>Scenarios</h3>
${table(["Scenario", "Type", "Enabled", "Weight", "Steps", "Note"], project.scenarios.map((s) => row([s.name, s.type, s.enabled ? "yes" : "no", s.weight, s.steps.length, s.note || ""])).join(""))}
<p class=muted>CRUD scenarios are generated disabled so write operations only run after you review them.</p>
<details><summary>Discovery log</summary><pre>${e(d.log.join("\n"))}</pre></details>
</section>

<section>${h2("standards", "Standards used")}${table(["Check", "Rule"], STANDARDS.map(([a, b]) => row([a, b])).join(""))}
<p class=muted>Load figures come from this tool's HTTP-level generator, measured from the machine running it. Single-user page times come from headless Chromium. Press Ctrl+P to save this report as a PDF.</p></section>
<footer class=muted>Created with Performance Easy</footer>
</div></body></html>`;
}
