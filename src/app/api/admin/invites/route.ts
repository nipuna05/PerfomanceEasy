import { NextResponse } from "next/server";
import { clientId, recordFailure, tooManyFailures } from "@/lib/limits";
import { createInvite, isAdminKey, listInvites } from "@/lib/invites";

export const dynamic = "force-dynamic";

function guard(req: Request): Response | null {
  if (!process.env.PE_ADMIN_KEY) return NextResponse.json({ error: "No admin key is set on this server, so there is nothing to administer." }, { status: 404 });
  const id = clientId(req);
  if (tooManyFailures(id)) return NextResponse.json({ error: "Too many wrong attempts. Try again in 10 minutes." }, { status: 429 });
  if (!isAdminKey(req.headers.get("x-pe-admin"))) { recordFailure(id); return NextResponse.json({ error: "Wrong admin key." }, { status: 403 }); }
  return null;
}

export const GET = (req: Request) => guard(req) ?? NextResponse.json(listInvites());

export async function POST(req: Request) {
  const bad = guard(req); if (bad) return bad;
  const { note, days } = await req.json().catch(() => ({}));
  return NextResponse.json(createInvite(String(note || ""), Number(days) || undefined));
}
