import { NextResponse } from "next/server";
import pkg from "../../../../package.json";

export const dynamic = "force-dynamic";

// The Windows installers are too big to keep inside the web app, so this address forwards to the
// matching file of the current release. The visitor only ever sees /download/setup or /download/portable.
const NAMES: Record<string, string> = { setup: "Setup", portable: "Portable" };

export function GET(_req: Request, { params }: { params: { kind: string } }) {
  const name = NAMES[params.kind];
  if (!name) return NextResponse.json({ error: "Use /download/setup or /download/portable" }, { status: 404 });
  const file = `Performance-Easy-${name}-${pkg.version}.exe`;
  return NextResponse.redirect(`https://github.com/nipuna05/PerfomanceEasy/releases/latest/download/${file}`, 302);
}
