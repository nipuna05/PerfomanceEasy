import YAML from "yaml";
import { blockReason } from "./restrictions";
import { uid } from "./store";
import type { Project, Scenario, Step } from "./types";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const METHODS = ["get", "post", "put", "patch", "delete"] as const;

const step = (name: string, method: Step["method"], url: string, body?: string, headers: Record<string, string> = {}): Step => ({
  id: uid(), name, method, url, headers: body ? { "content-type": "application/json", ...headers } : headers, body,
});

/** Builds a sample JSON value from an OpenAPI schema. */
function sample(schema: Json | undefined, root: Json, depth = 0): unknown {
  if (!schema || depth > 4) return null;
  if (schema.$ref) {
    const target = String(schema.$ref).replace(/^#\//, "").split("/").reduce((o: Json, k) => o?.[k], root);
    return sample(target, root, depth + 1);
  }
  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;
  if (schema.enum?.length) return schema.enum[0];
  if (schema.allOf) return Object.assign({}, ...schema.allOf.map((s: Json) => sample(s, root, depth + 1)));
  const t = schema.type || (schema.properties ? "object" : undefined);
  if (t === "object") return Object.fromEntries(Object.entries<Json>(schema.properties || {}).map(([k, v]) => [k, sample(v, root, depth + 1)]));
  if (t === "array") return [sample(schema.items, root, depth + 1)];
  if (t === "integer" || t === "number") return schema.minimum ?? 1;
  if (t === "boolean") return true;
  if (schema.format === "email") return "perf_{{rand}}@example.com";
  if (schema.format === "date-time") return "2026-01-15T10:00:00Z";
  if (schema.format === "uuid") return "{{uuid}}";
  return "perf_{{rand}}";
}

function paramValue(p: Json, root: Json): string {
  const sch = p.schema || p;
  const v = p.example ?? sch.example ?? sch.default ?? (sch.enum ? sch.enum[0] : undefined);
  if (v !== undefined) return String(v);
  if (sch.format === "uuid") return "{{uuid}}";
  return sch.type === "integer" || sch.type === "number" ? "1" : "sample";
}

export function fromOpenApi(spec: Json, specUrl: string | undefined, baseOverride?: string): { endpoints: Endpoint[]; base: string } {
  let base = baseOverride?.trim();
  if (!base) {
    if (spec.servers?.[0]?.url) base = new URL(spec.servers[0].url, specUrl || "http://localhost").href;
    else if (spec.host) base = `${(spec.schemes || ["https"])[0]}://${spec.host}${spec.basePath || ""}`;
    else if (specUrl) base = new URL(specUrl).origin;
    else throw new Error("Spec has no server URL - fill in 'API base URL'.");
  }
  base = base.replace(/\/$/, "");
  const endpoints: Endpoint[] = [];
  for (const [p, item] of Object.entries<Json>(spec.paths || {})) {
    for (const m of METHODS) {
      const op = item[m];
      if (!op) continue;
      const params: Json[] = [...(item.parameters || []), ...(op.parameters || [])].map((x) => (x.$ref ? String(x.$ref).replace(/^#\//, "").split("/").reduce((o: Json, k) => o?.[k], spec) : x));
      let path = p.replace(/\{([^}]+)\}/g, (_, n) => encodeURIComponent(paramValue(params.find((x) => x.in === "path" && x.name === n) || {}, spec)));
      const q = params.filter((x) => x.in === "query" && x.required).map((x) => `${encodeURIComponent(x.name)}=${encodeURIComponent(paramValue(x, spec))}`);
      if (q.length) path += `?${q.join("&")}`;
      const headers: Record<string, string> = {};
      for (const h of params.filter((x) => x.in === "header" && x.required)) headers[h.name] = paramValue(h, spec);
      const bodySchema = op.requestBody?.content?.["application/json"]?.schema ?? params.find((x) => x.in === "body")?.schema;
      endpoints.push({
        group: op.tags?.[0] || "General", name: op.summary || op.operationId || `${m.toUpperCase()} ${p}`,
        method: m.toUpperCase() as Step["method"], url: base + path, headers,
        body: bodySchema && m !== "get" && m !== "delete" ? JSON.stringify(sample(bodySchema, spec)) : undefined,
      });
    }
  }
  return { endpoints, base };
}

export interface Endpoint { group: string; name: string; method: Step["method"]; url: string; headers: Record<string, string>; body?: string }

export function fromPostman(col: Json): Endpoint[] {
  const vars: Record<string, string> = Object.fromEntries((col.variable || []).map((v: Json) => [v.key, String(v.value ?? "")]));
  const sub = (s: string) => s.replace(/\{\{([^}]+)\}\}/g, (m, k) => vars[k] ?? m);
  const out: Endpoint[] = [];
  const walk = (items: Json[], group: string) => {
    for (const it of items) {
      if (it.item) { walk(it.item, it.name || group); continue; }
      const r = it.request;
      if (!r) continue;
      const method = String(r.method || "GET").toUpperCase();
      if (!METHODS.includes(method.toLowerCase() as (typeof METHODS)[number])) continue;
      const raw = typeof r.url === "string" ? r.url : r.url?.raw || "";
      const headers: Record<string, string> = {};
      for (const h of r.header || []) if (!h.disabled && h.key) headers[h.key] = sub(String(h.value ?? ""));
      out.push({ group, name: it.name || `${method} ${raw}`, method: method as Step["method"], url: sub(raw), headers, body: r.body?.mode === "raw" ? sub(r.body.raw || "") : undefined });
    }
  };
  walk(col.item || [], "General");
  return out;
}

/** Turns endpoints into scenarios: reads enabled, writes disabled (and dropped in read-only mode). */
export function endpointsToScenarios(project: Project, endpoints: Endpoint[]): { scenarios: Scenario[]; skipped: number } {
  const r = project.restrictions;
  const groups = new Map<string, Endpoint[]>();
  for (const e of endpoints) groups.set(e.group, [...(groups.get(e.group) || []), e]);
  const scenarios: Scenario[] = [];
  let skipped = 0;
  const needsAuth = project.apiAuth.type !== "none" || project.credentials.length > 0;
  for (const [g, list] of groups) {
    const reads = list.filter((e) => e.method === "GET" && !blockReason(r, e));
    const writes = list.filter((e) => e.method !== "GET");
    skipped += list.filter((e) => e.method === "GET").length - reads.length;
    if (reads.length)
      scenarios.push({ id: uid(), key: `api:reads:${g}`, name: `API reads: ${g}`, type: "api", enabled: true, weight: 2, requiresLogin: needsAuth, generated: true, note: `${reads.length} GET endpoints.`, steps: reads.map((e) => step(e.name, "GET", e.url, undefined, e.headers)) });
    if (r.readOnly) { skipped += writes.length; continue; }
    if (writes.length) {
      const ok = writes.filter((e) => !blockReason(r, e));
      skipped += writes.length - ok.length;
      if (ok.length)
        scenarios.push({ id: uid(), key: `api:writes:${g}`, name: `API writes: ${g}`, type: "crud", enabled: false, weight: 1, requiresLogin: needsAuth, generated: true,
          note: "Creates / changes real data. Check the sample payloads, then enable.", steps: ok.map((e) => step(e.name, e.method, e.url, e.body, e.headers)) });
    }
  }
  return { scenarios, skipped };
}

export async function importApi(project: Project, kind: "openapi" | "postman", source: "url" | "text", value: string, baseOverride?: string) {
  let text = value;
  let specUrl: string | undefined;
  if (source === "url") {
    specUrl = value.trim();
    const res = await fetch(specUrl, { headers: { accept: "application/json, application/yaml, */*" }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Could not download spec: HTTP ${res.status}`);
    text = await res.text();
  }
  let doc: Json;
  try { doc = JSON.parse(text); } catch { doc = YAML.parse(text); }
  if (!doc || typeof doc !== "object") throw new Error("File is not valid JSON or YAML.");
  const endpoints = kind === "postman" ? fromPostman(doc) : fromOpenApi(doc, specUrl, baseOverride).endpoints;
  if (!endpoints.length) throw new Error("No endpoints found in that file.");
  return { endpoints, ...endpointsToScenarios(project, endpoints) };
}
