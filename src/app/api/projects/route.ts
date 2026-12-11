import { NextResponse } from "next/server";
import { BAD_JSON, readJson } from "@/lib/body";
import { checkTarget } from "@/lib/limits";
import { orgOf, unauthorized } from "@/lib/org";
import { listProjects, newProject, uid } from "@/lib/store";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const org = orgOf(req);
  return org ? NextResponse.json(listProjects(org)) : unauthorized();
}

export async function POST(req: Request) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const b = await readJson(req);
  if (!b) return NextResponse.json(BAD_JSON, { status: 400 });
  if (!b.baseUrl || !/^https?:\/\//i.test(b.baseUrl)) return NextResponse.json({ error: "baseUrl must start with http:// or https://" }, { status: 400 });
  const blocked = await checkTarget(b.baseUrl);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });
  b.credentials = (b.credentials || []).map((c: { id?: string }) => ({ ...c, id: c.id || uid() }));
  return NextResponse.json(newProject(b, org));
}
