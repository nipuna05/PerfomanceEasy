"use client";
import { useCallback, useEffect, useState } from "react";
import ProjectForm from "@/components/ProjectForm";
import SiteAnalysis from "@/components/SiteAnalysis";
import CredentialBox from "@/components/CredentialBox";
import ApiTab from "@/components/ApiTab";
import UserCalculator from "@/components/UserCalculator";
import OwnershipBox, { type OwnershipData } from "@/components/OwnershipBox";
import ScenarioEditor, { type History } from "@/components/ScenarioEditor";
import type { Credential, LoadProfile, Project, Run, Scenario } from "@/lib/types";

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
  const [history, setHistory] = useState<History>({});
  const [basis, setBasis] = useState<{ text: string; users: number } | null>(null);
  const [own, setOwn] = useState<OwnershipData | null>(null);
  const loadOwn = useCallback(() => { fetch(`/api/projects/${id}/ownership`).then((r) => r.json()).then((j) => setOwn(j.hosts ? j : null)).catch(() => {}); }, [id]);
  useEffect(() => { if (tab === "load") loadOwn(); }, [tab, loadOwn, p?.scenarios.length, p?.baseUrl]);
  const limits = own ? own.effective : null; // the most users / seconds this project may use right now

  const refresh = useCallback(async () => {
    const [pr, rr] = await Promise.all([fetch(`/api/projects/${id}`).then((r) => r.json()), fetch(`/api/projects/${id}/runs`).then((r) => r.json())]);
    setP((cur) => (dirty && cur ? { ...pr, scenarios: cur.scenarios } : pr));
    setRuns(rr);
  }, [id, dirty]);

  const startProbe = async () => { await fetch(`/api/projects/${id}/probe`, { method: "POST" }); refresh(); };
  // first visit: check the site automatically
  useEffect(() => {
    (async () => {
      const pr: Project = await fetch(`/api/projects/${id}`).then((r) => r.json());
      setP(pr);
      if (!pr.probe && pr.discovery.status === "idle") await startProbe();
      else refresh();
    })();
  }, []); // eslint-disable-line
  useEffect(() => {
    if (tab !== "scenarios") return;
    fetch(`/api/projects/${id}/checklist`).then((r) => r.json()).then((rows: { id: string; history: History[string] }[]) => setHistory(Object.fromEntries(rows.map((x) => [x.id, x.history]))));
  }, [tab, id, runs.length]);
  useEffect(() => {
    if (p?.discovery.status !== "running" && p?.probe?.status !== "running") return;
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [p?.discovery.status, p?.probe?.status, refresh]);

  if (!p) return <p>Loading...</p>;
  const put = (body: Partial<Project>) => fetch(`/api/projects/${id}`, { method: "PUT", body: JSON.stringify(body) }).then((r) => r.json());
  const discovering = p.discovery.status === "running" || p.probe?.status === "running";
  const saveCredsAndAnalyse = async (credentials: Credential[]) => {
    setP(await put({ credentials }));
    await fetch(`/api/projects/${id}/discover`, { method: "POST" });
    refresh();
  };
  const reanalyse = async () => { await fetch(`/api/projects/${id}/discover`, { method: "POST" }); refresh(); };
  const lastRun = runs.find((r) => r.status === "finished" || r.status === "stopped");
  const repeat = async (prof: LoadProfile) => { const r = await (await fetch(`/api/projects/${id}/runs`, { method: "POST", body: JSON.stringify(prof) })).json(); location.href = `/runs/${r.id}`; };
  const enabled = p.scenarios.filter((s) => s.enabled).length;

  return (
    <>
      <p style={{ margin: "0 0 10px" }}><a className="btn sec" href="/">← All projects</a></p>
      <div className="panel">
        <div className="row nogrow" style={{ alignItems: "center", justifyContent: "space-between" }}>
          <div><h2 style={{ margin: 0 }}>{p.name}</h2><span className="muted">{p.baseUrl}</span></div>
          <div className="row nogrow">
            {p.restrictions.readOnly && <span className="pill mid">read-only</span>}
            <a className="btn sec" href={`/api/projects/${id}/report`} target="_blank">Open report</a>
            <a className="btn sec" href={`/api/projects/${id}/report?download=1`}>Download report</a>
          </div>
        </div>
        <div className="chips">
          <span className="chip"><b>{p.discovery.pages.length}</b>pages</span>
          <span className="chip"><b>{enabled}/{p.scenarios.length}</b>scenarios on</span>
          <span className="chip"><b>{p.credentials.length || "no"}</b>test user{p.credentials.length === 1 ? "" : "s"}</span>
          <span className="chip"><b>{runs.filter((r) => r.status === "finished" || r.status === "stopped").length}</b>test runs</span>
          {lastRun?.verdict && <span className={`chip`} style={{ background: lastRun.verdict.passed ? "color-mix(in srgb,var(--ok) 15%,var(--surface))" : "color-mix(in srgb,var(--bad) 15%,var(--surface))" }}><b>{lastRun.verdict.passed ? "PASS" : "FAIL"}</b>last run · p95 {lastRun.totals.p95Ms} ms · {lastRun.totals.errorRatePct}% errors</span>}
        </div>
        {p.restrictions.notes && <p className="warn" style={{ marginTop: 10 }}><b>Limitations:</b> {p.restrictions.notes}</p>}
      </div>

      <div className="stepper">
        {([
          ["discover", "Check site", p.probe?.status === "done" || (!p.probe && p.discovery.status === "done")],
          ["discover", "Analyse", p.discovery.status === "done"],
          ["scenarios", "Scenarios", enabled > 0],
          ["load", "Run test", runs.length > 0],
          ["load", "Report", runs.some((r) => r.status === "finished")],
        ] as const).map(([t, label, done], i, arr) => {
          const now = !done && arr.slice(0, i).every((x) => x[2]);
          return <button key={label} className={`step ${done ? "done" : now ? "now" : ""}`} onClick={() => setTab(t)}><i>{done ? "✓" : i + 1}</i><span>{label}</span></button>;
        })}
      </div>

      <div className="tabs">
        {([["discover", "1a. Discover website"], ["api", "1b. API import"], ["scenarios", `2. Scenarios (${enabled}/${p.scenarios.length})`], ["load", "3. Load test"], ["setup", "Setup & limits"]] as const).map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === "discover" && (
        <div className="panel">
          <h3>Step 1 - Check the site</h3>
          {((!p.probe && p.discovery.status === "idle") || p.probe?.status === "running") && <p>⏳ Opening the site to see whether it needs a login ...</p>}
          {!p.probe && p.discovery.status !== "idle" && <p>✅ The site was opened and analysed. {p.credentials.length ? "Test users were provided, so the login check was skipped." : ""}</p>}
          {p.probe?.status === "error" && (
            <>
              <p className="warn">{p.probe.reason}</p>
              <button onClick={startProbe}>Try again</button>
            </>
          )}
          {p.probe?.status === "done" && p.probe.needsLogin && (
            <p>🔒 <b>This site needs a login.</b> <span className="muted">{p.probe.reason}</span></p>
          )}
          {p.probe?.status === "done" && !p.probe.needsLogin && <p>🌐 <b>No login needed.</b> <span className="muted">{p.probe.reason}</span></p>}

          {p.probe?.status === "done" && p.probe.needsLogin && !p.credentials.length && (
            <div className="warn" style={{ margin: "10px 0" }}>
              <b>Step 2 - Add credentials.</b> The site can only be analysed after logging in. Enter a valid user and the app will log in and analyse the whole site automatically.
              <div style={{ marginTop: 10 }}><CredentialBox initial={[]} buttonLabel="Save & analyse site" onSave={saveCredsAndAnalyse} /></div>
            </div>
          )}
          {p.discovery.status === "done" && p.credentials.length > 0 && p.discovery.loginOk === false && (
            <div className="warn" style={{ margin: "10px 0" }}>
              <b>Login failed.</b> The app could not log in with these credentials, so only public pages were analysed. Check them and try again.
              <div style={{ marginTop: 10 }}><CredentialBox initial={p.credentials} buttonLabel="Save & analyse again" onSave={saveCredsAndAnalyse} /></div>
            </div>
          )}
          {p.probe?.optionalLogin && !p.credentials.length && (
            <details style={{ margin: "10px 0" }}>
              <summary>Also test logged-in areas? Add credentials (optional)</summary>
              <div style={{ marginTop: 8 }}><CredentialBox initial={[]} buttonLabel="Save & analyse again" onSave={saveCredsAndAnalyse} /></div>
            </details>
          )}

          {(discovering || p.discovery.log.length > 0 || p.discovery.pages.length > 0) && <h3 style={{ marginTop: 16 }}>{p.probe?.needsLogin ? "Step 3" : "Step 2"} - Analyse the site</h3>}
          {p.discovery.status === "error" && <p className="warn">Analysis failed - see the log below.</p>}
          {discovering && <p>⏳ Analysing: logging in, crawling pages, recording errors and building scenarios ...</p>}
          {p.probe?.status === "done" && (!p.probe.needsLogin || p.credentials.length > 0) && !discovering && (
            <button className="sec" onClick={reanalyse}>{p.discovery.pages.length ? "Re-analyse (find new scenarios)" : "Start analysis"}</button>
          )}
          {p.discovery.status === "done" && <SiteAnalysis p={p} />}
          {p.discovery.log.length > 0 && <details style={{ marginTop: 12 }} open={discovering || p.discovery.status === "error"}><summary>Analysis log</summary><div className="log" style={{ marginTop: 8 }}>{p.discovery.log.join("\n")}</div></details>}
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
          <div className="panel">
            <b>Scenario checklist</b>
            <p className="muted" style={{ margin: "4px 0 8px" }}>Re-analysing keeps your edits and only adds what is new. New scenarios are flagged <span className="pill bad" style={{ background: "#7c3aed" }}>NEW</span> until you review them; ones that vanished from the site are flagged instead of deleted. The dots show the result of the last runs.</p>
            <div className="row nogrow" style={{ alignItems: "center" }}>
              <button className="sec" disabled={discovering || dirty} onClick={reanalyse}>{discovering ? "Analysing..." : "Re-analyse site for new scenarios"}</button>
              <button className="sec" disabled={!p.scenarios.some((x) => x.isNew)} onClick={() => { setP({ ...p, scenarios: p.scenarios.map((x) => ({ ...x, isNew: false })) }); setDirty(true); }}>Mark all as reviewed</button>
              <span className="muted">{p.scenarios.filter((x) => x.isNew).length} new · {p.scenarios.filter((x) => x.gone).length} not found anymore · {p.scenarios.filter((x) => x.enabled).length} enabled</span>
            </div>
            {p.discovery.changes && (p.discovery.changes.added.length > 0 || p.discovery.changes.gone.length > 0 || p.discovery.changes.newSteps > 0) && (
              <p className="warn" style={{ marginTop: 10 }}>
                <b>Last analysis ({new Date(p.discovery.changes.at).toLocaleString()}):</b> {p.discovery.changes.added.length} new scenario(s), {p.discovery.changes.newSteps} new step(s) added to existing ones, {p.discovery.changes.gone.length} no longer found.
                {p.discovery.changes.added.length > 0 && <><br />New: {p.discovery.changes.added.join("; ")}</>}
                {p.discovery.changes.gone.length > 0 && <><br />Gone: {p.discovery.changes.gone.join("; ")}</>}
              </p>
            )}
          </div>
          <p className="muted">CRUD scenarios start disabled: review the payload, check the restrictions, then tick them on.</p>
          <ScenarioEditor history={history} scenarios={p.scenarios} onChange={(s: Scenario[]) => { setP({ ...p, scenarios: s }); setDirty(true); }} />
          <p><button disabled={!dirty} onClick={async () => { await put({ scenarios: p.scenarios }); setDirty(false); }}>{dirty ? "Save scenarios" : "Saved"}</button></p>
        </>
      )}

      {tab === "load" && (
        <>
          <div className="panel">
            <h3>Load profile</h3>
            <div className="row nogrow" style={{ marginBottom: 8 }}>{Object.entries(PRESETS).map(([k, v]) => <button key={k} className="sec" onClick={() => setProfile({ ...profile, ...v, users: Math.min(v.users ?? profile.users, limits?.users ?? 100000), durationSec: Math.min(v.durationSec ?? profile.durationSec, limits?.seconds ?? 100000) })}>{k}</button>)}</div>
            {own && <OwnershipBox id={id} data={own} onChange={loadOwn} />}
            <UserCalculator max={limits?.users ?? 100000} onUse={(u, text) => { setBasis({ text, users: u }); setProfile({ ...profile, users: u }); }} />
            <div style={{ background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
              <label style={{ marginTop: 0 }}>How many virtual users?</label>
              <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
                <input type="range" min={1} max={Math.max(limits?.users ?? 200, 1)} value={Math.min(profile.users, limits?.users ?? 200)} onChange={(e) => setProfile({ ...profile, users: +e.target.value })} style={{ flex: 1, minWidth: 180, padding: 0 }} />
                <input type="number" min={1} max={limits?.users ?? undefined} value={profile.users} onChange={(e) => setProfile({ ...profile, users: Math.max(1, Math.min(+e.target.value || 1, limits?.users ?? 100000)) })} style={{ width: 90 }} />
              </div>
              <div className="row nogrow" style={{ marginTop: 8 }}>
                {[1, 5, 10, 20, 50, 100, 200, 500].filter((n) => !limits || n <= limits.users).map((n) => <button key={n} className={profile.users === n ? "" : "sec"} style={{ padding: "3px 12px" }} onClick={() => setProfile({ ...profile, users: n })}>{n}</button>)}
              </div>
              <p className="muted" style={{ margin: "8px 0 0" }}>One virtual user behaves like one person browsing: it opens the pages one after another, pauses for the think time, and repeats. {profile.users} user{profile.users === 1 ? "" : "s"} means about {profile.users} {profile.users === 1 ? "person" : "people"} using the site at the same time.{limits ? ` Right now this project may use up to ${limits.users} users and ${limits.seconds} seconds per test.` : ""}</p>
              {profile.users > 100 && <p className="warn" style={{ marginTop: 8 }}>Large tests put real pressure on the site. Only use this on systems you own or have permission to test, and start smaller first.</p>}
            </div>
            <div className="row">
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
            <button disabled={!enabled || dirty} onClick={async () => { const r = await (await fetch(`/api/projects/${id}/runs`, { method: "POST", body: JSON.stringify({ ...profile, basis: basis && basis.users === profile.users ? basis.text : undefined }) })).json(); location.href = `/runs/${r.id}`; }}>Start load test</button>
            {lastRun && <button className="sec" style={{ marginLeft: 8 }} disabled={!enabled || dirty} onClick={() => repeat(lastRun.profile)}>Repeat last run ({lastRun.profile.users} users, {lastRun.profile.durationSec}s)</button>}
            {dirty && <span className="muted"> Save scenarios first.</span>}
          </div>
          <div className="panel">
            <h3>Previous runs</h3>
            <table><thead><tr><th>Started</th><th>Status</th><th>Users</th><th>Requests</th><th>Errors</th><th>p95</th><th>Verdict</th><th /></tr></thead>
              <tbody>{runs.map((r, i) => (
                <tr key={r.id}><td><a href={`/runs/${r.id}`}>{new Date(r.startedAt).toLocaleString()}</a></td><td>{r.status}</td><td>{r.profile.users}</td><td>{r.totals.requests}</td><td>{r.totals.errorRatePct}%</td><td>{r.totals.p95Ms} ms</td>
                  <td>{r.verdict ? <span className={`pill ${r.verdict.passed ? "ok" : "bad"}`}>{r.verdict.passed ? "PASS" : "FAIL"}</span> : "-"}</td>
                  <td>{runs[i + 1] && <a href={`/projects/${id}/compare?a=${runs[i + 1].id}&b=${r.id}`}>Compare with previous</a>}</td></tr>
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
