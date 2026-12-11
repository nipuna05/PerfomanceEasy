import { NextResponse } from "next/server";
import { cookieHeader, createOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { name } = await req.json().catch(() => ({ name: "" }));
  const { code, hash } = createOrg(String(name || ""));
  const res = NextResponse.json({ code });
  res.headers.set("set-cookie", cookieHeader(hash, req.headers.get("x-forwarded-proto") === "https"));
  return res;
}
