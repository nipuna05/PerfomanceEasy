import { NextResponse } from "next/server";
import { BAD_JSON, readJson } from "@/lib/body";
import { checkTarget } from "@/lib/limits";
import { ownProject } from "@/lib/org";
import { deleteProject, saveProject, uid } from "@/lib/store";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

export function GET(req: Request, { params }: Ctx) {
  const o = ownProject(req, params.id);
  return o instanceof Response ? o : NextResponse.json(o.project);
}

export async function PUT(req: Request, { params }: Ctx) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  const p = o.project;
  const b = await readJson(req);
  if (!b) return NextResponse.json(BAD_JSON, { status: 400 });
  for (const u of [b.baseUrl, b.loginUrl]) if (u) { const m = await checkTarget(u); if (m) return NextResponse.json({ error: m }, { status: 400 }); }
  for (const k of ["name", "baseUrl", "loginUrl", "maxPages", "maxDepth", "restrictions", "apiAuth", "scenarios"] as const)
    if (b[k] !== undefined) (p as unknown as Record<string, unknown>)[k] = b[k];
  if (b.credentials) p.credentials = b.credentials.map((c: { id?: string }) => ({ ...c, id: c.id || uid() }));
  saveProject(p);
  return NextResponse.json(p);
}

export function DELETE(req: Request, { params }: Ctx) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  deleteProject(params.id);
  return NextResponse.json({ ok: true });
}
