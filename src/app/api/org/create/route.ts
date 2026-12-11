import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { checkTarget, clientId, maxOrgs, recordFailure, signupOpen, signupPerDay, tooManyFailures } from "@/lib/limits";
import { cookieHeader, createOrg, listOrgs, type Profile } from "@/lib/org";
import { checkEmail } from "@/lib/email";
import { consumeInvite, inviteUsable, isAdminKey, looksLikeInvite } from "@/lib/invites";

export const dynamic = "force-dynamic";

const SIZES = ["1-5", "6-20", "21-100", "100+"];
const KINDS = ["Web pages", "APIs", "Both"];
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const done = (req: Request, code: string, hash: string) => {
  const res = NextResponse.json({ code });
  res.headers.set("set-cookie", cookieHeader(hash, req.headers.get("x-forwarded-proto") === "https"));
  return res;
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const name = String(body.name || "");
  const id = clientId(req);

  // Self-service sign-up: a short quiz, a permission tick-box and limits instead of a key.
  if (signupOpen()) {
    const q = (body.quiz || {}) as Record<string, unknown>;
    const profile: Profile = {
      person: String(q.person || "").trim().slice(0, 80), email: String(q.email || "").trim().slice(0, 120),
      company: String(q.company || "").trim().slice(0, 80), teamSize: String(q.teamSize || ""),
      testKind: String(q.testKind || ""), site: String(q.site || "").trim().slice(0, 300),
    };
    if (name.trim().length < 2) return bad("Please give the organization a name.");
    if (!profile.person) return bad("Please tell us your name.");
    const emailProblem = await checkEmail(profile.email);
    if (emailProblem) return bad(emailProblem);
    if (!profile.company) return bad("Please enter your company or team.");
    if (!SIZES.includes(profile.teamSize)) return bad("Please choose your team size.");
    if (!KINDS.includes(profile.testKind)) return bad("Please choose what you will test.");
    if (q.consent !== true) return bad("Please confirm you have permission to test the site.");
    const siteUrl = /^https?:\/\//i.test(profile.site) ? profile.site : `https://${profile.site}`;
    const blocked = profile.site ? await checkTarget(siteUrl) : "Please enter the address of the site you want to test.";
    if (blocked) return bad(blocked);

    const ipHash = createHash("sha256").update(id).digest("hex").slice(0, 16);
    const orgs = listOrgs();
    if (orgs.length >= maxOrgs()) return bad("This server has reached its limit of organizations. Please contact the person who runs it.", 429);
    const today = orgs.filter((o) => o.ipHash === ipHash && Date.now() - Date.parse(o.createdAt) < 86400000).length;
    if (today >= signupPerDay()) return bad("You have created several organizations today already. Please try again tomorrow.", 429);

    const { code, hash } = createOrg(name, { tier: "signup", profile, ipHash });
    return done(req, code, hash);
  }

  // Invite-code / admin-key mode, or no restriction on your own PC.
  if (process.env.PE_ADMIN_KEY) {
    if (tooManyFailures(id)) return bad("Too many wrong attempts. Try again in 10 minutes.", 429);
    const given = String(body.key || "");
    if (looksLikeInvite(given)) {
      const u = inviteUsable(given);
      if (!u.ok) { recordFailure(id); return bad(u.reason, 403); }
    } else if (!isAdminKey(given)) {
      recordFailure(id);
      return bad("Creating an organization on this server needs an invite code. Ask the person who runs the server for one.", 403);
    }
  }
  const { code, hash } = createOrg(name);
  if (process.env.PE_ADMIN_KEY && looksLikeInvite(String(body.key || ""))) consumeInvite(String(body.key), hash);
  return done(req, code, hash);
}
