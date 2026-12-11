"use client";
import { useState } from "react";

interface OrgRow { name: string; createdAt: string; tier: string; projects: number; profile: { person: string; email: string; company: string; teamSize: string; testKind: string; site: string } | null }
interface Invite { id: string; code: string; note: string; createdAt: string; expiresAt?: string; usedAt?: string }

export default function AdminPage() {
  const [key, setKey] = useState("");
  const [list, setList] = useState<Invite[] | null>(null);
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [note, setNote] = useState("");
  const [days, setDays] = useState("7");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");

  const call = async (path: string, init: RequestInit = {}) => {
    const r = await fetch(path, { ...init, headers: { "x-pe-admin": key, "content-type": "application/json" } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Request failed");
    return j;
  };
  const load = async () => { try { setErr(""); setList(await call("/api/admin/invites")); setOrgs(await call("/api/admin/orgs")); } catch (e) { setErr((e as Error).message); setList(null); } };
  const make = async () => { try { setErr(""); await call("/api/admin/invites", { method: "POST", body: JSON.stringify({ note, days: Number(days) || 0 }) }); setNote(""); await load(); } catch (e) { setErr((e as Error).message); } };
  const del = async (id: string) => { try { await call(`/api/admin/invites/${id}`, { method: "DELETE" }); await load(); } catch (e) { setErr((e as Error).message); } };
  const copy = (code: string) => { navigator.clipboard?.writeText(code); setCopied(code); setTimeout(() => setCopied(""), 1500); };
  const state = (i: Invite) => i.usedAt ? "used" : i.expiresAt && Date.parse(i.expiresAt) < Date.now() ? "expired" : "unused";

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <h1>Admin</h1>
      <p className="muted">Invite codes are for servers that are not open to self sign-up: an invite code lets one new team create its organization. It works once, then stops. Share the invite code, never the admin key.</p>
      {err && <p className="warn">{err}</p>}
      {list === null ? (
        <div className="card">
          <label>Admin key</label>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} placeholder="The PE_ADMIN_KEY of this server" />
          <button style={{ marginTop: 10 }} onClick={load} disabled={!key}>Open admin page</button>
        </div>
      ) : (
        <>
          <div className="cards" style={{ marginBottom: 16 }}>
            <div className="card"><b>{orgs.length}</b>organizations</div>
            <div className="card"><b>{orgs.reduce((a, o) => a + o.projects, 0)}</b>projects in total</div>
            <div className="card"><b>{orgs.filter((o) => Date.now() - Date.parse(o.createdAt) < 7 * 86400000).length}</b>new this week</div>
            <div className="card"><b>{list.filter((i) => !i.usedAt && !(i.expiresAt && Date.parse(i.expiresAt) < Date.now())).length}</b>unused invites</div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}>
            <b>New invite code</b>
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              <input style={{ flex: 2, minWidth: 180 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who is it for? (e.g. QA team Colombo)" />
              <select value={days} onChange={(e) => setDays(e.target.value)}>
                <option value="1">expires in 1 day</option><option value="7">expires in 7 days</option>
                <option value="30">expires in 30 days</option><option value="0">never expires</option>
              </select>
              <button onClick={make}>Create invite</button>
            </div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}>
            <table>
              <thead><tr><th>Invite code</th><th>For</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {list.length === 0 && <tr><td colSpan={4} className="muted">No invites yet.</td></tr>}
                {list.map((i) => (
                  <tr key={i.id}>
                    <td><code>{i.code}</code></td>
                    <td>{i.note || "—"}</td>
                    <td>{state(i) === "unused" ? <span className="pill">unused{i.expiresAt ? `, until ${i.expiresAt.slice(0, 10)}` : ""}</span> : state(i)}{i.usedAt ? ` ${i.usedAt.slice(0, 10)}` : ""}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {state(i) === "unused" && <button className="ghost" onClick={() => copy(i.code)}>{copied === i.code ? "Copied" : "Copy"}</button>}{" "}
                      <button className="danger" onClick={() => del(i.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card">
            <b>Organizations ({orgs.length})</b>
            <table>
              <thead><tr><th>Created</th><th>Organization</th><th>Who</th><th>Tests</th><th>Projects</th></tr></thead>
              <tbody>
                {orgs.length === 0 && <tr><td colSpan={5} className="muted">None yet.</td></tr>}
                {orgs.map((o, i) => (
                  <tr key={i}>
                    <td>{o.createdAt.slice(0, 10)}</td>
                    <td><b>{o.name}</b>{o.tier === "signup" ? "" : <span className="muted"> (made by admin)</span>}</td>
                    <td>{o.profile ? <>{o.profile.person}<br /><span className="muted">{o.profile.email} · {o.profile.company} · {o.profile.teamSize}</span></> : "—"}</td>
                    <td>{o.profile ? <>{o.profile.testKind}<br /><span className="muted">{o.profile.site}</span></> : "—"}</td>
                    <td>{o.projects}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
