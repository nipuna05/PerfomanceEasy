import { NextResponse } from "next/server";
import { BAD_JSON, readJson } from "@/lib/body";
import { importApi } from "@/lib/apiImport";
import { mergeScenarios } from "@/lib/scenarios";
import { ownProject } from "@/lib/org";
import { saveProject } from "@/lib/store";

export const dynamic = "force-dynamic";

// body: { kind: "openapi" | "postman", source: "url" | "text", value: string, baseUrl?: string }
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const o = ownProject(req, params.id);
  if (o instanceof Response) return o;
  const p = o.project;
  const b = await readJson(req);
  if (!b) return NextResponse.json(BAD_JSON, { status: 400 });
  try {
    const r = await importApi(p, b.kind, b.source, b.value, b.baseUrl);
    const m = mergeScenarios(p.scenarios, r.scenarios, ["api:"]);
    p.scenarios = m.merged;
    saveProject(p);
    return NextResponse.json({ endpoints: r.endpoints.length, scenarios: r.scenarios.length, added: m.added.length, gone: m.gone.length, newSteps: m.newSteps, skipped: r.skipped, project: p });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
