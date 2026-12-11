import type { Run, StepStats } from "./types";

export type Verdict = "slower" | "faster" | "new-errors" | "fixed" | "same" | "new-step" | "missing";

export interface StepDiff {
  key: string;
  scenario: string;
  step: string;
  method: string;
  url: string;
  a?: StepStats;
  b?: StepStats;
  verdict: Verdict;
  p95Delta?: number; // ms, b - a
  p95Pct?: number;
}

const keyOf = (s: StepStats) => `${s.scenario}|${s.method} ${s.url}`;
const errPct = (s: StepStats) => (s.count ? (s.errors / s.count) * 100 : 0);

/** a = older (baseline), b = newer. A step is "slower" when p95 grew by more than 20% AND 100 ms. */
export function compareRuns(a: Run, b: Run): { steps: StepDiff[]; slower: number; faster: number; newErrors: number; fixed: number } {
  const am = new Map(a.steps.map((s) => [keyOf(s), s]));
  const bm = new Map(b.steps.map((s) => [keyOf(s), s]));
  const keys = [...new Set([...am.keys(), ...bm.keys()])];
  const steps: StepDiff[] = keys.map((key) => {
    const x = am.get(key), y = bm.get(key);
    const ref = (y ?? x)!;
    const base = { key, scenario: ref.scenario, step: ref.step, method: ref.method, url: ref.url, a: x, b: y };
    if (!x) return { ...base, verdict: "new-step" as Verdict };
    if (!y) return { ...base, verdict: "missing" as Verdict };
    const d = y.p95 - x.p95, pct = x.p95 ? (d / x.p95) * 100 : 0;
    let verdict: Verdict = "same";
    if (errPct(y) - errPct(x) > 1) verdict = "new-errors";
    else if (errPct(x) - errPct(y) > 1) verdict = "fixed";
    else if (d > 100 && pct > 20) verdict = "slower";
    else if (d < -100 && pct < -20) verdict = "faster";
    return { ...base, verdict, p95Delta: d, p95Pct: pct };
  });
  const order: Verdict[] = ["new-errors", "slower", "new-step", "missing", "fixed", "faster", "same"];
  steps.sort((p, q) => order.indexOf(p.verdict) - order.indexOf(q.verdict));
  const n = (v: Verdict) => steps.filter((s) => s.verdict === v).length;
  return { steps, slower: n("slower"), faster: n("faster"), newErrors: n("new-errors"), fixed: n("fixed") };
}
