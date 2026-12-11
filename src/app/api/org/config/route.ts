import { NextResponse } from "next/server";
import { adminKeyRequired, durationCapFor, signupOpen, usersCapFor } from "@/lib/limits";

export const dynamic = "force-dynamic";

// Public: tells the org page how organizations are created on this server.
export const GET = () => NextResponse.json({
  mode: signupOpen() ? "signup" : adminKeyRequired() ? "invite" : "open",
  createNeedsKey: !signupOpen() && adminKeyRequired(),
  signupLimits: signupOpen() ? { users: usersCapFor("signup"), seconds: durationCapFor("signup") } : null,
});
