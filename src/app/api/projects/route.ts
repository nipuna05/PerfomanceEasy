import { NextResponse } from "next/server";
import { listProjects, newProject, uid } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = () => NextResponse.json(listProjects());

export async function POST(req: Request) {
  const b = await req.json();
  if (!b.baseUrl || !/^https?:\/\//i.test(b.baseUrl)) return NextResponse.json({ error: "baseUrl must start with http:// or https://" }, { status: 400 });
  b.credentials = (b.credentials || []).map((c: { id?: string }) => ({ ...c, id: c.id || uid() }));
  return NextResponse.json(newProject(b));
}
