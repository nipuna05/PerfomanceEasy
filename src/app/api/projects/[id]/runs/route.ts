import { NextResponse } from "next/server";
import { BAD_JSON, readJson } from "@/lib/body";
import { startRun } from "@/lib/runManager";
import { checkProject, durationCapFor, usersCapFor, verifiedDurationCap, verifiedUsersCap } from "@/lib/limits";
import { getOrg, ownProject } from "@/lib/org";
import { unverifiedHosts } from "@/lib/ownership";
import { listRuns } from "@/lib/store";
import type { LoadProfile } from "@/lib/types";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

export function GET(req: Request, { params }: Ctx) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  return NextResponse.json(listRuns(params.id).filter((r) => r.orgId === o.org).map(({ steps, timeline, errorSamples, ...r }) => r));
}

export async function POST(req: Request, { params }: Ctx) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  const p = o.project;
  const blocked = await checkProject(p);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });
  const b = ((await readJson(req)) ?? {}) as Partial<LoadProfile>; // an empty body means "use the defaults"
  const tier = getOrg(o.org)?.tier;
  const proven = tier === "signup" && unverifiedHosts(o.org, p).length === 0; // every site in this test is proven to be theirs
  const clamp = (v: unknown, lo: number, hi: number, d: number) => Math.min(hi, Math.max(lo, Number(v) || d));
  const profile: LoadProfile = {
    users: clamp(b.users, 1, proven ? verifiedUsersCap() : usersCapFor(tier), 5),
    rampUpSec: clamp(b.rampUpSec, 0, 3600, 10),
    durationSec: clamp(b.durationSec, 5, proven ? verifiedDurationCap() : durationCapFor(tier), 60),
    thinkTimeMs: clamp(b.thinkTimeMs, 0, 60000, 1000),
    ignoreTls: !!b.ignoreTls,
    ...(typeof b.basis === "string" && b.basis ? { basis: b.basis.slice(0, 300) } : {}),
    thresholds: { p95Ms: clamp(b.thresholds?.p95Ms, 50, 60000, 2000), errorRatePct: clamp(b.thresholds?.errorRatePct, 0, 100, 1) },
  };
  return NextResponse.json(startRun(p, profile));
}
