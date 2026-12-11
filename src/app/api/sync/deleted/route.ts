import { NextResponse } from "next/server";
import { BAD_JSON, readJson } from "@/lib/body";
import { orgOf, unauthorized } from "@/lib/org";
import { applyDelete } from "@/lib/sync";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const body = await readJson(req);
  if (!body) return NextResponse.json(BAD_JSON, { status: 400 });
  const { id, at } = body;
  return NextResponse.json({ deleted: typeof id === "string" && typeof at === "string" && applyDelete(org, id, at) });
}
