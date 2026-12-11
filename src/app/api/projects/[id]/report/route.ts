import { NextResponse } from "next/server";
import { currentRun } from "@/lib/runManager";
import { renderReport } from "@/lib/report";
import { ownProject } from "@/lib/org";
import { getRun, listRuns } from "@/lib/store";

export const dynamic = "force-dynamic";

// GET /api/projects/:id/report?run=RUNID   (omit run = latest run, run=none = discovery only)  &download=1
export function GET(req: Request, { params }: { params: { id: string } }) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  const p = o.project;
  const url = new URL(req.url);
  const q = url.searchParams.get("run");
  const found = q === "none" ? null : q ? currentRun(q) ?? getRun(q) : listRuns(p.id).find((r) => r.orgId === o.org) ?? null;
  const run = found && found.orgId === o.org && found.projectId === p.id ? found : null;
  const prev = run && q !== "none" ? listRuns(p.id).find((r) => r.orgId === o.org && r.id !== run.id && (r.status === "finished" || r.status === "stopped") && r.startedAt < run.startedAt) ?? null : null;
  const headers: Record<string, string> = { "content-type": "text/html; charset=utf-8" };
  if (url.searchParams.get("download")) headers["content-disposition"] = `attachment; filename="performance-report-${p.id}.html"`;
  return new Response(renderReport(p, run, prev), { headers });
}
