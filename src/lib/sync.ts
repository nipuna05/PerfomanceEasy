import fs from "fs";
import path from "path";
import { getOrg, hashOf } from "./org";
import { clearTombstone, deleteProject, getProject, getRun, getTombstone, listProjects, listRuns, listTombstones, saveProjectRaw, saveRun } from "./store";
import type { Project, Run } from "./types";

const ROOT = process.env.PE_DATA_DIR || path.join(process.cwd(), "data");
const DIR = path.join(ROOT, "sync");
fs.mkdirSync(DIR, { recursive: true });

export interface SyncSettings {
  serverUrl: string;
  serverPassword?: string; // only if the server has PE_PASSWORD
  includePasswords: boolean; // send saved passwords / tokens to the server?
  lastSync?: string;
  lastResult?: SyncResult;
}
export interface SyncResult { ok: boolean; message: string; pushedProjects: number; pulledProjects: number; pushedRuns: number; pulledRuns: number; deleted: number; at: string }

const settingsFile = (org: string) => path.join(DIR, `${org.replace(/[^a-f0-9]/g, "")}.json`);
export const getSettings = (org: string): SyncSettings | null => { try { return JSON.parse(fs.readFileSync(settingsFile(org), "utf8")); } catch { return null; } };
export const saveSettings = (org: string, s: SyncSettings) => fs.writeFileSync(settingsFile(org), JSON.stringify(s, null, 2));
export const clearSettings = (org: string) => fs.rmSync(settingsFile(org), { force: true });

// ---------- secrets: stay out of the sync unless the user opted in ----------
export function stripSecrets(p: Project): Project {
  const c: Project = JSON.parse(JSON.stringify(p));
  c.credentials = c.credentials.map((x) => ({ ...x, password: "" }));
  c.apiAuth = { ...c.apiAuth, token: "", headerValue: "" };
  return c;
}
/** An incoming project with blank secrets must not wipe secrets we already have. */
export function mergeSecrets(existing: Project | null, incoming: Project): Project {
  if (!existing) return incoming;
  const old = new Map(existing.credentials.map((c) => [c.id, c.password]));
  incoming.credentials = incoming.credentials.map((c) => ({ ...c, password: c.password || old.get(c.id) || "" }));
  incoming.apiAuth = { ...incoming.apiAuth, token: incoming.apiAuth.token || existing.apiAuth?.token || "", headerValue: incoming.apiAuth.headerValue || existing.apiAuth?.headerValue || "" };
  return incoming;
}

const busy = (p: Project) => p.discovery.status === "running" || p.probe?.status === "running";
const done = (r: Run) => r.status === "finished" || r.status === "stopped" || r.status === "error";

// ---------- server side (what a copy offers to others) ----------
export function manifest(org: string) {
  return {
    projects: listProjects(org).filter((p) => !busy(p)).map((p) => ({ id: p.id, updatedAt: p.updatedAt || p.createdAt })),
    runs: listRuns().filter((r) => r.orgId === org && done(r)).map((r) => r.id),
    deleted: listTombstones(org).map((t) => ({ id: t.id, at: t.at })),
  };
}

export function applyProject(org: string, incoming: Project): { applied: boolean; reason?: string } {
  if (!incoming?.id) return { applied: false, reason: "bad project" };
  const local = getProject(incoming.id);
  if (local && local.orgId !== org) return { applied: false, reason: "id belongs to another organization" };
  const stamp = incoming.updatedAt || incoming.createdAt;
  const tomb = getTombstone(incoming.id);
  if (tomb && tomb.orgId === org && tomb.at >= stamp) return { applied: false, reason: "deleted" };
  if (local && (local.updatedAt || local.createdAt) >= stamp) return { applied: false, reason: "local is newer or equal" };
  if (local && busy(local)) return { applied: false, reason: "busy" };
  incoming.orgId = org;
  saveProjectRaw(mergeSecrets(local, incoming));
  if (tomb) clearTombstone(incoming.id);
  return { applied: true };
}

export function applyRun(org: string, run: Run): boolean {
  if (!run?.id || !done(run) || getRun(run.id)) return false;
  run.orgId = org;
  saveRun(run);
  return true;
}

export function applyDelete(org: string, id: string, at: string): boolean {
  const p = getProject(id);
  if (p && p.orgId === org && (p.updatedAt || p.createdAt) < at) { deleteProject(id, at); return true; }
  return false;
}

// ---------- client side (pull from / push to the other copy) ----------
async function call<T>(s: SyncSettings, code: string, method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { "x-pe-org": code, "content-type": "application/json" };
  if (s.serverPassword) headers.authorization = "Basic " + Buffer.from(`sync:${s.serverPassword}`).toString("base64");
  const res = await fetch(s.serverUrl.replace(/\/$/, "") + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (res.status === 401) throw new Error("The server refused the organization code or password.");
  if (!res.ok) throw new Error(`Server answered HTTP ${res.status} for ${url}`);
  return (await res.json()) as T;
}

export async function syncNow(org: string): Promise<SyncResult> {
  const s = getSettings(org), o = getOrg(org);
  const r: SyncResult = { ok: false, message: "", pushedProjects: 0, pulledProjects: 0, pushedRuns: 0, pulledRuns: 0, deleted: 0, at: new Date().toISOString() };
  if (!s || !o) { r.message = "Not connected to a server."; return r; }
  try {
    const remote = await call<ReturnType<typeof manifest>>(s, o.code, "GET", "/api/sync/manifest");
    const rp = new Map(remote.projects.map((p) => [p.id, p.updatedAt]));
    const rd = new Map(remote.deleted.map((d) => [d.id, d.at]));

    // 1. deletions made on the server happen here first ...
    for (const [id, at] of rd) if (applyDelete(org, id, at)) r.deleted++;
    // 2. ... then look at what is left locally (so we never push a project we just deleted)
    const local = manifest(org);
    const lp = new Map(local.projects.map((p) => [p.id, p.updatedAt]));
    const ld = new Map(local.deleted.map((d) => [d.id, d.at]));
    // 3. deletions made here are sent to the server
    for (const [id, at] of ld) if (rp.has(id) && (rp.get(id) as string) < at) { await call(s, o.code, "POST", "/api/sync/deleted", { id, at }); r.deleted++; rp.delete(id); }

    for (const id of new Set([...rp.keys(), ...lp.keys()])) {
      const a = lp.get(id), b = rp.get(id);
      if (a && (!b || a > b) && !ld.has(id)) {
        const p = getProject(id)!;
        const res = await call<{ applied: boolean }>(s, o.code, "PUT", `/api/sync/projects/${id}`, s.includePasswords ? p : stripSecrets(p));
        if (res.applied) r.pushedProjects++;
      } else if (b && (!a || b > a) && !rd.has(id)) {
        const p = await call<Project>(s, o.code, "GET", `/api/sync/projects/${id}`);
        if (applyProject(org, p).applied) r.pulledProjects++;
      }
    }
    const lr = new Set(local.runs), rr = new Set(remote.runs);
    for (const id of lr) if (!rr.has(id)) { const run = getRun(id); if (run) { await call(s, o.code, "PUT", `/api/sync/runs/${id}`, run); r.pushedRuns++; } }
    for (const id of rr) if (!lr.has(id)) { const run = await call<Run>(s, o.code, "GET", `/api/sync/runs/${id}`); if (applyRun(org, run)) r.pulledRuns++; }
    r.ok = true;
    r.message = `Synced: ${r.pushedProjects + r.pulledProjects} project change(s), ${r.pushedRuns + r.pulledRuns} run(s), ${r.deleted} deletion(s).`;
  } catch (e) {
    r.message = (e as Error).message.replace(/^fetch failed$/, "Cannot reach the server. Check the address and your connection.");
    if ((e as { cause?: { code?: string } }).cause?.code) r.message = "Cannot reach the server. Check the address and your connection.";
  }
  saveSettings(org, { ...s, lastSync: r.ok ? r.at : s.lastSync, lastResult: r });
  return r;
}
export const hashForCode = hashOf;
