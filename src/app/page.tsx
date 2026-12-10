"use client";
import { useEffect, useState } from "react";
import ProjectForm, { emptyDraft } from "@/components/ProjectForm";
import type { Project } from "@/lib/types";

export default function Home() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");
  const load = () => fetch("/api/projects").then((r) => r.json()).then(setProjects);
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
          <div className="empty"><b>No projects yet</b>Add a website or API address. The app checks if it needs a login, analyses it and builds the test scenarios for you.<br /><br /><button onClick={() => setCreating(true)}>+ Create your first project</button></div>
        )}
        {projects?.map((p) => (
          <div className="proj" key={p.id}>
            <div className="meta">
              <a className="name" href={`/projects/${p.id}`}>{p.name}</a>
              <div className="muted">{p.baseUrl} · {p.discovery.pages.length} pages · {p.scenarios.length} scenarios</div>
            </div>
            {p.restrictions.readOnly && <span className="pill mid">read-only</span>}
            {p.credentials.length > 0 && <span className="pill" style={{ background: "#6366f1" }}>{p.credentials.length} user{p.credentials.length > 1 ? "s" : ""}</span>}
            <a className="btn sec" href={`/projects/${p.id}`}>Open</a>
          </div>
        ))}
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
