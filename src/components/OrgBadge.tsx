"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function OrgBadge() {
  const path = usePathname();
  const [org, setOrg] = useState<{ name: string; code: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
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
