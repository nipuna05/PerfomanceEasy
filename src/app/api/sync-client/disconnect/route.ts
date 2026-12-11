import { NextResponse } from "next/server";
import { orgOf, unauthorized } from "@/lib/org";
import { clearSettings } from "@/lib/sync";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  clearSettings(org); // local data stays; it just stops syncing
  return NextResponse.json({ ok: true });
}
