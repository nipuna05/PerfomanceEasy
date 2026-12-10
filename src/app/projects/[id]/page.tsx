"use client";
import { useCallback, useEffect, useState } from "react";
import ProjectForm from "@/components/ProjectForm";
import ApiTab from "@/components/ApiTab";
import ScenarioEditor from "@/components/ScenarioEditor";
import type { LoadProfile, Project, Run, Scenario } from "@/lib/types";

const PRESETS: Record<string, Partial<LoadProfile>> = {
  Smoke: { users: 2, rampUpSec: 0, durationSec: 30 },
  Load: { users: 20, rampUpSec: 30, durationSec: 120 },
  Stress: { users: 100, rampUpSec: 60, durationSec: 180 },
  Spike: { users: 200, rampUpSec: 5, durationSec: 60 },
};

export default function ProjectPage({ params }: { params: { id: string } }) {
  const id = params.id;
  const [p, setP] = useState<Project | null>(null);
  const [tab, setTab] = useState<"discover" | "api" | "scenarios" | "load" | "setup">("discover");
  const [runs, setRuns] = useState<Omit<Run, "steps">[]>([]);
  const [profile, setProfile] = useState<LoadProfile>({ users: 5, rampUpSec: 10, durationSec: 60, thinkTimeMs: 1000, ignoreTls: false, thresholds: { p95Ms: 2000, errorRatePct: 1 } });
  const [dirty, setDirty] = useState(false);

  const refresh = useCallback(async () => {
    const [pr, rr] = await Promise.all([fetch(`/api/projects/${id}`).then((r) => r.json()), fetch(`/api/projects/${id}/runs`).then((r) => r.json())]);
    setP((cur) => (dirty && cur ? { ...pr, scenarios: cur.scenarios } : pr));
    setRuns(rr);
  }, [id, dirty]);

  useEffect(() => { refresh(); }, []); // eslint-disable-line
  useEffect(() => {
    if (p?.discovery.status !== "running") return;
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [p?.discovery.status, refresh]);

  if (!p) return <p>Loading...</p>;
  const put = (body: Partial<Project>) => fetch(`/api/projects/${id}`, { method: "PUT", body: JSON.stringify(body) }).then((r) => r.json());
  const discovering = p.discovery.status === "running";
  const enabled = p.scenarios.filter((s) => s.enabled).length;

  return (
    <>
      <div className="panel">
        <div className="row nogrow" style={{ alignItems: "center", justifyContent: "space-between" }}>
          <div><h2 style={{ margin: 0 }}>{p.name}</h2><span className="muted">{p.baseUrl}</span></div>
          <div className="row nogrow">
            {p.restrictions.readOnly && <span className="pill mid">read-only</span>}
            <a className="btn sec" href={`/api/projects/${id}/report`} target="_blank">Open report</a>
            <a className="btn sec" href={`/api/projects/${id}/report?download=1`}>Download report</a>
          </div>
        </div>
        {p.restrictions.notes && <p className="warn" style={{ marginTop: 10 }}><b>Limitations:</b> {p.restrictions.notes}</p>}
      </div>

      <div className="tabs">
        {([["discover", "1a. Discover website"], ["api", "1b. API import"], ["scenarios", `2. Scenarios (${enabled}/${p.scenarios.length})`], ["load", "3. Load test"], ["setup", "Setup & limits"]] as const).map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === "discover" && (
        <div className="panel">
          <p>The app logs in with your first user, crawls the site (same domain, up to {p.maxPages} pages), records page loads, API calls, errors and forms, then builds scenarios automatically.</p>
          <button disabled={discovering} onClick={async () => { await fetch(`/api/projects/${id}/discover`, { method: "POST" }); refresh(); }}>
            {discovering ? "Discovering..." : p.discovery.pages.length ? "Re-run discovery" : "Start discovery"}
          </button>
          {p.discovery.status === "error" && <p className="warn">Discovery failed - see the log below.</p>}
          {p.discovery.log.length > 0 && <div className="log" style={{ marginTop: 12 }}>{p.discovery.log.join("\n")}</div>}
          {p.discovery.pages.length > 0 && (
            <table style={{ marginTop: 12 }}>
              <thead><tr><th>Status</th><th>Page</th><th>Load ms</th><th>Forms</th><th>API</th><th>Failed res.</th><th>Console err.</th></tr></thead>
              <tbody>{p.discovery.pages.map((pg) => (
                <tr key={pg.url}><td><span className={`pill ${pg.status >= 400 || !pg.status ? "bad" : "ok"}`}>{pg.status}</span></td><td>{pg.url}<br /><span className="muted">{pg.title}</span></td>
                  <td>{pg.loadMs}</td><td>{pg.forms.length}</td><td>{pg.apiCalls.length}</td><td>{pg.failedRequests.length}</td><td>{pg.consoleErrors.length}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}

      {tab === "api" && <ApiTab p={p} onProject={(np) => setP(np)} />}

      {tab === "scenarios" && (
        <>
          <p className="muted">Generated scenarios are a starting point. CRUD scenarios start disabled: review the payload, check the restrictions, then tick them on.</p>
          <ScenarioEditor scenarios={p.scenarios} onChange={(s: Scenario[]) => { setP({ ...p, scenarios: s }); setDirty(true); }} />
          <p><button disabled={!dirty} onClick={async () => { await put({ scenarios: p.scenarios }); setDirty(false); }}>{dirty ? "Save scenarios" : "Saved"}</button></p>
        </>
      )}

      {tab === "load" && (
        <>
          <div className="panel">
            <h3>Load profile</h3>
            <div className="row nogrow" style={{ marginBottom: 8 }}>{Object.entries(PRESETS).map(([k, v]) => <button key={k} className="sec" onClick={() => setProfile({ ...profile, ...v })}>{k}</button>)}</div>
            <div className="row">
              <div><label>Virtual users</label><input type="number" value={profile.users} onChange={(e) => setProfile({ ...profile, users: +e.target.value })} /></div>
              <div><label>Ramp-up (s)</label><input type="number" value={profile.rampUpSec} onChange={(e) => setProfile({ ...profile, rampUpSec: +e.target.value })} /></div>
              <div><label>Duration (s)</label><input type="number" value={profile.durationSec} onChange={(e) => setProfile({ ...profile, durationSec: +e.target.value })} /></div>
              <div><label>Think time (ms)</label><input type="number" value={profile.thinkTimeMs} onChange={(e) => setProfile({ ...profile, thinkTimeMs: +e.target.value })} /></div>
            </div>
            <div className="row">
              <div><label>Pass if p95 under (ms)</label><input type="number" value={profile.thresholds.p95Ms} onChange={(e) => setProfile({ ...profile, thresholds: { ...profile.thresholds, p95Ms: +e.target.value } })} /></div>
              <div><label>Pass if error rate under (%)</label><input type="number" value={profile.thresholds.errorRatePct} onChange={(e) => setProfile({ ...profile, thresholds: { ...profile.thresholds, errorRatePct: +e.target.value } })} /></div>
              <div><label>&nbsp;</label><label style={{ display: "flex", gap: 6 }}><input type="checkbox" checked={profile.ignoreTls} onChange={(e) => setProfile({ ...profile, ignoreTls: e.target.checked })} />Ignore TLS errors</label></div>
            </div>
            <p className="muted">{p.credentials.length} user(s) configured - virtual users are spread across them. {enabled} scenario(s) enabled.</p>
            <button disabled={!enabled || dirty} onClick={async () => { const r = await (await fetch(`/api/projects/${id}/runs`, { method: "POST", body: JSON.stringify(profile) })).json(); location.href = `/runs/${r.id}`; }}>Start load test</button>
            {dirty && <span className="muted"> Save scenarios first.</span>}
          </div>
          <div className="panel">
            <h3>Previous runs</h3>
            <table><thead><tr><th>Started</th><th>Status</th><th>Users</th><th>Requests</th><th>Errors</th><th>p95</th><th>Verdict</th></tr></thead>
              <tbody>{runs.map((r) => (
                <tr key={r.id}><td><a href={`/runs/${r.id}`}>{new Date(r.startedAt).toLocaleString()}</a></td><td>{r.status}</td><td>{r.profile.users}</td><td>{r.totals.requests}</td><td>{r.totals.errorRatePct}%</td><td>{r.totals.p95Ms} ms</td>
                  <td>{r.verdict ? <span className={`pill ${r.verdict.passed ? "ok" : "bad"}`}>{r.verdict.passed ? "PASS" : "FAIL"}</span> : "-"}</td></tr>
              ))}</tbody></table>
          </div>
        </>
      )}

      {tab === "setup" && (
        <ProjectForm submitLabel="Save settings" onSubmit={async (d) => { setP(await put({ ...d, credentials: d.credentials.filter((c) => c.username) })); }}
          initial={{ name: p.name, baseUrl: p.baseUrl, loginUrl: p.loginUrl, maxPages: p.maxPages, maxDepth: p.maxDepth, credentials: p.credentials, restrictions: p.restrictions }} />
      )}
    </>
  );
}
