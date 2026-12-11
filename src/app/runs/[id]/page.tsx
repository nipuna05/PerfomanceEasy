"use client";
import { useEffect, useState } from "react";
import { barsSvg, timelineSvg } from "@/lib/charts";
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
  const tl = r.timeline, t = r.profile.thresholds;
  const path = (u: string) => { try { const x = new URL(u); return x.pathname + x.search; } catch { return u; } };
  const tone = (bad: boolean) => (bad ? "var(--bad)" : "var(--ok)");
  const pct = Math.min(100, Math.round((r.elapsedSec / Math.max(r.profile.durationSec, 1)) * 100));
  const samples = (() => { const m = new Map<string, { e: Run["errorSamples"][0]; n: number }>(); for (const e of r.errorSamples) { const k = `${e.step}|${e.status}|${e.message}`; const g = m.get(k); if (g) g.n++; else m.set(k, { e, n: 1 }); } return [...m.values()].slice(0, 12); })();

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
        {active && <div style={{ marginTop: 12 }}><div className="bar"><div style={{ width: `${pct}%` }} /></div><span className="muted">Test running: {r.elapsedSec}s of {r.profile.durationSec}s</span></div>}
      </div>
      {r.verdict && (
        <div className={`verdict ${r.verdict.passed ? "pass" : "fail"}`}>
          <span className="badge">{r.verdict.passed ? "PASS" : "FAIL"}</span>
          <span>{r.verdict.passed ? `All limits were met: p95 ${r.totals.p95Ms} ms (limit ${t.p95Ms} ms), error rate ${r.totals.errorRatePct}% (limit ${t.errorRatePct}%).` : r.verdict.reasons.join("; ") + "."}</span>
        </div>
      )}
      <div className="cards" style={{ marginBottom: 16 }}>
        {([["Requests", r.totals.requests, ""], ["Req/sec", r.totals.rps, ""], ["Errors", `${r.totals.errorRatePct}%`, tone(r.totals.errorRatePct > t.errorRatePct)], ["Avg", `${r.totals.avgMs} ms`, ""], ["p95", `${r.totals.p95Ms} ms`, tone(r.totals.p95Ms > t.p95Ms)], ["Users now", tl.at(-1)?.vus ?? 0, ""]] as const).map(([k, v, c]) => <div className="card" key={k}><b style={c ? { color: c } : undefined}>{v}</b>{k}</div>)}
      </div>
      <div className="panel">
        <h3>Response time, users and errors over time</h3>
        <div dangerouslySetInnerHTML={{ __html: timelineSvg(tl, { limitMs: t.p95Ms }) }} />
      </div>
      {r.steps.length > 0 && (
        <div className="panel">
          <h3>p95 response time per step</h3>
          <p className="muted" style={{ marginTop: -6 }}>Green is within your limit ({t.p95Ms} ms), amber is over it, red is far over.</p>
          <div dangerouslySetInnerHTML={{ __html: barsSvg(r.steps.map((x) => ({ label: `${x.method} ${path(x.url)}`, value: x.p95 })).sort((a, b) => b.value - a.value).slice(0, 12), { warn: t.p95Ms, bad: Math.max(t.p95Ms * 2.5, 5000) }) }} />
        </div>
      )}
      <div className="panel">
        <h3>Per step</h3>
        <table><thead><tr><th>Scenario / step</th><th>Count</th><th>Errors</th><th>Avg</th><th>p50</th><th>p95</th><th>p99</th><th>Max</th></tr></thead>
          <tbody>{r.steps.map((s) => <tr key={s.key}><td>{s.scenario}<br /><span className="muted">{s.method} {s.url}</span></td><td>{s.count}</td><td>{s.errors}</td><td>{s.avgMs}</td><td>{s.p50}</td><td>{s.p95}</td><td>{s.p99}</td><td>{s.maxMs}</td></tr>)}</tbody></table>
      </div>
      {samples.length > 0 && <div className="panel"><h3>Error samples</h3><table><thead><tr><th>Step</th><th>Status</th><th>Message</th><th>Seen</th></tr></thead><tbody>{samples.map(({ e, n }, i) => <tr key={i}><td>{e.step}</td><td>{e.status}</td><td>{e.message}</td><td>{n}</td></tr>)}</tbody></table></div>}
    </>
  );
}
