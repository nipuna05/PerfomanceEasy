import dns from "dns/promises";
import net from "net";
import type { Project } from "./types";

/**
 * Safety switches for a hosted copy (all optional; unset = no restriction, which is fine on your own PC):
 *   PE_ADMIN_KEY         creating an organization requires this key
 *   PE_ALLOWED_TARGETS   comma list of hosts that may be tested, e.g. "*.mycompany.com,api.partner.io"
 *   PE_BLOCK_PRIVATE=1   never test localhost / private network / cloud metadata addresses
 *   PE_PRIVATE_ALLOW     exceptions to that block: hosts or IPv4 ranges that may be tested, e.g. "*.mycompany.local,10.20.0.0/16,dev-server"
 *                        (cloud metadata 169.254.x.x is never allowed)
 *   PE_MAX_USERS, PE_MAX_DURATION   caps for one load test (users, seconds)
 */
const list = (v?: string) => (v || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
export const adminKeyRequired = () => !!process.env.PE_ADMIN_KEY;
/** PE_SIGNUP=open: anyone may create an organization by filling in a short form (with limits). */
export const signupOpen = () => process.env.PE_SIGNUP === "open";
export const signupPerDay = () => Math.max(1, Number(process.env.PE_SIGNUP_PER_DAY) || 3);
export const maxOrgs = () => Math.max(1, Number(process.env.PE_MAX_ORGS) || 200);
/** Organizations that signed themselves up get smaller test limits than ones you create. */
/** Cap for sites whose ownership the user has proven: whatever the server owner allows overall. */
export const verifiedUsersCap = () => maxUsers();
export const verifiedDurationCap = () => maxDuration();
export const usersCapFor = (tier?: string) => tier === "signup" ? Math.min(maxUsers(), Math.max(1, Number(process.env.PE_SIGNUP_MAX_USERS) || 20)) : maxUsers();
export const durationCapFor = (tier?: string) => tier === "signup" ? Math.min(maxDuration(), Math.max(5, Number(process.env.PE_SIGNUP_MAX_DURATION) || 300)) : maxDuration();
export const maxUsers = () => Math.max(1, Number(process.env.PE_MAX_USERS) || 2000);
export const maxDuration = () => Math.max(5, Number(process.env.PE_MAX_DURATION) || 7200);

const hostMatches = (host: string, pattern: string) =>
  pattern.startsWith("*.") ? host === pattern.slice(2) || host.endsWith(pattern.slice(1)) : host === pattern;

const ipToInt = (ip: string) => ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
/** "10.20.0.0/16" or a single IPv4 address. */
function inRange(ip: string, rule: string): boolean {
  if (!net.isIPv4(ip)) return false;
  const [base, bits] = rule.split("/");
  if (!net.isIPv4(base)) return false;
  const n = bits === undefined ? 32 : Math.min(32, Math.max(0, Number(bits)));
  if (n === 0) return false; // "0.0.0.0/0" would allow everything: refuse
  const mask = n === 32 ? 0xffffffff : (~((1 << (32 - n)) - 1)) >>> 0;
  return (ipToInt(ip) & mask) >>> 0 === (ipToInt(base) & mask) >>> 0;
}
/** May this private address be tested because the admin allowed this host or range? */
function privateAllowed(host: string, ip: string): boolean {
  if (ip.startsWith("169.254.")) return false; // cloud metadata: never
  return list(process.env.PE_PRIVATE_ALLOW).some((r) => hostMatches(host, r) || inRange(ip, r));
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const x = ip.toLowerCase();
  if (x.startsWith("::ffff:")) return isPrivateIp(x.slice(7));
  return x === "::1" || x === "::" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80");
}

/** null = allowed, otherwise a message for the user. */
export async function checkTarget(rawUrl: string): Promise<string | null> {
  let u: URL;
  try { u = new URL(rawUrl); } catch { return `"${rawUrl}" is not a valid address.`; }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const allowed = list(process.env.PE_ALLOWED_TARGETS);
  if (allowed.length && !allowed.some((p) => hostMatches(host, p)))
    return `This server only allows testing these sites: ${allowed.join(", ")}. "${host}" is not on the list.`;
  if (process.env.PE_BLOCK_PRIVATE === "1") {
    const ips = net.isIP(host) ? [host] : await dns.lookup(host, { all: true }).then((r) => r.map((x) => x.address)).catch(() => []);
    if (!ips.length) return `Could not resolve "${host}".`;
    if (ips.some((ip) => isPrivateIp(ip) && !privateAllowed(host, ip))) return `"${host}" is on a private network (localhost or an internal address), which this server cannot reach. Websites on the internet are fine, including pages behind a login. For internal sites use the desktop app on that network, or ask the server owner to allow that address.`;
  }
  return null;
}

/** Every address a run would contact: site, login, API login and the steps of enabled scenarios. */
export async function checkProject(p: Project): Promise<string | null> {
  const urls = new Set<string>([p.baseUrl]);
  if (p.loginUrl) urls.add(p.loginUrl);
  if (p.apiAuth?.loginUrl) urls.add(p.apiAuth.loginUrl);
  for (const s of p.scenarios) if (s.enabled) for (const st of s.steps) if (st.url) urls.add(st.url.replace(/\{\{[^}]*\}\}/g, "x"));
  const hosts = new Map<string, string>();
  for (const u of urls) { try { const h = new URL(u).host; if (!hosts.has(h)) hosts.set(h, u); } catch { return `"${u}" is not a valid address.`; } }
  for (const u of hosts.values()) { const m = await checkTarget(u); if (m) return m; }
  return null;
}

// --- tiny in-memory brute-force guard: 10 failed attempts per 10 minutes per client ---
const fails = new Map<string, number[]>();
export const clientId = (req: Request) => (req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "local").split(",")[0].trim();
export function tooManyFailures(id: string): boolean {
  const now = Date.now();
  const recent = (fails.get(id) || []).filter((t) => now - t < 600000);
  fails.set(id, recent);
  return recent.length >= 10;
}
export const recordFailure = (id: string) => fails.set(id, [...(fails.get(id) || []), Date.now()]);
