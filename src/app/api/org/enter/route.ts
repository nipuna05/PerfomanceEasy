import { NextResponse } from "next/server";
import { clientId, recordFailure, tooManyFailures } from "@/lib/limits";
import { cookieHeader, findByCode, getOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { code } = await req.json().catch(() => ({ code: "" }));
  const id = clientId(req);
  if (tooManyFailures(id)) return NextResponse.json({ error: "Too many wrong codes. Try again in 10 minutes." }, { status: 429 });
  const hash = findByCode(String(code || ""));
  if (!hash) {
    recordFailure(id);
    await new Promise((r) => setTimeout(r, 400)); // slows down code guessing
    return NextResponse.json({ error: "That code was not found. Check it and try again." }, { status: 404 });
  }
  const res = NextResponse.json({ name: getOrg(hash)!.name });
  res.headers.set("set-cookie", cookieHeader(hash, req.headers.get("x-forwarded-proto") === "https"));
  return res;
}
