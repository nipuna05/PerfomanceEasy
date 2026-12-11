import { NextResponse } from "next/server";
import { orgOf, unauthorized } from "@/lib/org";
import { applyDelete } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const { id, at } = await req.json();
  return NextResponse.json({ deleted: typeof id === "string" && typeof at === "string" && applyDelete(org, id, at) });
}
