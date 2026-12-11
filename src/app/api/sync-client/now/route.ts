import { NextResponse } from "next/server";
import { orgOf, unauthorized } from "@/lib/org";
import { syncNow } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const org = orgOf(req);
  return org ? NextResponse.json(await syncNow(org)) : unauthorized();
}
