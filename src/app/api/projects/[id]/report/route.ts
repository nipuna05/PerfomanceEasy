import { NextResponse } from "next/server";
import { currentRun } from "@/lib/runManager";
import { renderReport } from "@/lib/report";
import { getProject, getRun, listRuns } from "@/lib/store";

export const dynamic = "force-dynamic";

// GET /api/projects/:id/report?run=RUNID   (omit run = latest run, run=none = discovery only)  &download=1
export function GET(req: Request, { params }: { params: { id: string } }) {
  const p = getProject(params.id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  const url = new URL(req.url);
  const q = url.searchParams.get("run");
  const run = q === "none" ? null : q ? currentRun(q) ?? getRun(q) : listRuns(p.id)[0] ?? null;
  const prev = run && q !== "none" ? listRuns(p.id).find((r) => r.id !== run.id && (r.status === "finished" || r.status === "stopped") && r.startedAt < run.startedAt) ?? null : null;
  const headers: Record<string, string> = { "content-type": "text/html; charset=utf-8" };
  if (url.searchParams.get("download")) headers["content-disposition"] = `attachment; filename="performance-report-${p.id}.html"`;
  return new Response(renderReport(p, run, prev), { headers });
}
