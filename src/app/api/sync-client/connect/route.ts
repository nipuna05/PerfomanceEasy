import { NextResponse } from "next/server";
import { checkTarget } from "@/lib/limits";
import { cookieHeader, createOrgWithCode } from "@/lib/org";
import { saveSettings, syncNow } from "@/lib/sync";

export const dynamic = "force-dynamic";

// body: { serverUrl, code, serverPassword?, includePasswords? }
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const serverUrl = String(b.serverUrl || "").trim().replace(/\/$/, "");
  const code = String(b.code || "").trim();
  if (!/^https?:\/\//i.test(serverUrl)) return NextResponse.json({ error: "The server address must start with http:// or https://" }, { status: 400 });
  if (!code) return NextResponse.json({ error: "Enter the organization code." }, { status: 400 });
  const blocked = await checkTarget(serverUrl);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });

  // ask the server whether it knows this code
  const headers: Record<string, string> = { "x-pe-org": code };
  if (b.serverPassword) headers.authorization = "Basic " + Buffer.from(`sync:${b.serverPassword}`).toString("base64");
  let remote: Response;
  try { remote = await fetch(`${serverUrl}/api/org`, { headers, signal: AbortSignal.timeout(20000) }); }
  catch { return NextResponse.json({ error: "Cannot reach that server. Check the address." }, { status: 502 }); }
  if (remote.status === 401 && (await remote.text()).includes("Password")) return NextResponse.json({ error: "The server asked for a password. Fill in the server password." }, { status: 401 });
  if (!remote.ok) return NextResponse.json({ error: "The server does not know that organization code." }, { status: 404 });
  const info = (await remote.json()) as { name: string };

  const hash = createOrgWithCode(info.name, code);
  saveSettings(hash, { serverUrl, serverPassword: b.serverPassword || undefined, includePasswords: !!b.includePasswords });
  const result = await syncNow(hash);
  const res = NextResponse.json({ name: info.name, result });
  res.headers.set("set-cookie", cookieHeader(hash, req.headers.get("x-forwarded-proto") === "https"));
  return res;
}
