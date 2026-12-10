"use client";
import { useEffect, useState } from "react";
import ProjectForm, { emptyDraft } from "@/components/ProjectForm";
import type { Project } from "@/lib/types";

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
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
        {!projects.length && !creating && <p className="muted">No projects yet. Create one, give it a URL and credentials, and the app will discover pages and build test scenarios for you.</p>}
        {projects.map((p) => (
          <p key={p.id}>
            <a href={`/projects/${p.id}`}><b>{p.name}</b></a> <span className="muted">{p.baseUrl} · {p.scenarios.length} scenarios · {p.discovery.pages.length} pages</span>
            {p.restrictions.readOnly && <span className="pill mid" style={{ marginLeft: 6 }}>read-only</span>}
          </p>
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
