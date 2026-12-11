"use client";
import { useEffect, useState } from "react";
import { compareRuns, type Verdict } from "@/lib/compare";
import type { Run } from "@/lib/types";

const LABEL: Record<Verdict, [string, string]> = {
  "new-errors": ["NEW ERRORS", "#dc2626"], slower: ["SLOWER", "#ea580c"], "new-step": ["NEW STEP", "#7c3aed"], missing: ["NOT RUN", "#64748b"],
  fixed: ["FIXED", "#16a34a"], faster: ["FASTER", "#16a34a"], same: ["SAME", "#94a3b8"],
};

function Delta({ a, b, unit, lowerIsBetter = true }: { a: number; b: number; unit: string; lowerIsBetter?: boolean }) {
  const d = b - a;
  const bad = lowerIsBetter ? d > 0 : d < 0;
  const col = d === 0 ? "var(--muted)" : bad ? "var(--bad)" : "var(--ok)";
  return <span>{a}{unit} → <b>{b}{unit}</b> <span style={{ color: col }}>({d > 0 ? "+" : ""}{Math.round(d * 100) / 100}{unit})</span></span>;
}

export default function ComparePage({ params }: { params: { id: string } }) {
  const [runs, setRuns] = useState<{ a?: Run; b?: Run; err?: string }>({});
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const a = q.get("a"), b = q.get("b");
    if (!a || !b) return setRuns({ err: "Pick two runs to compare." });
    Promise.all([fetch(`/api/runs/${a}`).then((r) => r.json()), fetch(`/api/runs/${b}`).then((r) => r.json())])
      .then(([x, y]) => setRuns(x.error || y.error ? { err: "Run not found." } : { a: x, b: y }));
  }, []);

  if (runs.err) return <div className="panel"><p>{runs.err}</p><a className="btn sec" href={`/projects/${params.id}`}>← Back to project</a></div>;
  if (!runs.a || !runs.b) return <p>Loading...</p>;
  const { a, b } = runs;
  const c = compareRuns(a, b);
  const when = (r: Run) => new Date(r.startedAt).toLocaleString();
  const sameLoad = a.profile.users === b.profile.users && a.profile.durationSec === b.profile.durationSec;

  return (
    <>
      <p style={{ margin: "0 0 10px" }}><a className="btn sec" href="/">← All projects</a> <a className="btn sec" href={`/projects/${params.id}`}>← {b.projectName}</a></p>
      <div className="panel">
        <h2>Compare runs</h2>
        <p className="muted">Baseline: <a href={`/runs/${a.id}`}>{when(a)}</a> ({a.profile.users} users, {a.profile.durationSec}s) · New: <a href={`/runs/${b.id}`}>{when(b)}</a> ({b.profile.users} users, {b.profile.durationSec}s)</p>
        {!sameLoad && <p className="warn">The two runs used different load settings, so the numbers are not a fair comparison.</p>}
        <p style={{ marginTop: 10 }}>
          <span className="pill" style={{ background: "#dc2626" }}>{c.newErrors} new errors</span>{" "}
          <span className="pill" style={{ background: "#ea580c" }}>{c.slower} slower</span>{" "}
          <span className="pill ok">{c.faster} faster</span>{" "}
          <span className="pill ok">{c.fixed} fixed</span>
        </p>
      </div>

      <div className="cards" style={{ marginBottom: 16 }}>
        <div className="card"><b style={{ fontSize: 15 }}><Delta a={a.totals.p95Ms} b={b.totals.p95Ms} unit=" ms" /></b>p95 response</div>
        <div className="card"><b style={{ fontSize: 15 }}><Delta a={a.totals.avgMs} b={b.totals.avgMs} unit=" ms" /></b>average response</div>
        <div className="card"><b style={{ fontSize: 15 }}><Delta a={a.totals.errorRatePct} b={b.totals.errorRatePct} unit="%" /></b>error rate</div>
        <div className="card"><b style={{ fontSize: 15 }}><Delta a={a.totals.rps} b={b.totals.rps} unit="" lowerIsBetter={false} /></b>requests / sec</div>
      </div>

      <div className="panel">
        <h3>Per step</h3>
        <table>
          <thead><tr><th>Result</th><th>Scenario / step</th><th>p95 (ms)</th><th>Avg (ms)</th><th>Error %</th></tr></thead>
          <tbody>{c.steps.map((s) => (
            <tr key={s.key}>
              <td><span className="pill" style={{ background: LABEL[s.verdict][1] }}>{LABEL[s.verdict][0]}</span></td>
              <td>{s.scenario}<br /><span className="muted">{s.method} {s.url}</span></td>
              <td>{s.a && s.b ? <Delta a={s.a.p95} b={s.b.p95} unit="" /> : s.b ? s.b.p95 : "-"}</td>
              <td>{s.a && s.b ? <Delta a={s.a.avgMs} b={s.b.avgMs} unit="" /> : "-"}</td>
              <td>{s.a && s.b ? <Delta a={Math.round((s.a.errors / s.a.count) * 1000) / 10} b={Math.round((s.b.errors / s.b.count) * 1000) / 10} unit="%" /> : "-"}</td>
            </tr>
          ))}</tbody>
        </table>
        <p className="muted">"Slower" means p95 grew by more than 20% and 100 ms. Small changes are shown as SAME because normal run-to-run noise is larger than that.</p>
      </div>
    </>
  );
}
