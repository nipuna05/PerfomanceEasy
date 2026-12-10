"use client";
import { useState } from "react";
import type { Credential, Project, Restrictions } from "@/lib/types";

type Draft = Pick<Project, "name" | "baseUrl" | "maxPages" | "maxDepth"> & { loginUrl?: string; credentials: Credential[]; restrictions: Restrictions };

export const emptyDraft = (): Draft => ({
  name: "", baseUrl: "", loginUrl: "", maxPages: 25, maxDepth: 3,
  credentials: [],
  restrictions: { readOnly: true, excludePaths: [], noCrudPaths: [], notes: "" },
});

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export default function ProjectForm({ initial, submitLabel, onSubmit }: { initial: Draft; submitLabel: string; onSubmit: (d: Draft) => Promise<void> | void }) {
  const [d, setD] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(initial.credentials.length > 0);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setR = <K extends keyof Restrictions>(k: K, v: Restrictions[K]) => set("restrictions", { ...d.restrictions, [k]: v });
  const setCred = (i: number, patch: Partial<Credential>) => set("credentials", d.credentials.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  return (
    <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSubmit({ ...d, credentials: needsLogin ? d.credentials.filter((c) => c.username) : [] }); } finally { setBusy(false); } }}>
      <div className="panel">
        <h3>Target</h3>
        <div className="row">
          <div><label>Project name</label><input required value={d.name} onChange={(e) => set("name", e.target.value)} /></div>
          <div><label>Website URL</label><input required placeholder="https://app.example.com" value={d.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} /></div>
          <div><label>Login page URL (optional)</label><input placeholder="auto-detected if empty" value={d.loginUrl ?? ""} onChange={(e) => set("loginUrl", e.target.value)} /></div>
        </div>
        <div className="row">
          <div><label>Max pages to crawl</label><input type="number" min={1} max={200} value={d.maxPages} onChange={(e) => set("maxPages", +e.target.value)} /></div>
          <div><label>Max link depth</label><input type="number" min={0} max={8} value={d.maxDepth} onChange={(e) => set("maxDepth", +e.target.value)} /></div>
        </div>
      </div>

      <div className="panel">
        <h3>Users (credentials)</h3>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={needsLogin} onChange={(e) => {
            setNeedsLogin(e.target.checked);
            if (e.target.checked && !d.credentials.length) set("credentials", [{ id: "", label: "User 1", username: "", password: "" }]);
          }} />
          This site needs a login
        </label>
        {!needsLogin && <p className="muted">No login: the app tests the public pages only. You can turn this on later in Setup.</p>}
        {needsLogin && (
          <>
            <p className="muted">Each credential logs in separately. Virtual users are spread across them, so add one per role (admin, normal user ...). Stored locally in plain text.</p>
            {d.credentials.map((c, i) => (
              <div className="row" key={i} style={{ marginBottom: 6 }}>
                <input placeholder="Label (e.g. Admin)" value={c.label} onChange={(e) => setCred(i, { label: e.target.value })} />
                <input placeholder="Username / email" value={c.username} onChange={(e) => setCred(i, { username: e.target.value })} />
                <input type="password" placeholder="Password" value={c.password} onChange={(e) => setCred(i, { password: e.target.value })} />
                <button type="button" className="sec" style={{ flex: "none" }} onClick={() => set("credentials", d.credentials.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            <button type="button" className="sec" onClick={() => set("credentials", [...d.credentials, { id: "", label: `User ${d.credentials.length + 1}`, username: "", password: "" }])}>+ Add user</button>
          </>
        )}
      </div>

      <div className="panel">
        <h3>Limitations &amp; restrictions</h3>
        <p className="muted">Some pages should never get create / update / delete traffic. These rules apply to crawling, scenario generation and the load run itself.</p>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={d.restrictions.readOnly} onChange={(e) => setR("readOnly", e.target.checked)} />
          Read-only mode: never send POST / PUT / PATCH / DELETE (page navigation only)
        </label>
        <div className="row">
          <div>
            <label>Never touch these URLs (one per line, * = wildcard)</label>
            <textarea placeholder={"/admin/*\n/payment\n/logout"} value={d.restrictions.excludePaths.join("\n")} onChange={(e) => setR("excludePaths", lines(e.target.value))} />
          </div>
          <div>
            <label>No CRUD on these URLs - GET only (one per line)</label>
            <textarea placeholder={"/orders*\n/api/customers*"} value={d.restrictions.noCrudPaths.join("\n")} onChange={(e) => setR("noCrudPaths", lines(e.target.value))} />
          </div>
        </div>
        <label>Other limitations / notes (shown in the report)</label>
        <textarea placeholder="e.g. Production system - keep below 20 users, avoid 9-5 office hours, no emails may be triggered" value={d.restrictions.notes} onChange={(e) => setR("notes", e.target.value)} />
      </div>

      <button disabled={busy}>{busy ? "Saving..." : submitLabel}</button>
    </form>
  );
}
