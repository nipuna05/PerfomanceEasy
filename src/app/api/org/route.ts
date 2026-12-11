import { NextResponse } from "next/server";
import { durationCapFor, usersCapFor } from "@/lib/limits";
import { getOrg, orgOf, unauthorized } from "@/lib/org";

export const dynamic = "force-dynamic";

// Who am I? Returns the organization name and its code (members may view it again).
export function GET(req: Request) {
  const h = orgOf(req);
  const org = h && getOrg(h);
  return org ? NextResponse.json({ name: org.name, code: org.code, limits: { users: usersCapFor(org.tier), seconds: durationCapFor(org.tier) } }) : unauthorized();
}
