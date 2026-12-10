import { blockReason, isExcluded } from "./restrictions";
import { uid } from "./store";
import type { PageInfo, Project, Scenario, Step } from "./types";

const step = (name: string, method: Step["method"], url: string, extra: Partial<Step> = {}): Step => ({
  id: uid(), name, method, url, headers: {}, ...extra,
});

const sampleValue = (f: { name: string; type: string; value?: string }): string => {
  if (f.value) return f.value; // hidden fields (csrf etc.)
  const n = f.name.toLowerCase();
  if (f.type === "email" || n.includes("email")) return "perf_{{rand}}@example.com";
  if (f.type === "number" || /qty|amount|price|age|count/.test(n)) return "10";
  if (f.type === "tel" || n.includes("phone")) return "07{{rand}}";
  if (f.type === "date") return "2026-01-15";
  if (f.type === "checkbox") return "on";
  return `perf_${f.name}_{{rand}}`;
};

/** Auto-builds scenarios from what the crawler saw. Write operations are always generated disabled. */
export function buildScenarios(project: Project, pages: PageInfo[]): Scenario[] {
  const r = project.restrictions;
  const out: Scenario[] = [];
  const loggedIn = project.credentials.length > 0;

  // 1. Page navigation - every page in discovery order
  if (pages.length) {
    out.push({
      id: uid(), key: "nav:pages", name: "Page navigation (all discovered pages)", type: "navigation", enabled: true,
      weight: 3, requiresLogin: loggedIn, generated: true,
      note: `${pages.length} pages found by the crawler.`,
      steps: pages.filter((p) => !isExcluded(r, p.url)).map((p) => step(p.title.slice(0, 60) || p.url, "GET", p.url, { thinkMs: 1000 })),
    });
  }

  // 2. Background API reads seen while pages loaded (GET only, safe)
  const apiGets = new Map<string, Step>();
  for (const p of pages)
    for (const a of p.apiCalls)
      if (a.method === "GET" && a.status < 400 && !isExcluded(r, a.url) && !apiGets.has(a.url))
        apiGets.set(a.url, step(`API ${new URL(a.url).pathname}`, "GET", a.url, { headers: { accept: "application/json" } }));
  if (apiGets.size)
    out.push({
      id: uid(), key: "nav:api-reads", name: "API reads (XHR calls seen while browsing)", type: "navigation", enabled: true, weight: 2,
      requiresLogin: loggedIn, generated: true, steps: [...apiGets.values()].slice(0, 40),
    });

  // 3. CRUD - from write-capable forms and write XHR calls. Disabled by default: review before enabling.
  for (const p of pages) {
    for (const f of p.forms) {
      if (f.method === "GET" || f.fields.length === 0) continue;
      const s = step(`Submit form ${new URL(f.action).pathname}`, "POST", f.action, {
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: f.fields.filter((x) => !["submit", "button", "file"].includes(x.type)).map((x) => `${encodeURIComponent(x.name)}=${encodeURIComponent(sampleValue(x))}`).join("&"),
      });
      const why = blockReason(r, s);
      out.push({
        id: uid(), key: `crud:form:${new URL(f.action).pathname}`, name: `CRUD form: ${new URL(f.action).pathname}`, type: "crud", enabled: false, weight: 1,
        requiresLogin: loggedIn, generated: true,
        note: why ? `Blocked by restrictions: ${why}.` : "Creates real data. Review fields (CSRF tokens go stale), then enable.",
        steps: [step(`Open ${p.title.slice(0, 40)}`, "GET", p.url), s],
      });
    }
    for (const a of p.apiCalls) {
      if (a.method === "GET" || isExcluded(r, a.url)) continue;
      const s = step(`${a.method} ${new URL(a.url).pathname}`, a.method as Step["method"], a.url, { headers: { "content-type": "application/json" }, body: "{}" });
      const why = blockReason(r, s);
      out.push({
        id: uid(), key: `crud:api:${a.method} ${new URL(a.url).pathname}`, name: `CRUD API: ${a.method} ${new URL(a.url).pathname}`, type: "crud", enabled: false, weight: 1,
        requiresLogin: loggedIn, generated: true,
        note: why ? `Blocked by restrictions: ${why}.` : "Request body is a placeholder - fill in a real payload first.",
        steps: [s],
      });
    }
  }

  if (r.readOnly) return out.filter((s) => s.type !== "crud"); // read-only: do not even offer write scenarios
  return out;
}

export interface MergeResult { merged: Scenario[]; added: string[]; gone: string[]; newSteps: number }

const stepKey = (s: Step) => `${s.method} ${s.url}`;

/**
 * Re-analysis keeps the checklist: existing scenarios (with the user's edits, enabled flags and weights) stay,
 * new ones are added and flagged NEW, and ones that disappeared are flagged GONE instead of being deleted.
 * `prefixes` limits "gone" detection to the scenario keys this analysis is responsible for.
 */
export function mergeScenarios(existing: Scenario[], fresh: Scenario[], prefixes: string[]): MergeResult {
  const now = new Date().toISOString();
  const merged = existing.map((e) => ({ ...e }));
  const added: string[] = [];
  let newSteps = 0;
  const freshKeys = new Set(fresh.map((f) => f.key));
  for (const f of fresh) {
    const e = merged.find((x) => x.key && x.key === f.key);
    if (!e) {
      merged.push({ ...f, isNew: true, addedAt: now });
      added.push(f.name);
      continue;
    }
    e.gone = false;
    if (e.type === "navigation" || e.type === "api") {
      const have = new Set(e.steps.map(stepKey));
      const extra = f.steps.filter((s) => !have.has(stepKey(s)));
      if (extra.length) {
        e.steps = [...e.steps, ...extra];
        e.isNew = true;
        e.note = `${extra.length} new step(s) found on ${new Date(now).toLocaleDateString()}. ${e.note ?? ""}`.trim();
        newSteps += extra.length;
      }
    }
  }
  const gone: string[] = [];
  for (const e of merged)
    if (e.key && prefixes.some((p) => e.key!.startsWith(p)) && !freshKeys.has(e.key) && !e.gone) {
      e.gone = true;
      e.enabled = false;
      gone.push(e.name);
    }
  return { merged, added, gone, newSteps };
}
