import { NextResponse } from "next/server";
import { clientId, recordFailure, tooManyFailures } from "@/lib/limits";
import { cookieHeader, createOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { name, key } = await req.json().catch(() => ({ name: "", key: "" }));
  if (process.env.PE_ADMIN_KEY) {
    const id = clientId(req);
    if (tooManyFailures(id)) return NextResponse.json({ error: "Too many wrong attempts. Try again in 10 minutes." }, { status: 429 });
    if (key !== process.env.PE_ADMIN_KEY) {
      recordFailure(id);
      return NextResponse.json({ error: "Creating an organization on this server needs the admin key. Ask the person who runs the server." }, { status: 403 });
    }
  }
  const { code, hash } = createOrg(String(name || ""));
  const res = NextResponse.json({ code });
  res.headers.set("set-cookie", cookieHeader(hash, req.headers.get("x-forwarded-proto") === "https"));
  return res;
}
