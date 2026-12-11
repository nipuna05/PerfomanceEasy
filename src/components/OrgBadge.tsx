"use client";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface SyncStatus { connected: boolean; serverUrl?: string; includePasswords?: boolean; lastSync?: string; lastResult?: { ok: boolean; message: string } }

export default function OrgBadge() {
  const path = usePathname();
  const [org, setOrg] = useState<{ name: string; code: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
  const [sync, setSync] = useState<SyncStatus>({ connected: false });
  const [syncing, setSyncing] = useState(false);
  const loadSync = useCallback(() => fetch("/api/sync-client/status").then((r) => (r.ok ? r.json() : { connected: false })).then(setSync), []);
  const syncNow = useCallback(async () => { setSyncing(true); await fetch("/api/sync-client/now", { method: "POST" }).catch(() => {}); await loadSync(); setSyncing(false); }, [loadSync]);
  // keep in step with the server automatically: on open, then every minute
  useEffect(() => {
    loadSync().then(() => {});
    const t = setInterval(() => { if (document.visibilityState === "visible") syncNow(); }, 60000);
    return () => clearInterval(t);
  }, [path, loadSync, syncNow]);
  useEffect(() => { fetch("/api/org").then((r) => (r.ok ? r.json() : null)).then(setOrg); }, [path]);
  if (!org) return null;
  return (
    <div style={{ position: "relative", marginRight: 10 }}>
      <button className="sec" style={{ padding: "5px 12px", background: "rgba(255,255,255,.1)", color: "#fff", border: "1px solid rgba(255,255,255,.25)" }} onClick={() => setOpen(!open)}>🏢 {org.name} ▾</button>
      {open && (
        <div className="panel" style={{ position: "absolute", right: 0, top: 42, width: 290, color: "var(--text)", zIndex: 30, padding: 14 }}>
          <b>{org.name}</b>
          <p className="muted" style={{ margin: "6px 0" }}>Organization code</p>
          <div style={{ font: "700 14px Consolas,monospace", background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", userSelect: "all" }}>{show ? org.code : "ORG-••••-••••-••••"}</div>
          {sync.connected && (
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
              <b>Sync</b> <span className={`pill ${sync.lastResult?.ok === false ? "bad" : "ok"}`}>{sync.lastResult?.ok === false ? "problem" : "on"}</span>
              <p className="muted" style={{ margin: "4px 0" }}>{(sync.serverUrl || "").replace(/^https?:\/\//, "")}<br />{sync.lastResult?.ok === false ? sync.lastResult.message : sync.lastSync ? `Last synced ${new Date(sync.lastSync).toLocaleTimeString()}` : "Not synced yet"}</p>
              <label style={{ display: "flex", gap: 6, alignItems: "center", margin: "4px 0" }}><input type="checkbox" checked={!!sync.includePasswords} onChange={async (e) => { await fetch("/api/sync-client/status", { method: "PUT", body: JSON.stringify({ includePasswords: e.target.checked }) }); loadSync(); }} />Send saved passwords</label>
              <div className="row nogrow"><button className="sec" disabled={syncing} onClick={syncNow}>{syncing ? "Syncing..." : "Sync now"}</button>
                <button className="sec" onClick={async () => { await fetch("/api/sync-client/disconnect", { method: "POST" }); loadSync(); }}>Disconnect</button></div>
            </div>
          )}
          <div className="row nogrow" style={{ marginTop: 10 }}>
            <button className="sec" onClick={() => setShow(!show)}>{show ? "Hide" : "Show code"}</button>
            {show && <button className="sec" onClick={() => navigator.clipboard?.writeText(org.code)}>Copy</button>}
            <button className="danger" onClick={async () => { await fetch("/api/org/leave", { method: "POST" }); location.href = "/org"; }}>Switch</button>
          </div>
        </div>
      )}
    </div>
  );
}
