"use client";
import { useState } from "react";
import type { Scenario, Step } from "@/lib/types";

const uid = () => Math.random().toString(36).slice(2, 10);

export type History = Record<string, { runId: string; at: string; result: "pass" | "slow" | "fail" }[]>;
const DOT = { pass: "#16a34a", slow: "#ca8a04", fail: "#dc2626" } as const;

export default function ScenarioEditor({ scenarios, onChange, history = {} }: { scenarios: Scenario[]; onChange: (s: Scenario[]) => void; history?: History }) {
  const [open, setOpen] = useState<string | null>(null);
  const upd = (id: string, patch: Partial<Scenario>) => onChange(scenarios.map((s) => (s.id === id ? { ...s, ...patch, generated: false } : s)));
  const updStep = (sid: string, stid: string, patch: Partial<Step>) =>
    upd(sid, { steps: scenarios.find((s) => s.id === sid)!.steps.map((x) => (x.id === stid ? { ...x, ...patch } : x)) });

  return (
    <div>
      {scenarios.map((s) => (
        <div className="panel" key={s.id}>
          <div className="row nogrow" style={{ alignItems: "center" }}>
            <input type="checkbox" checked={s.enabled} onChange={(e) => upd(s.id, { enabled: e.target.checked })} title="Include in load test" />
            <b style={{ flex: 1, opacity: s.gone ? 0.5 : 1 }}>{s.name}</b>
            {s.isNew && <span className="pill bad" style={{ background: "#7c3aed" }}>NEW</span>}
            {s.gone && <span className="pill mid">NOT FOUND ANYMORE</span>}
            <span title="Results of the last runs, newest first (green pass, yellow slow, red fail)" style={{ display: "inline-flex", gap: 3 }}>
              {(history[s.id] ?? []).length === 0 ? <span className="muted">not run yet</span> : (history[s.id] ?? []).map((h) => (
                <a key={h.runId} href={`/runs/${h.runId}`} title={`${h.result} - ${new Date(h.at).toLocaleString()}`} style={{ width: 12, height: 12, borderRadius: 99, background: DOT[h.result], display: "inline-block" }} />
              ))}
            </span>
            <span className={`pill ${s.type === "crud" ? "bad" : "ok"}`}>{s.type}</span>
            <span className="muted">{s.steps.length} steps</span>
            <button className="sec" onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? "Close" : "Edit"}</button>
            <button className="danger" onClick={() => onChange(scenarios.filter((x) => x.id !== s.id))}>Delete</button>
          </div>
          {s.note && <p className="muted" style={{ margin: "6px 0 0" }}>{s.note}</p>}
          {open === s.id && (
            <div style={{ marginTop: 10 }}>
              <div className="row">
                <div><label>Name</label><input value={s.name} onChange={(e) => upd(s.id, { name: e.target.value })} /></div>
                <div><label>Weight (share of users)</label><input type="number" min={1} value={s.weight} onChange={(e) => upd(s.id, { weight: +e.target.value })} /></div>
                <div><label>Needs login</label>
                  <select value={String(s.requiresLogin)} onChange={(e) => upd(s.id, { requiresLogin: e.target.value === "true" })}><option value="true">Yes - use logged-in session</option><option value="false">No - anonymous</option></select></div>
              </div>
              <table>
                <thead><tr><th>Method</th><th>URL</th><th>Body</th><th>Think ms</th><th /></tr></thead>
                <tbody>
                  {s.steps.map((st) => (
                    <tr key={st.id}>
                      <td><select value={st.method} onChange={(e) => updStep(s.id, st.id, { method: e.target.value as Step["method"] })}>{["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => <option key={m}>{m}</option>)}</select></td>
                      <td><input value={st.url} onChange={(e) => updStep(s.id, st.id, { url: e.target.value })} /></td>
                      <td><textarea style={{ minHeight: 34 }} value={st.body ?? ""} placeholder="{{rand}} {{uuid}} {{username}} {{vu}}" onChange={(e) => updStep(s.id, st.id, { body: e.target.value })} /></td>
                      <td><input type="number" style={{ width: 80 }} value={st.thinkMs ?? ""} onChange={(e) => updStep(s.id, st.id, { thinkMs: e.target.value === "" ? undefined : +e.target.value })} /></td>
                      <td><button className="sec" onClick={() => upd(s.id, { steps: s.steps.filter((x) => x.id !== st.id) })}>✕</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button className="sec" style={{ marginTop: 8 }} onClick={() => upd(s.id, { steps: [...s.steps, { id: uid(), name: "New step", method: "GET", url: "", headers: {} }] })}>+ Add step</button>
            </div>
          )}
        </div>
      ))}
      <button className="sec" onClick={() => onChange([...scenarios, { id: uid(), name: "My scenario", type: "custom", enabled: true, weight: 1, requiresLogin: true, generated: false, steps: [] }])}>+ New scenario</button>
    </div>
  );
}
