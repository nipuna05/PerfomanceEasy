import { createHash, randomInt, timingSafeEqual } from "crypto";
import fs from "fs";
import path from "path";

/** One-time invite codes: let a new team create its organization without ever seeing the admin key. */
const ROOT = process.env.PE_DATA_DIR || path.join(process.cwd(), "data");
const DIR = path.join(ROOT, "invites");
fs.mkdirSync(DIR, { recursive: true });

export interface Invite { id: string; code: string; note: string; createdAt: string; expiresAt?: string; usedAt?: string; usedOrg?: string }

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const normaliseInvite = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
const idOf = (code: string) => createHash("sha256").update(normaliseInvite(code)).digest("hex").slice(0, 24);
const fileOf = (id: string) => path.join(DIR, `${id.replace(/[^a-f0-9]/g, "")}.json`);
const read = (id: string): Invite | null => { try { return JSON.parse(fs.readFileSync(fileOf(id), "utf8")); } catch { return null; } };

export function isAdminKey(given: string | null | undefined): boolean {
  const real = process.env.PE_ADMIN_KEY;
  if (!real || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(real);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createInvite(note: string, days?: number): Invite {
  const code = `INV-${group()}-${group()}-${group()}`;
  const inv: Invite = {
    id: idOf(code), code, note: note.trim().slice(0, 80), createdAt: new Date().toISOString(),
    ...(days && days > 0 ? { expiresAt: new Date(Date.now() + days * 86400000).toISOString() } : {}),
  };
  fs.writeFileSync(fileOf(inv.id), JSON.stringify(inv, null, 2));
  return inv;
}

export function listInvites(): Invite[] {
  return fs.readdirSync(DIR).filter((f) => f.endsWith(".json"))
    .map((f) => read(f.slice(0, -5))).filter((x): x is Invite => !!x)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const deleteInvite = (id: string) => { try { fs.unlinkSync(fileOf(id)); return true; } catch { return false; } };

export const looksLikeInvite = (s: string) => normaliseInvite(s).startsWith("INV") && normaliseInvite(s).length === 15;

/** Checks an invite and burns it in the same step (Node runs this synchronously, so two people can't use it at once). */
export function consumeInvite(code: string, orgHash: string): { ok: true } | { ok: false; reason: string } {
  const inv = read(idOf(code));
  if (!inv || normaliseInvite(inv.code) !== normaliseInvite(code)) return { ok: false, reason: "That invite code is not valid." };
  if (inv.usedAt) return { ok: false, reason: "That invite code has already been used." };
  if (inv.expiresAt && Date.parse(inv.expiresAt) < Date.now()) return { ok: false, reason: "That invite code has expired." };
  fs.writeFileSync(fileOf(inv.id), JSON.stringify({ ...inv, usedAt: new Date().toISOString(), usedOrg: orgHash.slice(0, 8) }, null, 2));
  return { ok: true };
}

/** Is this invite usable right now? (checked before the org is made, so a wrong/used code makes no org) */
export function inviteUsable(code: string): { ok: true } | { ok: false; reason: string } {
  const inv = read(idOf(code));
  if (!inv || normaliseInvite(inv.code) !== normaliseInvite(code)) return { ok: false, reason: "That invite code is not valid." };
  if (inv.usedAt) return { ok: false, reason: "That invite code has already been used." };
  if (inv.expiresAt && Date.parse(inv.expiresAt) < Date.now()) return { ok: false, reason: "That invite code has expired." };
  return { ok: true };
}
