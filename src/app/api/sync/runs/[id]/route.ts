import { NextResponse } from "next/server";
import { BAD_JSON, readJson } from "@/lib/body";
import { orgOf, unauthorized } from "@/lib/org";
import { getRun } from "@/lib/store";
import { applyRun } from "@/lib/sync";
import type { Run } from "@/lib/types";

export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: { id: string } }) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const r = getRun(params.id);
  return r && r.orgId === org ? NextResponse.json(r) : NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const body = await readJson(req);
  if (!body) return NextResponse.json(BAD_JSON, { status: 400 });
  if (body?.id !== params.id) return NextResponse.json({ error: "id mismatch" }, { status: 400 });
  return NextResponse.json({ applied: applyRun(org, body as unknown as Run) });
}
