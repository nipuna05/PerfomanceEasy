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
      id: uid(), name: "Page navigation (all discovered pages)", type: "navigation", enabled: true,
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
      id: uid(), name: "API reads (XHR calls seen while browsing)", type: "navigation", enabled: true, weight: 2,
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
        id: uid(), name: `CRUD form: ${new URL(f.action).pathname}`, type: "crud", enabled: false, weight: 1,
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
        id: uid(), name: `CRUD API: ${a.method} ${new URL(a.url).pathname}`, type: "crud", enabled: false, weight: 1,
        requiresLogin: loggedIn, generated: true,
        note: why ? `Blocked by restrictions: ${why}.` : "Request body is a placeholder - fill in a real payload first.",
        steps: [s],
      });
    }
  }

  if (r.readOnly) return out.filter((s) => s.type !== "crud"); // read-only: do not even offer write scenarios
  return out;
}
