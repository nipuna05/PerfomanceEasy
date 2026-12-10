import { NextResponse } from "next/server";
import { discover } from "@/lib/crawler";
import { getProject } from "@/lib/store";

export const dynamic = "force-dynamic";

export function POST(_: Request, { params }: { params: { id: string } }) {
  const p = getProject(params.id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (p.discovery.status === "running") return NextResponse.json({ error: "already running" }, { status: 409 });
  void discover(params.id); // runs in the background, UI polls the project
  return NextResponse.json({ started: true });
}
