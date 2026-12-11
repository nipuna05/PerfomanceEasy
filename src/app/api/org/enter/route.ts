import { NextResponse } from "next/server";
import { cookieHeader, findByCode, getOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { code } = await req.json().catch(() => ({ code: "" }));
  const hash = findByCode(String(code || ""));
  if (!hash) {
    await new Promise((r) => setTimeout(r, 400)); // slows down code guessing
    return NextResponse.json({ error: "That code was not found. Check it and try again." }, { status: 404 });
  }
  const res = NextResponse.json({ name: getOrg(hash)!.name });
  res.headers.set("set-cookie", cookieHeader(hash, req.headers.get("x-forwarded-proto") === "https"));
  return res;
}
