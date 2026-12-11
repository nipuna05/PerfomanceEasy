import { NextResponse } from "next/server";
import { BAD_JSON, readJson } from "@/lib/body";
import { orgOf, unauthorized } from "@/lib/org";
import { getSettings, saveSettings } from "@/lib/sync";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const s = getSettings(org);
  if (!s) return NextResponse.json({ connected: false });
  return NextResponse.json({ connected: true, serverUrl: s.serverUrl, includePasswords: s.includePasswords, lastSync: s.lastSync, lastResult: s.lastResult });
}

// change the "include saved passwords" choice
export async function PUT(req: Request) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const s = getSettings(org);
  if (!s) return NextResponse.json({ error: "not connected" }, { status: 400 });
  const b = await readJson(req);
  if (!b) return NextResponse.json(BAD_JSON, { status: 400 });
  saveSettings(org, { ...s, includePasswords: !!b.includePasswords });
  return NextResponse.json({ ok: true });
}
