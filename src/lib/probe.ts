import { launch } from "./auth";
import { discover } from "./crawler";
import { getProject, saveProject } from "./store";
import type { Probe } from "./types";

/** Opens the site anonymously and decides whether a login is required. */
async function analyse(baseUrl: string): Promise<Probe> {
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const res = await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    const status = res?.status() ?? 0;
    const finalUrl = page.url();
    const pwd = await page.locator('input[type="password"]:visible').count();
    const redirected = new URL(finalUrl).pathname.replace(/\/$/, "") !== new URL(baseUrl).pathname.replace(/\/$/, "");
    const looksLogin = /log\s?in|sign\s?in|auth|account\/login|sso/i.test(new URL(finalUrl).pathname + new URL(finalUrl).search);
    const at = new Date().toISOString();

    if (status === 401 || status === 403)
      return { status: "done", needsLogin: true, loginUrl: finalUrl, reason: `The site answered HTTP ${status} (access denied) without a login.`, at };
    if (pwd > 0)
      return { status: "done", needsLogin: true, loginUrl: finalUrl, reason: redirected ? "You are redirected to a login page when opening the site." : "The first page is a login form.", at };
    if (redirected && looksLogin)
      return { status: "done", needsLogin: true, loginUrl: finalUrl, reason: "You are redirected to a sign-in address when opening the site.", at };
    if (status >= 500 || status === 0)
      return { status: "error", reason: `Could not open the site (HTTP ${status || "no response"}). Check the URL.`, at };

    const link = page.getByRole("link", { name: /log\s?in|sign\s?in/i }).first();
    if (await link.count()) {
      const href = await link.getAttribute("href").catch(() => null);
      return { status: "done", needsLogin: false, optionalLogin: true, loginUrl: href ? new URL(href, finalUrl).href : undefined, reason: "Public pages open without a login, but the site also has a Log in link (logged-in areas may exist).", at };
    }
    return { status: "done", needsLogin: false, reason: "The site opens without a login.", at };
  } finally {
    await browser.close();
  }
}

/** Probe first, then start the full analysis automatically when nothing more is needed from the user. */
export async function probeSite(projectId: string) {
  const set = (fn: (p: NonNullable<ReturnType<typeof getProject>>) => void) => {
    const p = getProject(projectId);
    if (!p) return null;
    fn(p);
    saveProject(p);
    return p;
  };
  set((p) => (p.probe = { status: "running" }));
  const p0 = getProject(projectId);
  if (!p0) return;
  let result: Probe;
  try {
    result = await analyse(p0.baseUrl);
  } catch (e) {
    result = { status: "error", reason: (e as Error).message.split("\n")[0], at: new Date().toISOString() };
  }
  const p = set((x) => {
    x.probe = result;
    if (result.needsLogin && result.loginUrl && !x.loginUrl) x.loginUrl = result.loginUrl;
  });
  if (!p || result.status === "error") return;
  // public site, or credentials already supplied: analyse straight away
  if (!result.needsLogin || p.credentials.length) await discover(projectId);
}
