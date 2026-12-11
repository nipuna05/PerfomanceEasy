import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional shared password for hosted copies. Set PE_PASSWORD and every page and API asks for it
 * (browser login box, any user name). Without it the app is open - fine on localhost, never on a public server.
 */
export function middleware(req: NextRequest) {
  const pw = process.env.PE_PASSWORD;
  if (!pw || req.nextUrl.pathname === "/api/health") return NextResponse.next();
  const h = req.headers.get("authorization") || "";
  if (h.startsWith("Basic ")) {
    const decoded = atob(h.slice(6));
    if (decoded.slice(decoded.indexOf(":") + 1) === pw) return NextResponse.next();
  }
  return new NextResponse("Password required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Performance Easy"' } });
}

export const config = { matcher: "/((?!_next/static|_next/image).*)" };
