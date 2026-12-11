import { NextResponse } from "next/server";
import { clientId, durationCapFor, usersCapFor, verifiedDurationCap, verifiedUsersCap } from "@/lib/limits";
import { getOrg, ownProject } from "@/lib/org";
import { fileBody, hostsOf, start, status, verify, VERIFY_PATH } from "@/lib/ownership";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

export function GET(req: Request, { params }: Ctx) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  const tier = getOrg(o.org)?.tier;
  const hosts = status(o.org, o.project);
  const allVerified = hosts.length > 0 && hosts.every((h) => h.verified);
  const base = { users: usersCapFor(tier), seconds: durationCapFor(tier) }, verified = { users: verifiedUsersCap(), seconds: verifiedDurationCap() };
  return NextResponse.json({
    hosts, path: VERIFY_PATH, allVerified, effective: tier === "signup" && allVerified ? verified : base,
    capped: tier === "signup", // only self sign-up organizations are capped until a site is verified
    base, verified,
  });
}

const attempts = new Map<string, number[]>();
export async function POST(req: Request, { params }: Ctx) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  const { action, host } = await req.json().catch(() => ({}));
  const h = String(host || "").toLowerCase();
  if (!hostsOf(o.project).includes(h)) return NextResponse.json({ error: "That address is not part of this project." }, { status: 400 });
  if (action === "start") { const s = start(o.org, h); return NextResponse.json({ ...s, path: VERIFY_PATH, example: fileBody(s.token) }); }
  if (action === "verify") {
    const id = clientId(req), now = Date.now();
    const recent = (attempts.get(id) || []).filter((t) => now - t < 60000);
    if (recent.length >= 10) return NextResponse.json({ error: "Please wait a minute before checking again." }, { status: 429 });
    attempts.set(id, [...recent, now]);
    const v = await verify(o.org, h);
    return NextResponse.json(v, { status: v.ok ? 200 : 400 });
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
