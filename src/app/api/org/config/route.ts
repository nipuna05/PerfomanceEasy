import { NextResponse } from "next/server";
import { adminKeyRequired } from "@/lib/limits";

export const dynamic = "force-dynamic";

// Public: tells the org page whether creating an organization needs an admin key.
export const GET = () => NextResponse.json({ createNeedsKey: adminKeyRequired() });
