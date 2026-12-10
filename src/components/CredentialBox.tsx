"use client";
import { useState } from "react";
import type { Credential } from "@/lib/types";

export default function CredentialBox({ initial, buttonLabel, onSave }: { initial: Credential[]; buttonLabel: string; onSave: (c: Credential[]) => Promise<void> }) {
  const [list, setList] = useState<Credential[]>(initial.length ? initial : [{ id: "", label: "User 1", username: "", password: "" }]);
  const [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<Credential>) => setList(list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const valid = list.some((c) => c.username && c.password);
  return (
    <div>
      <p className="muted">Add one user per role you want to test (admin, normal user ...). Each user logs in separately.</p>
      {list.map((c, i) => (
        <div className="row" key={i} style={{ marginBottom: 6 }}>
          <input placeholder="Label (e.g. Admin)" value={c.label} onChange={(e) => set(i, { label: e.target.value })} />
          <input placeholder="Username / email" value={c.username} onChange={(e) => set(i, { username: e.target.value })} />
          <input type="password" placeholder="Password" value={c.password} onChange={(e) => set(i, { password: e.target.value })} />
          {list.length > 1 && <button type="button" className="sec" style={{ flex: "none" }} onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</button>}
        </div>
      ))}
      <div className="row nogrow">
        <button type="button" className="sec" onClick={() => setList([...list, { id: "", label: `User ${list.length + 1}`, username: "", password: "" }])}>+ Add another user</button>
        <button type="button" disabled={!valid || busy} onClick={async () => { setBusy(true); try { await onSave(list.filter((c) => c.username)); } finally { setBusy(false); } }}>{busy ? "Saving..." : buttonLabel}</button>
      </div>
    </div>
  );
}
