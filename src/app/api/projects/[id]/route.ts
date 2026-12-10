import { NextResponse } from "next/server";
import { deleteProject, getProject, saveProject, uid } from "@/lib/store";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

export function GET(_: Request, { params }: Ctx) {
  const p = getProject(params.id);
  return p ? NextResponse.json(p) : NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: Ctx) {
  const p = getProject(params.id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  const b = await req.json();
  for (const k of ["name", "baseUrl", "loginUrl", "maxPages", "maxDepth", "restrictions", "apiAuth", "scenarios"] as const)
    if (b[k] !== undefined) (p as unknown as Record<string, unknown>)[k] = b[k];
  if (b.credentials) p.credentials = b.credentials.map((c: { id?: string }) => ({ ...c, id: c.id || uid() }));
  saveProject(p);
  return NextResponse.json(p);
}

export function DELETE(_: Request, { params }: Ctx) {
  deleteProject(params.id);
  return NextResponse.json({ ok: true });
}
