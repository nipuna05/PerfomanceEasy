"use client";
import { useState } from "react";

export interface OwnershipData {
  hosts: { host: string; verified: boolean }[]; path: string; capped: boolean; allVerified: boolean;
  base: { users: number; seconds: number }; verified: { users: number; seconds: number }; effective: { users: number; seconds: number };
}

/** Lets a user prove they own the site so they can choose a bigger test. */
export default function OwnershipBox({ id, data, onChange }: { id: string; data: OwnershipData; onChange: () => void }) {
  const [open, setOpen] = useState<Record<string, { fileUrl: string; body: string }>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  if (!data.capped) return null;

  const call = async (action: string, host: string) => {
    setBusy(host + action);
    const r = await fetch(`/api/projects/${id}/ownership`, { method: "POST", body: JSON.stringify({ action, host }) });
    const j = await r.json(); setBusy("");
    return { ok: r.ok, j };
  };
  const start = async (host: string) => { const { j } = await call("start", host); setOpen((o) => ({ ...o, [host]: { fileUrl: j.fileUrl, body: j.body } })); };
  const check = async (host: string) => { const { ok, j } = await call("verify", host); setMsg((m) => ({ ...m, [host]: j.message || j.error })); if (ok) onChange(); };

  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px", marginBottom: 12, background: data.allVerified ? "color-mix(in srgb,var(--ok) 10%,var(--surface))" : "var(--surface)" }}>
      <b>{data.allVerified ? "✔ Ownership proven: you can use up to " + data.verified.users + " users" : `Want more than ${data.base.users} users?`}</b>
      <p className="muted" style={{ margin: "4px 0 8px" }}>
        {data.allVerified
          ? `Tests of these sites can use up to ${data.verified.users} users and ${data.verified.seconds} seconds.`
          : `Until you prove you own the site, tests are limited to ${data.base.users} users and ${data.base.seconds} seconds, so nobody can aim a big test at someone else's site. Prove ownership to use up to ${data.verified.users} users and ${data.verified.seconds} seconds.`}
      </p>
      {data.hosts.map((h) => (
        <div key={h.host} style={{ padding: "6px 0", borderTop: "1px solid var(--border)" }}>
          <div className="row nogrow" style={{ alignItems: "center", justifyContent: "space-between" }}>
            <span><code>{h.host}</code> {h.verified ? <span className="pill ok">verified</span> : <span className="pill mid">not verified</span>}</span>
            {!h.verified && !open[h.host] && <button className="sec" disabled={!!busy} onClick={() => start(h.host)}>Prove I own this site</button>}
          </div>
          {!h.verified && open[h.host] && (
            <div style={{ marginTop: 8 }}>
              <ol style={{ margin: "0 0 8px", paddingLeft: 20, lineHeight: 1.7 }}>
                <li>Create a plain text file that opens at this address:<br /><code>{open[h.host].fileUrl}</code></li>
                <li>Put exactly this one line inside it:<br /><code style={{ userSelect: "all", background: "var(--surface2)", padding: "2px 6px", borderRadius: 6 }}>{open[h.host].body}</code></li>
                <li>Press <b>Check now</b>. (If you cannot add files to the site, ask whoever runs it.)</li>
              </ol>
              <button disabled={!!busy} onClick={() => check(h.host)}>{busy === h.host + "verify" ? "Checking..." : "Check now"}</button>
              {msg[h.host] && <p className="warn" style={{ marginTop: 8 }}>{msg[h.host]}</p>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
