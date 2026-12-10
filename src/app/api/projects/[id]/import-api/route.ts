import { NextResponse } from "next/server";
import { importApi } from "@/lib/apiImport";
import { getProject, saveProject } from "@/lib/store";

export const dynamic = "force-dynamic";

// body: { kind: "openapi" | "postman", source: "url" | "text", value: string, baseUrl?: string }
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const p = getProject(params.id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  const b = await req.json();
  try {
    const r = await importApi(p, b.kind, b.source, b.value, b.baseUrl);
    p.scenarios = [...p.scenarios.filter((s) => !(s.generated && (s.type === "api" || s.name.startsWith("API writes")))), ...r.scenarios];
    saveProject(p);
    return NextResponse.json({ endpoints: r.endpoints.length, scenarios: r.scenarios.length, skipped: r.skipped, project: p });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
