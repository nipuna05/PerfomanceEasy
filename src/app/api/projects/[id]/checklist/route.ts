import { NextResponse } from "next/server";
import { ownProject } from "@/lib/org";
import { listRuns } from "@/lib/store";

export const dynamic = "force-dynamic";

type Result = "pass" | "slow" | "fail";

/** Per scenario: result in each recent run (newest first), so the Scenarios tab can show a living checklist. */
export function GET(req: Request, { params }: { params: { id: string } }) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  const p = o.project;
  const runs = listRuns(p.id).filter((r) => r.orgId === o.org && (r.status === "finished" || r.status === "stopped")).filter((r) => r.status === "finished" || r.status === "stopped").slice(0, 8);
  const rows = p.scenarios.map((s) => {
    const history: { runId: string; at: string; result: Result }[] = [];
    for (const r of runs) {
      const steps = r.steps.filter((x) => x.scenario === s.name);
      if (!steps.length) continue;
      const errors = steps.reduce((a, x) => a + x.errors, 0);
      const p95 = Math.max(...steps.map((x) => x.p95));
      history.push({ runId: r.id, at: r.startedAt, result: errors > 0 ? "fail" : p95 > r.profile.thresholds.p95Ms ? "slow" : "pass" });
    }
    return { id: s.id, history };
  });
  return NextResponse.json(rows);
}
