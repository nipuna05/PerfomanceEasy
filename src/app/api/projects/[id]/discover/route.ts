import { NextResponse } from "next/server";
import { discover } from "@/lib/crawler";
import { ownProject } from "@/lib/org";

export const dynamic = "force-dynamic";

export function POST(req: Request, { params }: { params: { id: string } }) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  if (o.project.discovery.status === "running") return NextResponse.json({ error: "already running" }, { status: 409 });
  void discover(params.id); // runs in the background, UI polls the project
  return NextResponse.json({ started: true });
}
