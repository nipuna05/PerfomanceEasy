import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type { Project, Run } from "./types";

const ROOT = process.env.PE_DATA_DIR || path.join(process.cwd(), "data");
const PROJECTS = path.join(ROOT, "projects");
const RUNS = path.join(ROOT, "runs");
for (const d of [PROJECTS, RUNS]) fs.mkdirSync(d, { recursive: true });

const safe = (id: string) => id.replace(/[^a-zA-Z0-9-]/g, "");
const file = (dir: string, id: string) => path.join(dir, `${safe(id)}.json`);

function readJson<T>(f: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8")) as T;
  } catch {
    return null;
  }
}

export const uid = () => randomUUID().slice(0, 8);

export function listProjects(orgId: string): Project[] {
  return fs
    .readdirSync(PROJECTS)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson<Project>(path.join(PROJECTS, f)))
    .filter((p): p is Project => !!p && p.orgId === orgId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getProject(id: string): Project | null {
  const p = readJson<Project>(file(PROJECTS, id));
  if (p && !p.restrictions) p.restrictions = { readOnly: false, excludePaths: [], noCrudPaths: [], notes: "" };
  if (p && !p.apiAuth) p.apiAuth = { type: "none" };
  return p;
}

/** Normal save: stamps the change time. */
export function saveProject(p: Project) {
  p.updatedAt = new Date().toISOString();
  fs.writeFileSync(file(PROJECTS, p.id), JSON.stringify(p, null, 2));
}

/** Save exactly as received (sync keeps the original change time). */
export function saveProjectRaw(p: Project) {
  fs.writeFileSync(file(PROJECTS, p.id), JSON.stringify(p, null, 2));
}

// Deleting leaves a marker so a later sync deletes the project on the other side too (instead of bringing it back).
const TOMBS = path.join(ROOT, "tombstones");
fs.mkdirSync(TOMBS, { recursive: true });
export interface Tombstone { id: string; orgId: string; at: string }
export const getTombstone = (id: string) => readJson<Tombstone>(file(TOMBS, id));
export const listTombstones = (orgId: string): Tombstone[] =>
  fs.readdirSync(TOMBS).map((f) => readJson<Tombstone>(path.join(TOMBS, f))).filter((t): t is Tombstone => !!t && t.orgId === orgId);
export const writeTombstone = (t: Tombstone) => fs.writeFileSync(file(TOMBS, t.id), JSON.stringify(t));
export const clearTombstone = (id: string) => fs.rmSync(file(TOMBS, id), { force: true });

export function deleteProject(id: string, at = new Date().toISOString()) {
  const p = readJson<Project>(file(PROJECTS, id));
  fs.rmSync(file(PROJECTS, id), { force: true });
  if (p?.orgId) writeTombstone({ id, orgId: p.orgId, at });
}

export function newProject(input: Partial<Project>, orgId: string): Project {
  const p: Project = {
    id: uid(),
    orgId,
    name: input.name || "Untitled project",
    baseUrl: (input.baseUrl || "").trim(),
    loginUrl: input.loginUrl?.trim() || undefined,
    credentials: input.credentials || [],
    maxPages: input.maxPages ?? 25,
    maxDepth: input.maxDepth ?? 3,
    restrictions: input.restrictions || { readOnly: false, excludePaths: [], noCrudPaths: [], notes: "" },
    apiAuth: input.apiAuth || { type: "none" },
    scenarios: [],
    discovery: { status: "idle", log: [], pages: [] },
    createdAt: new Date().toISOString(),
  };
  saveProject(p);
  return p;
}

export const getRun = (id: string) => readJson<Run>(file(RUNS, id));
export const saveRun = (r: Run) => fs.writeFileSync(file(RUNS, r.id), JSON.stringify(r));

export function listRuns(projectId?: string): Run[] {
  return fs
    .readdirSync(RUNS)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson<Run>(path.join(RUNS, f)))
    .filter((r): r is Run => !!r && (!projectId || r.projectId === projectId))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
