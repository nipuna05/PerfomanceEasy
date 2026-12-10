export interface Credential {
  id: string;
  label: string; // e.g. "Admin", "Normal user"
  username: string;
  password: string;
}

export interface Step {
  id: string;
  name: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string; // absolute; supports {{rand}} {{uuid}} {{timestamp}} {{vu}} {{username}}
  headers: Record<string, string>;
  body?: string;
  expectStatus?: number[]; // default: any 2xx/3xx
  thinkMs?: number; // overrides the profile think time
}

export interface Scenario {
  id: string;
  name: string;
  type: "navigation" | "crud" | "api" | "custom";
  enabled: boolean;
  weight: number; // relative share of virtual users
  requiresLogin: boolean;
  generated: boolean;
  note?: string;
  steps: Step[];
}

export interface PageInfo {
  url: string;
  title: string;
  status: number;
  depth: number;
  links: number;
  forms: FormInfo[];
  apiCalls: { method: string; url: string; status: number }[];
  loadMs: number;
  consoleErrors: string[];
  failedRequests: { method: string; url: string; status: number; reason?: string }[];
}

export interface Finding {
  id: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  category: "Availability" | "Performance" | "Functional" | "Console" | "Authentication" | "Load test";
  title: string;
  where: string;
  detail: string;
  standard: string;
}

export interface FormInfo {
  action: string;
  method: string;
  fields: { name: string; type: string; required: boolean; value?: string }[];
}

export interface Restrictions {
  readOnly: boolean; // true = never send POST/PUT/PATCH/DELETE anywhere
  excludePaths: string[]; // URL patterns never crawled or tested (supports * wildcard)
  noCrudPaths: string[]; // URL patterns where only GET is allowed (supports * wildcard)
  notes: string; // free text limitations, e.g. "production system, max 20 users"
}

export interface ApiAuth {
  type: "none" | "bearer" | "header" | "login";
  token?: string; // bearer
  headerName?: string; // header (e.g. X-API-Key)
  headerValue?: string;
  loginUrl?: string; // login: POST here once per credential
  loginBody?: string; // JSON with {{username}} and {{password}}
  tokenPath?: string; // where the token is in the response, e.g. data.accessToken
}

export interface Project {
  id: string;
  name: string;
  baseUrl: string;
  loginUrl?: string;
  credentials: Credential[];
  maxPages: number;
  maxDepth: number;
  restrictions: Restrictions;
  apiAuth: ApiAuth;
  scenarios: Scenario[];
  discovery: {
    status: "idle" | "running" | "done" | "error";
    log: string[];
    pages: PageInfo[];
    loginOk?: boolean;
    at?: string;
  };
  createdAt: string;
}

export interface LoadProfile {
  users: number;
  rampUpSec: number;
  durationSec: number;
  thinkTimeMs: number;
  ignoreTls: boolean;
  thresholds: { p95Ms: number; errorRatePct: number };
}

export interface StepStats {
  key: string;
  scenario: string;
  step: string;
  method: string;
  url: string;
  count: number;
  errors: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
}

export interface TimelinePoint {
  t: number; // seconds since start
  requests: number;
  errors: number;
  avgMs: number;
  vus: number;
}

export interface Run {
  id: string;
  projectId: string;
  projectName: string;
  profile: LoadProfile;
  status: "preparing" | "running" | "finished" | "stopped" | "error";
  message?: string;
  startedAt: string;
  finishedAt?: string;
  elapsedSec: number;
  totals: {
    requests: number;
    errors: number;
    errorRatePct: number;
    avgMs: number;
    p95Ms: number;
    rps: number;
  };
  steps: StepStats[];
  timeline: TimelinePoint[];
  statusCodes: Record<string, number>;
  errorSamples: { step: string; status: number; message: string }[];
  verdict?: { passed: boolean; reasons: string[] };
  sessions: { label: string; loggedIn: boolean }[];
}
