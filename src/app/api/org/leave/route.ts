import { NextResponse } from "next/server";
import { cookieHeader } from "@/lib/org";

export const dynamic = "force-dynamic";

export function POST() {
  const res = NextResponse.json({ ok: true });
  res.headers.set("set-cookie", cookieHeader(null, false));
  return res;
}
