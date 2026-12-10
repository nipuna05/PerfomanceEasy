import { NextResponse } from "next/server";
import { probeSite } from "@/lib/probe";
import { getProject } from "@/lib/store";

export const dynamic = "force-dynamic";

export function POST(_: Request, { params }: { params: { id: string } }) {
  const p = getProject(params.id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (p.probe?.status === "running" || p.discovery.status === "running") return NextResponse.json({ error: "already running" }, { status: 409 });
  void probeSite(params.id);
  return NextResponse.json({ started: true });
}
