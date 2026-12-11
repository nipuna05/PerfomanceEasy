import { NextResponse } from "next/server";
import { clientId, recordFailure, tooManyFailures } from "@/lib/limits";
import { cookieHeader, createOrg } from "@/lib/org";
import { consumeInvite, inviteUsable, isAdminKey, looksLikeInvite } from "@/lib/invites";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { name, key } = await req.json().catch(() => ({ name: "", key: "" }));
  if (process.env.PE_ADMIN_KEY) {
    const id = clientId(req);
    if (tooManyFailures(id)) return NextResponse.json({ error: "Too many wrong attempts. Try again in 10 minutes." }, { status: 429 });
    const given = String(key || "");
    if (looksLikeInvite(given)) {
      const u = inviteUsable(given);
      if (!u.ok) { recordFailure(id); return NextResponse.json({ error: u.reason }, { status: 403 }); }
    } else if (!isAdminKey(given)) {
      recordFailure(id);
      return NextResponse.json({ error: "Creating an organization on this server needs an invite code. Ask the person who runs the server for one." }, { status: 403 });
    }
  }
  const { code, hash } = createOrg(String(name || ""));
  if (process.env.PE_ADMIN_KEY && looksLikeInvite(String(key || ""))) consumeInvite(String(key), hash);
  const res = NextResponse.json({ code });
  res.headers.set("set-cookie", cookieHeader(hash, req.headers.get("x-forwarded-proto") === "https"));
  return res;
}
