"use client";
import { barsSvg } from "@/lib/charts";
import { buildFindings } from "@/lib/report";
import type { Project } from "@/lib/types";

const SEV = { critical: "#b91c1c", high: "#ea580c", medium: "#ca8a04", low: "#2563eb", info: "#64748b" } as const;
const path = (u: string) => { try { const x = new URL(u); return x.pathname + x.search || "/"; } catch { return u; } };

export default function SiteAnalysis({ p }: { p: Project }) {
  const pages = p.discovery.pages;
  if (!pages.length) return null;
  const avg = Math.round(pages.reduce((a, x) => a + x.loadMs, 0) / pages.length);
  const slowest = [...pages].sort((a, b) => b.loadMs - a.loadMs)[0];
  const broken = pages.filter((x) => !x.status || x.status >= 400);
  const withErrors = pages.filter((x) => x.consoleErrors.length || x.failedRequests.length);
  const writeForms = pages.flatMap((x) => x.forms.filter((f) => f.method !== "GET" && f.fields.length).map((f) => ({ page: x.url, ...f })));
  const apis = new Map<string, number>();
  for (const x of pages) for (const a of x.apiCalls) apis.set(`${a.method} ${path(a.url).split("?")[0]}`, a.status);
  const findings = buildFindings(p, null).filter((f) => f.severity !== "info");
  const sections = new Map<string, number>();
  for (const x of pages) { const seg = path(x.url).split("/")[1]?.split("?")[0] || "(home)"; sections.set(seg, (sections.get(seg) || 0) + 1); }
  const login = !p.credentials.length ? (p.probe?.needsLogin ? "Required - not provided" : "Not needed") : p.discovery.loginOk === false ? "Failed" : "Required - OK";
  const loginCls = login === "Failed" || login.includes("not provided") ? "bad" : "ok";

  return (
    <div style={{ marginTop: 16 }}>
      <h3>Website analysis</h3>
      <div className="cards">
        <div className="card"><b>{pages.length}</b>pages analysed</div>
        <div className="card"><b>{avg} ms</b>average page load</div>
        <div className="card"><b style={{ color: slowest.loadMs > 3000 ? "var(--bad)" : undefined }}>{slowest.loadMs} ms</b>slowest: {path(slowest.url)}</div>
        <div className="card"><b style={{ color: broken.length ? "var(--bad)" : "var(--ok)" }}>{broken.length}</b>broken pages</div>
        <div className="card"><b style={{ color: withErrors.length ? "var(--mid)" : "var(--ok)" }}>{withErrors.length}</b>pages with errors</div>
        <div className="card"><b>{writeForms.length}</b>forms (create/update)</div>
        <div className="card"><b>{apis.size}</b>API calls found</div>
        <div className="card"><b><span className={`pill ${loginCls}`}>{login}</span></b>login</div>
      </div>

      <div className="row" style={{ marginTop: 14 }}>
        <div className="panel" style={{ boxShadow: "none", margin: 0 }}>
          <b>What the app understood</b>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            <li>Entry page: <code>{path(pages[0].url)}</code>, crawled up to {p.maxDepth} link levels.</li>
            <li>Sections: {[...sections.entries()].map(([k, v]) => `${k} (${v})`).join(", ")}.</li>
            <li>{writeForms.length ? <>Possible CRUD (data-changing) forms: {writeForms.map((f) => `${f.method} ${path(f.action)} [${f.fields.length} fields]`).join("; ")}. {p.restrictions.readOnly ? "Read-only mode is on, so no scenarios are built for them." : "Generated as disabled scenarios - review before enabling."}</> : "No data-changing forms found."}</li>
            <li>{apis.size ? <>Background API calls: {[...apis.entries()].slice(0, 8).map(([k, v]) => `${k} → ${v}`).join("; ")}{apis.size > 8 ? " ..." : ""}.</> : "No background API calls seen."}</li>
            <li>{p.scenarios.length} scenario{p.scenarios.length === 1 ? "" : "s"} in the checklist ({p.scenarios.filter((s) => s.enabled).length} enabled).</li>
          </ul>
        </div>
        <div className="panel" style={{ boxShadow: "none", margin: 0 }}>
          <b>Issues found ({findings.length})</b>
          {findings.length === 0 ? <p className="muted">No problems found on the pages analysed.</p> : (
            <ul style={{ margin: "8px 0 0", paddingLeft: 0, listStyle: "none" }}>
              {findings.slice(0, 8).map((f) => (
                <li key={f.id} style={{ marginBottom: 6 }}>
                  <span className="pill" style={{ background: SEV[f.severity] }}>{f.severity}</span> {f.title}<br /><span className="muted">{f.where.replace(/https?:\/\/[^/\s]+/g, "")}</span>
                </li>
              ))}
              {findings.length > 8 && <li className="muted">+ {findings.length - 8} more in the report</li>}
            </ul>
          )}
        </div>
      </div>

      <div className="panel" style={{ boxShadow: "none", marginTop: 14 }}>
        <b>Page load time</b> <span className="muted">single user · green under 3 s, amber over 3 s, red over 5 s</span>
        <div style={{ marginTop: 8 }} dangerouslySetInnerHTML={{ __html: barsSvg([...pages].sort((a, b) => b.loadMs - a.loadMs).slice(0, 12).map((x) => ({ label: path(x.url), value: x.loadMs })), { warn: 3000, bad: 5000, max: 6000 }) }} />
      </div>

      <div className="panel" style={{ boxShadow: "none", marginTop: 14 }}>
        <b>Site map</b>
        <div style={{ marginTop: 8, fontFamily: "Consolas,monospace", fontSize: 12.5 }}>
          {pages.map((x) => (
            <div key={x.url} style={{ paddingLeft: x.depth * 20 }}>
              <span className={`pill ${x.status >= 400 || !x.status ? "bad" : "ok"}`}>{x.status}</span> {path(x.url)} <span className="muted">· {x.title} · {x.loadMs} ms · {x.links} links</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
