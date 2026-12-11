import { NextResponse } from "next/server";
import { ownProject } from "@/lib/org";
import { probeSite } from "@/lib/probe";

export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: { id: string } }) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  if (o.project.probe?.status === "running" || o.project.discovery.status === "running") return NextResponse.json({ error: "already running" }, { status: 409 });
  void probeSite(params.id);
  return NextResponse.json({ started: true });
}
