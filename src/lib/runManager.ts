import { randomUUID } from "crypto";
import { Agent, fetch as ufetch } from "undici";
import { loginAll, type Session } from "./auth";
import { blockReason } from "./restrictions";
import { getProject, saveRun } from "./store";
import type { LoadProfile, Project, Run, Scenario, Step, StepStats, TimelinePoint } from "./types";

interface Live {
  run: Run;
  stop: boolean;
  samples: Map<string, { scenario: string; step: Step; ms: number[]; count: number; errors: number; sum: number; min: number; max: number }>;
  buckets: Map<number, { n: number; err: number; sum: number; vus: number }>;
  activeVus: number;
  codes: Record<string, number>;
}

const g = globalThis as unknown as { __runs?: Map<string, Live> };
const live = (g.__runs ??= new Map());
export const getLive = (id: string) => live.get(id);
export const stopRun = (id: string) => { const l = live.get(id); if (l) l.stop = true; return !!l; };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (a: number[], p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : 0);

function fill(t: string, vu: number, username: string) {
  return t
    .replace(/\{\{rand\}\}/g, () => String(Math.floor(Math.random() * 1e9)))
    .replace(/\{\{uuid\}\}/g, () => randomUUID())
    .replace(/\{\{timestamp\}\}/g, () => String(Date.now()))
    .replace(/\{\{vu\}\}/g, String(vu))
    .replace(/\{\{username\}\}/g, username);
}

function snapshot(l: Live): Run {
  const r = l.run;
  const now = r.finishedAt ? new Date(r.finishedAt).getTime() : Date.now();
  r.elapsedSec = Math.round((now - new Date(r.startedAt).getTime()) / 1000);
  const all: number[] = [];
  let req = 0, err = 0, sum = 0;
  const steps: StepStats[] = [];
  for (const [key, s] of l.samples) {
    const sorted = [...s.ms].sort((a, b) => a - b);
    all.push(...s.ms);
    req += s.count; err += s.errors; sum += s.sum;
    steps.push({
      key, scenario: s.scenario, step: s.step.name, method: s.step.method, url: s.step.url,
      count: s.count, errors: s.errors, avgMs: s.count ? Math.round(s.sum / s.count) : 0,
      minMs: s.min === Infinity ? 0 : Math.round(s.min), maxMs: Math.round(s.max),
      p50: Math.round(pct(sorted, 50)), p90: Math.round(pct(sorted, 90)), p95: Math.round(pct(sorted, 95)), p99: Math.round(pct(sorted, 99)),
    });
  }
  all.sort((a, b) => a - b);
  r.steps = steps;
  r.totals = {
    requests: req, errors: err, errorRatePct: req ? +((err / req) * 100).toFixed(2) : 0,
    avgMs: req ? Math.round(sum / req) : 0, p95Ms: Math.round(pct(all, 95)),
    rps: r.elapsedSec ? +(req / r.elapsedSec).toFixed(1) : 0,
  };
  r.timeline = [...l.buckets.entries()].sort((a, b) => a[0] - b[0]).map(([t, b]): TimelinePoint => ({
    t, requests: b.n, errors: b.err, avgMs: b.n ? Math.round(b.sum / b.n) : 0, vus: b.vus,
  }));
  r.statusCodes = { ...l.codes };
  return r;
}

export const currentRun = (id: string) => { const l = live.get(id); return l ? snapshot(l) : null; };

export function startRun(project: Project, profile: LoadProfile): Run {
  const run: Run = {
    id: randomUUID().slice(0, 8), orgId: project.orgId, projectId: project.id, projectName: project.name, profile, status: "preparing",
    startedAt: new Date().toISOString(), elapsedSec: 0,
    totals: { requests: 0, errors: 0, errorRatePct: 0, avgMs: 0, p95Ms: 0, rps: 0 },
    steps: [], timeline: [], statusCodes: {}, errorSamples: [], sessions: [],
  };
  const l: Live = { run, stop: false, samples: new Map(), buckets: new Map(), activeVus: 0, codes: {} };
  live.set(run.id, l);
  void execute(l, project).catch((e) => {
    run.status = "error"; run.message = (e as Error).message; run.finishedAt = new Date().toISOString();
    saveRun(snapshot(l));
  });
  return run;
}

async function execute(l: Live, project: Project) {
  const { run } = l;
  const profile = run.profile;

  // 1. only enabled scenarios, minus steps the restrictions forbid
  const blocked: string[] = [];
  const scenarios: Scenario[] = project.scenarios
    .filter((s) => s.enabled)
    .map((s) => ({
      ...s,
      steps: s.steps.filter((st) => {
        const why = blockReason(project.restrictions, st);
        if (why) blocked.push(`${st.method} ${st.url} (${why})`);
        return !why;
      }),
    }))
    .filter((s) => s.steps.length);
  if (!scenarios.length) throw new Error("No runnable scenarios. Enable at least one scenario (restrictions may have blocked all steps).");
  if (blocked.length) run.message = `${blocked.length} step(s) skipped by restrictions.`;

  // 2. log in each credential (separate users => separate sessions)
  let sessions: Session[] = [];
  const auth = project.apiAuth;
  if (project.credentials.length) sessions = auth.type === "login" ? await apiLoginAll(project) : await loginAll(project);
  run.sessions = sessions.map((s) => ({ label: s.label, loggedIn: s.loggedIn }));
  const usable = sessions.filter((s) => s.loggedIn);
  if (project.credentials.length && !usable.length) throw new Error("Login failed for every credential - cannot run authenticated scenarios.");

  const agent = new Agent({ connections: Math.max(profile.users, 10), keepAliveTimeout: 10000, connect: { rejectUnauthorized: !profile.ignoreTls } });
  const startMs = Date.now();
  const endMs = startMs + profile.durationSec * 1000;
  run.status = "running";
  run.startedAt = new Date(startMs).toISOString();
  const totalWeight = scenarios.reduce((a, s) => a + Math.max(1, s.weight), 0);
  const pick = () => { let x = Math.random() * totalWeight; for (const s of scenarios) { x -= Math.max(1, s.weight); if (x <= 0) return s; } return scenarios[0]; };

  const record = (sc: Scenario, st: Step, ms: number, status: number, err?: string) => {
    const key = `${sc.id}:${st.id}`;
    let s = l.samples.get(key);
    if (!s) l.samples.set(key, (s = { scenario: sc.name, step: st, ms: [], count: 0, errors: 0, sum: 0, min: Infinity, max: 0 }));
    const ok = !err && (st.expectStatus?.length ? st.expectStatus.includes(status) : status >= 200 && status < 400);
    s.count++; s.sum += ms; s.min = Math.min(s.min, ms); s.max = Math.max(s.max, ms);
    if (s.ms.length < 20000) s.ms.push(ms);
    if (!ok) { s.errors++; if (run.errorSamples.length < 50) run.errorSamples.push({ step: `${sc.name} > ${st.name}`, status, message: err || `HTTP ${status}` }); }
    const code = err ? "network" : String(status);
    l.codes[code] = (l.codes[code] || 0) + 1;
    const t = Math.floor((Date.now() - startMs) / 1000);
    const b = l.buckets.get(t) ?? { n: 0, err: 0, sum: 0, vus: 0 };
    b.n++; b.sum += ms; if (!ok) b.err++; b.vus = l.activeVus;
    l.buckets.set(t, b);
  };

  const vuLoop = async (vu: number) => {
    const sess = usable.length ? usable[vu % usable.length] : undefined;
    const username = project.credentials.find((c) => c.id === sess?.credId)?.username ?? "";
    l.activeVus++;
    try {
      while (Date.now() < endMs && !l.stop) {
        const sc = pick();
        for (const st of sc.steps) {
          if (Date.now() >= endMs || l.stop) break;
          const headers: Record<string, string> = { "user-agent": "PerformanceEasy/0.1", ...st.headers };
          if (sc.requiresLogin) {
            if (sess?.cookie) headers.cookie = sess.cookie;
            if (sess?.authHeader) headers.authorization = sess.authHeader;
            if (auth.type === "bearer" && auth.token) headers.authorization = `Bearer ${auth.token}`;
            if (auth.type === "header" && auth.headerName) headers[auth.headerName] = auth.headerValue ?? "";
          }
          const t0 = performance.now();
          try {
            const res = await ufetch(fill(st.url, vu, username), {
              method: st.method, headers, dispatcher: agent, redirect: "follow", signal: AbortSignal.timeout(30000),
              body: st.body && st.method !== "GET" ? fill(st.body, vu, username) : undefined,
            });
            await res.arrayBuffer();
            record(sc, st, performance.now() - t0, res.status);
          } catch (e) {
            record(sc, st, performance.now() - t0, 0, (e as Error).name === "TimeoutError" ? "Timeout (30s)" : (e as Error).message);
          }
          await sleep(st.thinkMs ?? profile.thinkTimeMs);
        }
      }
    } finally { l.activeVus--; }
  };

  const gap = profile.users > 1 ? (profile.rampUpSec * 1000) / profile.users : 0;
  const loops: Promise<void>[] = [];
  const saver = setInterval(() => saveRun(snapshot(l)), 5000);
  for (let i = 0; i < profile.users && !l.stop; i++) {
    loops.push(vuLoop(i));
    if (gap) await sleep(gap);
  }
  await Promise.all(loops);
  clearInterval(saver);
  await agent.close();

  run.status = l.stop ? "stopped" : "finished";
  run.finishedAt = new Date().toISOString();
  snapshot(l);
  const reasons: string[] = [];
  if (run.totals.p95Ms > profile.thresholds.p95Ms) reasons.push(`p95 ${run.totals.p95Ms} ms exceeds ${profile.thresholds.p95Ms} ms`);
  if (run.totals.errorRatePct > profile.thresholds.errorRatePct) reasons.push(`error rate ${run.totals.errorRatePct}% exceeds ${profile.thresholds.errorRatePct}%`);
  run.verdict = { passed: reasons.length === 0, reasons };
  saveRun(run);
  setTimeout(() => live.delete(run.id), 60000);
}

export const projectForRun = getProject;

/** API login: POST the credentials once per user and keep the returned token (no browser needed). */
async function apiLoginAll(project: Project): Promise<Session[]> {
  const a = project.apiAuth;
  if (!a.loginUrl) throw new Error("API login selected but no login URL was given.");
  const out: Session[] = [];
  for (const c of project.credentials) {
    let token = "";
    try {
      const body = (a.loginBody || '{"username":"{{username}}","password":"{{password}}"}')
        .replace(/\{\{username\}\}/g, c.username).replace(/\{\{password\}\}/g, c.password);
      const res = await ufetch(a.loginUrl, { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(20000) });
      if (res.ok) {
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        const v = (a.tokenPath || "token").split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], json);
        if (typeof v === "string") token = v;
      }
    } catch { /* leave token empty = login failed */ }
    out.push({ credId: c.id, label: c.label, loggedIn: !!token, cookie: "", authHeader: token ? `Bearer ${token}` : undefined });
  }
  return out;
}
