import { NextResponse } from "next/server";
import { orgOf, unauthorized } from "@/lib/org";
import { manifest } from "@/lib/sync";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const org = orgOf(req);
  return org ? NextResponse.json(manifest(org)) : unauthorized();
}
