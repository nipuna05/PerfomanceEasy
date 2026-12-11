"use client";
import { useEffect, useState } from "react";

export default function OrgPage() {
  const [mode, setMode] = useState<"enter" | "create">("enter");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [created, setCreated] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [key, setKey] = useState("");
  const [needsKey, setNeedsKey] = useState(false);
  useEffect(() => { fetch("/api/org/config").then((r) => r.json()).then((j) => setNeedsKey(!!j.createNeedsKey)); }, []);

  const enter = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/org/enter", { method: "POST", body: JSON.stringify({ code }) });
    const j = await r.json(); setBusy(false);
    if (!r.ok) return setErr(j.error);
    location.href = "/";
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/org/create", { method: "POST", body: JSON.stringify({ name, key }) });
    const j = await r.json(); setBusy(false);
    if (!r.ok) return setErr(j.error || "Could not create the organization.");
    setCreated(j.code);
  };

  if (created)
    return (
      <div className="panel" style={{ maxWidth: 560, margin: "40px auto", textAlign: "center" }}>
        <h2>Your organization is ready 🎉</h2>
        <p className="muted">This is your organization code. Anyone who has it can open all of this organization&apos;s projects, runs and history. Share it only with your team.</p>
        <div style={{ font: "700 26px Consolas,monospace", letterSpacing: 2, background: "var(--brand-soft)", border: "2px dashed var(--brand)", borderRadius: 12, padding: "16px 10px", margin: "14px 0", userSelect: "all" }}>{created}</div>
        <div className="row nogrow" style={{ justifyContent: "center" }}>
          <button className="sec" onClick={() => { navigator.clipboard?.writeText(created); setCopied(true); }}>{copied ? "Copied ✓" : "Copy code"}</button>
          <button onClick={() => (location.href = "/")}>Continue</button>
        </div>
        <p className="muted" style={{ marginTop: 14 }}>You can view the code again any time from the organization menu at the top right.</p>
      </div>
    );

  return (
    <div className="panel" style={{ maxWidth: 520, margin: "40px auto" }}>
      <h2>Organization</h2>
      <p className="muted">Each organization has its own code. Enter it to open that organization&apos;s projects and test history.</p>
      <div className="tabs" style={{ width: "100%" }}>
        <button className={mode === "enter" ? "on" : ""} style={{ flex: 1 }} onClick={() => { setMode("enter"); setErr(""); }}>I have a code</button>
        <button className={mode === "create" ? "on" : ""} style={{ flex: 1 }} onClick={() => { setMode("create"); setErr(""); }}>Create a new organization</button>
      </div>
      {err && <p className="warn" style={{ marginBottom: 10 }}>{err}</p>}
      {mode === "enter" ? (
        <form onSubmit={enter}>
          <label>Organization code</label>
          <input autoFocus required placeholder="ORG-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} style={{ fontFamily: "Consolas,monospace", letterSpacing: 1 }} />
          <p style={{ marginTop: 14 }}><button disabled={busy || !code.trim()}>{busy ? "Checking..." : "Open organization"}</button></p>
        </form>
      ) : (
        <form onSubmit={create}>
          <label>Organization name</label>
          <input autoFocus required placeholder="e.g. QA Team, Acme Ltd" value={name} onChange={(e) => setName(e.target.value)} />
          {needsKey && (<><label>Admin key</label><input required type="password" placeholder="Given by the person who runs this server" value={key} onChange={(e) => setKey(e.target.value)} /></>)}
          <p className="muted" style={{ marginTop: 8 }}>A secret code is generated for it. You will see the code next.</p>
          <p style={{ marginTop: 10 }}><button disabled={busy || !name.trim()}>{busy ? "Creating..." : "Create organization & get code"}</button></p>
        </form>
      )}
    </div>
  );
}
