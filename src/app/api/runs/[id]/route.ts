import { NextResponse } from "next/server";
import { currentRun } from "@/lib/runManager";
import { orgOf, unauthorized } from "@/lib/org";
import { getRun } from "@/lib/store";

export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: { id: string } }) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const found = currentRun(params.id) ?? getRun(params.id);
  const r = found && found.orgId === org ? found : null;
  return r ? NextResponse.json(r) : NextResponse.json({ error: "not found" }, { status: 404 });
}
