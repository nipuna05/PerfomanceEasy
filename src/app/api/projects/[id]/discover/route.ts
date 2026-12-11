import { NextResponse } from "next/server";
import { discover } from "@/lib/crawler";
import { checkProject } from "@/lib/limits";
import { ownProject } from "@/lib/org";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  const blocked = await checkProject(o.project);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });
  if (o.project.discovery.status === "running") return NextResponse.json({ error: "already running" }, { status: 409 });
  void discover(params.id); // runs in the background, UI polls the project
  return NextResponse.json({ started: true });
}
