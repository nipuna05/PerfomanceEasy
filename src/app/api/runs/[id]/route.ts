import { NextResponse } from "next/server";
import { currentRun } from "@/lib/runManager";
import { getRun } from "@/lib/store";

export const dynamic = "force-dynamic";

export function GET(_: Request, { params }: { params: { id: string } }) {
  const r = currentRun(params.id) ?? getRun(params.id);
  return r ? NextResponse.json(r) : NextResponse.json({ error: "not found" }, { status: 404 });
}
