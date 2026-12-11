import { NextResponse } from "next/server";
import { orgOf, unauthorized } from "@/lib/org";
import { getProject } from "@/lib/store";
import { applyProject } from "@/lib/sync";

export const dynamic = "force-dynamic";

export function GET(req: Request, { params }: { params: { id: string } }) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const p = getProject(params.id);
  return p && p.orgId === org ? NextResponse.json(p) : NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const body = await req.json();
  if (body?.id !== params.id) return NextResponse.json({ error: "id mismatch" }, { status: 400 });
  return NextResponse.json(applyProject(org, body));
}
