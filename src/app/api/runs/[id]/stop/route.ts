import { NextResponse } from "next/server";
import { orgOf, unauthorized } from "@/lib/org";
import { getLive, stopRun } from "@/lib/runManager";

export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: { id: string } }) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  if (getLive(params.id)?.run.orgId !== org) return NextResponse.json({ stopped: false });
  return NextResponse.json({ stopped: stopRun(params.id) });
}
