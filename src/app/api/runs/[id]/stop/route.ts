import { NextResponse } from "next/server";
import { stopRun } from "@/lib/runManager";

export const dynamic = "force-dynamic";

export const POST = (_: Request, { params }: { params: { id: string } }) => NextResponse.json({ stopped: stopRun(params.id) });
