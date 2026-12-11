import { createHash, randomInt } from "crypto";
import fs from "fs";
import path from "path";
import { getProject } from "./store";
import type { Project } from "./types";

const ROOT = process.env.PE_DATA_DIR || path.join(process.cwd(), "data");
const DIR = path.join(ROOT, "orgs");
fs.mkdirSync(DIR, { recursive: true });

export interface Profile { person: string; email: string; company: string; teamSize: string; testKind: string; site: string }
export interface Org { name: string; code: string; createdAt: string; tier?: "signup"; profile?: Profile; ipHash?: string }
export const COOKIE = "pe_org";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L: easy to read out loud
const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/** "org-7k4m x9p2" and "ORG-7K4M-X9P2" are the same code. */
export const normalise = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const hashOf = (code: string) => createHash("sha256").update(normalise(code)).digest("hex");
const fileOf = (hash: string) => path.join(DIR, `${hash.replace(/[^a-f0-9]/g, "")}.json`);

/** Same code on another machine (sync): recreate the organization locally with the identical code. */
export function createOrgWithCode(name: string, code: string): string {
  const hash = hashOf(code);
  if (!getOrg(hash)) fs.writeFileSync(fileOf(hash), JSON.stringify({ name, code, createdAt: new Date().toISOString() } satisfies Org, null, 2));
  return hash;
}

export function createOrg(name: string, extra: Partial<Org> = {}): { code: string; hash: string } {
  const code = `ORG-${group()}-${group()}-${group()}`; // 12 random characters, about 60 bits
  const hash = hashOf(code);
  const org: Org = { name: name.trim() || "My organization", code, createdAt: new Date().toISOString(), ...extra };
  fs.writeFileSync(fileOf(hash), JSON.stringify(org, null, 2));
  return { code, hash };
}

export function getOrg(hash: string): Org | null {
  try { return JSON.parse(fs.readFileSync(fileOf(hash), "utf8")) as Org; } catch { return null; }
}

export function listOrgs(): Org[] {
  return fs.readdirSync(DIR).filter((f) => f.endsWith(".json"))
    .map((f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")) as Org; } catch { return null; } })
    .filter((o): o is Org => !!o).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const findByCode = (code: string) => { const h = hashOf(code); return getOrg(h) ? h : null; };

/** The organization of the caller (from the cookie), or null. */
export function orgOf(req: Request): string | null {
  const hdr = req.headers.get("x-pe-org"); // used by a syncing desktop app instead of the cookie
  if (hdr) { const h = hashOf(hdr); return getOrg(h) ? h : null; }
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));
  return m && getOrg(m[1]) ? m[1] : null;
}

export const cookieHeader = (hash: string | null, secure: boolean) =>
  `${COOKIE}=${hash ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${hash ? 31536000 : 0}${secure ? "; Secure" : ""}`;

export const unauthorized = () => Response.json({ error: "Enter your organization code first.", needsOrg: true }, { status: 401 });
export const notFound = () => Response.json({ error: "not found" }, { status: 404 });

/** Returns the project only if it belongs to the caller's organization. */
export function ownProject(req: Request, id: string): { project: Project; org: string } | Response {
  const org = orgOf(req);
  if (!org) return unauthorized();
  const project = getProject(id);
  if (!project || project.orgId !== org) return notFound(); // same answer as "does not exist": no hints about other organizations
  return { project, org };
}
