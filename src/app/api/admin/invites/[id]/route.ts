import { NextResponse } from "next/server";
import { clientId, recordFailure, tooManyFailures } from "@/lib/limits";
import { deleteInvite, isAdminKey } from "@/lib/invites";

export const dynamic = "force-dynamic";

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const id = clientId(req);
  if (tooManyFailures(id)) return NextResponse.json({ error: "Too many wrong attempts. Try again in 10 minutes." }, { status: 429 });
  if (!isAdminKey(req.headers.get("x-pe-admin"))) { recordFailure(id); return NextResponse.json({ error: "Wrong admin key." }, { status: 403 }); }
  return NextResponse.json({ deleted: deleteInvite(params.id) });
}
