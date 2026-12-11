import { randomBytes } from "crypto";
import fs from "fs";
import path from "path";
import { checkTarget } from "./limits";
import type { Project } from "./types";

/**
 * Proof of ownership for a site: the person puts a small file with a secret token on the site
 * (like search engines and security scanners ask for). Verified sites may be tested with more users.
 */
const ROOT = process.env.PE_DATA_DIR || path.join(process.cwd(), "data");
const DIR = path.join(ROOT, "ownership");
fs.mkdirSync(DIR, { recursive: true });

interface Rec { tokens: Record<string, string>; verified: Record<string, string> }
const fileOf = (org: string) => path.join(DIR, `${org.replace(/[^a-f0-9]/g, "")}.json`);
const read = (org: string): Rec => { try { return JSON.parse(fs.readFileSync(fileOf(org), "utf8")); } catch { return { tokens: {}, verified: {} }; } };
const write = (org: string, r: Rec) => fs.writeFileSync(fileOf(org), JSON.stringify(r, null, 2));

export const VERIFY_PATH = "/.well-known/performance-easy.txt";
export const fileBody = (token: string) => `performance-easy-verify=${token}`;

/** Every host a run of this project would contact. */
export function hostsOf(p: Project): string[] {
  const urls = new Set<string>([p.baseUrl]);
  if (p.loginUrl) urls.add(p.loginUrl);
  if (p.apiAuth?.loginUrl) urls.add(p.apiAuth.loginUrl);
  for (const s of p.scenarios) if (s.enabled) for (const st of s.steps) if (st.url) urls.add(st.url.replace(/\{\{[^}]*\}\}/g, "x"));
  const hosts = new Set<string>();
  for (const u of urls) { try { hosts.add(new URL(u).host.toLowerCase()); } catch { /* ignored: checkProject reports bad addresses */ } }
  return [...hosts];
}

export const isVerified = (org: string, host: string) => !!read(org).verified[host.toLowerCase()];
export const unverifiedHosts = (org: string, p: Project) => hostsOf(p).filter((h) => !isVerified(org, h));

export function start(org: string, host: string): { token: string; fileUrl: string; body: string } {
  const r = read(org); host = host.toLowerCase();
  const token = r.tokens[host] || (r.tokens[host] = randomBytes(18).toString("base64url"));
  write(org, r);
  return { token, fileUrl: `https://${host}${VERIFY_PATH}`, body: fileBody(token) };
}

export async function verify(org: string, host: string): Promise<{ ok: boolean; message: string }> {
  const r = read(org); host = host.toLowerCase();
  const token = r.tokens[host];
  if (!token) return { ok: false, message: "Start the verification first to get your file." };
  let lastProblem = "";
  for (const scheme of ["https", "http"]) {
    const url = `${scheme}://${host}${VERIFY_PATH}`;
    const blocked = await checkTarget(url);
    if (blocked) return { ok: false, message: blocked };
    try {
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(8000), headers: { "user-agent": "PerformanceEasy-ownership-check" } });
      if (new URL(res.url).host.toLowerCase() !== host) { lastProblem = "The file redirects to a different site."; continue; }
      if (!res.ok) { lastProblem = `${url} returned HTTP ${res.status}.`; continue; }
      const text = (await res.text()).slice(0, 2000);
      if (text.includes(fileBody(token))) { r.verified[host] = new Date().toISOString(); write(org, r); return { ok: true, message: "Ownership verified." }; }
      lastProblem = "The file was found but its content does not match. Copy the text exactly.";
    } catch (e) { lastProblem = `Could not open ${url} (${(e as Error).message}).`; }
  }
  return { ok: false, message: lastProblem || "Could not read the file." };
}

export function status(org: string, p: Project) {
  const r = read(org);
  return hostsOf(p).map((host) => ({ host, verified: !!r.verified[host], verifiedAt: r.verified[host] || null }));
}
