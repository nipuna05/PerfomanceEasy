"use client";
import { useState } from "react";
import type { ApiAuth, Project } from "@/lib/types";

export default function ApiTab({ p, onProject }: { p: Project; onProject: (p: Project) => void }) {
  const [auth, setAuth] = useState<ApiAuth>(p.apiAuth);
  const [kind, setKind] = useState<"openapi" | "postman">("openapi");
  const [source, setSource] = useState<"url" | "text">("url");
  const [value, setValue] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const a = <K extends keyof ApiAuth>(k: K, v: ApiAuth[K]) => setAuth({ ...auth, [k]: v });

  const saveAuth = async () => {
    const r = await fetch(`/api/projects/${p.id}`, { method: "PUT", body: JSON.stringify({ apiAuth: auth }) });
    onProject(await r.json());
    setMsg("API authentication saved.");
  };
  const doImport = async () => {
    setBusy(true); setMsg("");
    const r = await fetch(`/api/projects/${p.id}/import-api`, { method: "POST", body: JSON.stringify({ kind, source, value, baseUrl }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setMsg(`Import failed: ${j.error}`);
    onProject(j.project);
    setMsg(`Imported ${j.endpoints} endpoints into ${j.scenarios} scenarios${j.skipped ? ` (${j.skipped} skipped by restrictions)` : ""}. Go to "Scenarios" to review.`);
  };

  return (
    <>
      <div className="panel">
        <h3>API authentication</h3>
        <p className="muted">Applied to every scenario that is marked "needs login". For "login endpoint", each user in Setup gets their own token.</p>
        <div className="row">
          <div><label>Type</label>
            <select value={auth.type} onChange={(e) => a("type", e.target.value as ApiAuth["type"])}>
              <option value="none">None / cookies from website login</option><option value="bearer">Bearer token</option>
              <option value="header">API key header</option><option value="login">Login endpoint (token per user)</option>
            </select></div>
          {auth.type === "bearer" && <div><label>Token</label><input value={auth.token ?? ""} onChange={(e) => a("token", e.target.value)} /></div>}
          {auth.type === "header" && <><div><label>Header name</label><input placeholder="X-API-Key" value={auth.headerName ?? ""} onChange={(e) => a("headerName", e.target.value)} /></div>
            <div><label>Header value</label><input value={auth.headerValue ?? ""} onChange={(e) => a("headerValue", e.target.value)} /></div></>}
        </div>
        {auth.type === "login" && (
          <div className="row">
            <div><label>Login URL (POST)</label><input placeholder="https://api.example.com/auth/login" value={auth.loginUrl ?? ""} onChange={(e) => a("loginUrl", e.target.value)} /></div>
            <div><label>Token path in response</label><input placeholder="data.accessToken" value={auth.tokenPath ?? ""} onChange={(e) => a("tokenPath", e.target.value)} /></div>
            <div><label>Login body (JSON)</label><textarea placeholder='{"username":"{{username}}","password":"{{password}}"}' value={auth.loginBody ?? ""} onChange={(e) => a("loginBody", e.target.value)} /></div>
          </div>
        )}
        <button style={{ marginTop: 8 }} onClick={saveAuth}>Save authentication</button>
      </div>

      <div className="panel">
        <h3>Import API endpoints</h3>
        <p className="muted">Free formats only: OpenAPI / Swagger (JSON or YAML) and Postman collections. GET endpoints become enabled read scenarios. Create / update / delete endpoints are added disabled, and are left out entirely in read-only mode or on no-CRUD paths.</p>
        <div className="row">
          <div><label>Format</label><select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="openapi">OpenAPI / Swagger</option><option value="postman">Postman collection</option></select></div>
          <div><label>Source</label><select value={source} onChange={(e) => setSource(e.target.value as typeof source)}><option value="url">Spec URL</option><option value="text">Paste content</option></select></div>
          <div><label>API base URL (optional override)</label><input placeholder="https://api.example.com" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} /></div>
        </div>
        <label>{source === "url" ? "URL of swagger.json / openapi.yaml" : "Paste JSON or YAML"}</label>
        {source === "url" ? <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://api.example.com/swagger/v1/swagger.json" /> : <textarea style={{ minHeight: 160 }} value={value} onChange={(e) => setValue(e.target.value)} />}
        <button style={{ marginTop: 8 }} disabled={busy || !value} onClick={doImport}>{busy ? "Importing..." : "Import & generate scenarios"}</button>
        {msg && <p className="warn" style={{ marginTop: 10 }}>{msg}</p>}
      </div>
    </>
  );
}
