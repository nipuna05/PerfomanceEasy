"use client";
import { useEffect, useState } from "react";
import ProjectForm, { emptyDraft } from "@/components/ProjectForm";
import type { Project, Run } from "@/lib/types";

export default function Home() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");
  const [last, setLast] = useState<Record<string, Omit<Run, "steps"> | undefined>>({});
  const load = async () => {
    const list: Project[] = await fetch("/api/projects").then((r) => r.json());
    setProjects(list);
    const entries = await Promise.all(list.map(async (p) => {
      const runs: Omit<Run, "steps">[] = await fetch(`/api/projects/${p.id}/runs`).then((r) => r.json()).catch(() => []);
      return [p.id, runs.find((x) => x.status === "finished" || x.status === "stopped")] as const;
    }));
    setLast(Object.fromEntries(entries));
  };
  const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  useEffect(() => { load(); }, []);

  return (
    <>
      <div className="panel">
        <div className="row nogrow" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>Projects</h2>
          <button onClick={() => setCreating(!creating)}>{creating ? "Cancel" : "+ New project"}</button>
        </div>
        {projects === null && <p className="muted">Loading...</p>}
        {projects?.length === 0 && !creating && (
          <div style={{ padding: "18px 6px" }}>
            <h3 style={{ marginBottom: 4 }}>👋 You are in. Let&apos;s test your first website</h3>
            <p className="muted" style={{ marginTop: 0 }}>This organization has no projects yet. A project is one website or API you want to test.</p>
            <ol style={{ lineHeight: 2, paddingLeft: 20, margin: "10px 0 16px" }}>
              <li>Click <b>Create your first project</b> and paste the website address (and a test user if the site needs a login).</li>
              <li>The app opens the site, tells you if it needs a login, then analyses every page it can find.</li>
              <li>Review the tests it built, press <b>Start load test</b>, then open the report.</li>
            </ol>
            <button onClick={() => setCreating(true)}>+ Create your first project</button>
            <p className="muted" style={{ marginTop: 14 }}>Tip: your organization code is in the 🏢 menu (top right). Share it so teammates see the same projects. <a href="https://nipuna05.github.io/PerfomanceEasy/#tour" target="_blank" rel="noreferrer">Watch the video tour</a></p>
          </div>
        )}
        {projects?.map((p) => {
          const lr = last[p.id];
          return (
            <div className="proj" key={p.id}>
              <div className="meta">
                <a className="name" href={`/projects/${p.id}`}>{p.name}</a>
                <div className="muted">{p.baseUrl} · {p.discovery.pages.length} pages · {p.scenarios.length} scenarios</div>
              </div>
              {lr?.verdict ? (
                <div className="stat">
                  <span className={`pill ${lr.verdict.passed ? "ok" : "bad"}`} style={{ alignSelf: "center" }}>{lr.verdict.passed ? "PASS" : "FAIL"}</span>
                  <div><b>{lr.totals.p95Ms} ms</b>p95</div>
                  <div><b>{lr.totals.errorRatePct}%</b>errors</div>
                  <div><b>{ago(lr.startedAt)}</b>last run</div>
                </div>
              ) : <span className="muted">No test run yet</span>}
              {p.restrictions.readOnly && <span className="pill mid">read-only</span>}
              {p.credentials.length > 0 && <span className="pill" style={{ background: "#6366f1" }}>{p.credentials.length} user{p.credentials.length > 1 ? "s" : ""}</span>}
              <a className="btn sec" href={`/projects/${p.id}`}>Open</a>
            </div>
          );
        })}
      </div>
      {creating && (
        <>
          {err && <div className="warn">{err}</div>}
          <ProjectForm initial={emptyDraft()} submitLabel="Create project" onSubmit={async (d) => {
            const r = await fetch("/api/projects", { method: "POST", body: JSON.stringify({ ...d, credentials: d.credentials.filter((c) => c.username) }) });
            const j = await r.json();
            if (!r.ok) return setErr(j.error);
            location.href = `/projects/${j.id}`;
          }} />
        </>
      )}
    </>
  );
}
