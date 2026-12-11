"use client";
import { useEffect, useState } from "react";
import type { Run } from "@/lib/types";

export default function RunPage({ params }: { params: { id: string } }) {
  const [r, setR] = useState<Run | null>(null);
  const [prev, setPrev] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const res = await fetch(`/api/runs/${params.id}`);
      if (res.ok) { const j: Run = await res.json(); if (!stop) setR(j); if (j.status === "finished" || j.status === "stopped" || j.status === "error") return; }
      if (!stop) setTimeout(tick, 1500);
    };
    tick();
    return () => { stop = true; };
  }, [params.id]);

  useEffect(() => {
    if (!r || r.status === "running" || r.status === "preparing") return;
    fetch(`/api/projects/${r.projectId}/runs`).then((x) => x.json()).then((list: Run[]) => {
      const older = list.filter((x) => x.id !== r.id && (x.status === "finished" || x.status === "stopped") && x.startedAt < r.startedAt);
      setPrev(older[0]?.id ?? null); // list is newest first
    });
  }, [r?.id, r?.status]); // eslint-disable-line

  if (!r) return <p>Loading...</p>;
  const active = r.status === "running" || r.status === "preparing";
  const tl = r.timeline, W = 760, H = 160, maxT = Math.max(tl.at(-1)?.t ?? 1, 1), maxMs = Math.max(...tl.map((p) => p.avgMs), 1), maxV = Math.max(...tl.map((p) => p.vus), 1);
  const pts = (f: (p: (typeof tl)[0]) => number, m: number) => tl.map((p) => `${(p.t / maxT) * W},${H - (f(p) / m) * (H - 8)}`).join(" ");

  return (
    <>
      <p style={{ margin: "0 0 10px" }}><a className="btn sec" href="/">← All projects</a> <a className="btn sec" href={`/projects/${r.projectId}`}>← {r.projectName}</a></p>
      <div className="panel">
        <div className="row nogrow" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div><h2 style={{ margin: 0 }}>{r.projectName} - load test</h2>
            <span className="muted">{r.profile.users} users · {r.profile.durationSec}s · {r.status} · {r.elapsedSec}s elapsed</span></div>
          <div className="row nogrow">
            {!active && prev && <a className="btn sec" href={`/projects/${r.projectId}/compare?a=${prev}&b=${r.id}`}>Compare with previous run</a>}
            {!active && <button className="sec" onClick={async () => { const n = await (await fetch(`/api/projects/${r.projectId}/runs`, { method: "POST", body: JSON.stringify(r.profile) })).json(); location.href = `/runs/${n.id}`; }}>Run again (same settings)</button>}
            {active && <button className="danger" onClick={() => fetch(`/api/runs/${r.id}/stop`, { method: "POST" })}>Stop</button>}
            <a className="btn" href={`/api/projects/${r.projectId}/report?run=${r.id}`} target="_blank">Open report</a>
            <a className="btn sec" href={`/api/projects/${r.projectId}/report?run=${r.id}&download=1`}>Download</a>
          </div>
        </div>
        {r.status === "error" && <p className="warn">{r.message}</p>}
        {r.status === "preparing" && <p className="muted">Logging in every user ...</p>}
        {r.verdict && <p><span className={`pill ${r.verdict.passed ? "ok" : "bad"}`}>{r.verdict.passed ? "PASS" : "FAIL"}</span> {r.verdict.reasons.join("; ")}</p>}
      </div>
      <div className="cards" style={{ marginBottom: 16 }}>
        {[["Requests", r.totals.requests], ["Req/sec", r.totals.rps], ["Errors", `${r.totals.errorRatePct}%`], ["Avg", `${r.totals.avgMs} ms`], ["p95", `${r.totals.p95Ms} ms`], ["Users now", tl.at(-1)?.vus ?? 0]].map(([k, v]) => <div className="card" key={k as string}><b>{v}</b>{k}</div>)}
      </div>
      <div className="panel">
        <h3>Timeline</h3>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ background: "#f8fafc", borderRadius: 6 }}>
          <polyline fill="none" stroke="#2563eb" strokeWidth="2" points={pts((p) => p.avgMs, maxMs)} />
          <polyline fill="none" stroke="#16a34a" strokeWidth="2" points={pts((p) => p.vus, maxV)} />
          <polyline fill="none" stroke="#dc2626" strokeWidth="2" points={pts((p) => p.errors, Math.max(...tl.map((p) => p.errors), 1))} />
        </svg>
        <p className="muted"><span style={{ color: "#2563eb" }}>■</span> avg response (max {maxMs} ms) <span style={{ color: "#16a34a" }}>■</span> users (max {maxV}) <span style={{ color: "#dc2626" }}>■</span> errors/s</p>
      </div>
      <div className="panel">
        <h3>Per step</h3>
        <table><thead><tr><th>Scenario / step</th><th>Count</th><th>Errors</th><th>Avg</th><th>p50</th><th>p95</th><th>p99</th><th>Max</th></tr></thead>
          <tbody>{r.steps.map((s) => <tr key={s.key}><td>{s.scenario}<br /><span className="muted">{s.method} {s.url}</span></td><td>{s.count}</td><td>{s.errors}</td><td>{s.avgMs}</td><td>{s.p50}</td><td>{s.p95}</td><td>{s.p99}</td><td>{s.maxMs}</td></tr>)}</tbody></table>
      </div>
      {r.errorSamples.length > 0 && <div className="panel"><h3>Error samples</h3><table><tbody>{r.errorSamples.slice(0, 15).map((e, i) => <tr key={i}><td>{e.step}</td><td>{e.status}</td><td>{e.message}</td></tr>)}</tbody></table></div>}
    </>
  );
}
