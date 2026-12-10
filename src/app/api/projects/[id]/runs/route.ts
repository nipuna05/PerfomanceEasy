import { NextResponse } from "next/server";
import { startRun } from "@/lib/runManager";
import { getProject, listRuns } from "@/lib/store";
import type { LoadProfile } from "@/lib/types";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

export const GET = (_: Request, { params }: Ctx) =>
  NextResponse.json(listRuns(params.id).map(({ steps, timeline, errorSamples, ...r }) => r));

export async function POST(req: Request, { params }: Ctx) {
  const p = getProject(params.id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  const b = (await req.json()) as Partial<LoadProfile>;
  const clamp = (v: unknown, lo: number, hi: number, d: number) => Math.min(hi, Math.max(lo, Number(v) || d));
  const profile: LoadProfile = {
    users: clamp(b.users, 1, 2000, 5),
    rampUpSec: clamp(b.rampUpSec, 0, 3600, 10),
    durationSec: clamp(b.durationSec, 5, 7200, 60),
    thinkTimeMs: clamp(b.thinkTimeMs, 0, 60000, 1000),
    ignoreTls: !!b.ignoreTls,
    thresholds: { p95Ms: clamp(b.thresholds?.p95Ms, 50, 60000, 2000), errorRatePct: clamp(b.thresholds?.errorRatePct, 0, 100, 1) },
  };
  return NextResponse.json(startRun(p, profile));
}
