import { NextResponse } from "next/server";
import { clientId, recordFailure, tooManyFailures } from "@/lib/limits";
import { isAdminKey } from "@/lib/invites";
import { hashOf, listOrgs } from "@/lib/org";
import { listProjects } from "@/lib/store";

export const dynamic = "force-dynamic";

// Admin only: who signed up (never returns the organization codes).
export function GET(req: Request) {
  if (!process.env.PE_ADMIN_KEY) return NextResponse.json({ error: "No admin key is set on this server." }, { status: 404 });
  const id = clientId(req);
  if (tooManyFailures(id)) return NextResponse.json({ error: "Too many wrong attempts. Try again in 10 minutes." }, { status: 429 });
  if (!isAdminKey(req.headers.get("x-pe-admin"))) { recordFailure(id); return NextResponse.json({ error: "Wrong admin key." }, { status: 403 }); }
  return NextResponse.json(listOrgs().map((o) => ({
    name: o.name, createdAt: o.createdAt, tier: o.tier || "admin", profile: o.profile || null, projects: listProjects(hashOf(o.code)).length,
  })));
}
