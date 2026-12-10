import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import type { Credential, Project } from "./types";

export interface Session {
  credId: string;
  label: string;
  loggedIn: boolean;
  cookie: string; // Cookie header value
  authHeader?: string; // Bearer token etc. seen on requests after login
}

export async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true, args: process.env.PE_NO_SANDBOX ? ["--no-sandbox", "--disable-dev-shm-usage"] : [] });
  } catch (e) {
    throw new Error(
      "Could not start Chromium. Run `npm run setup` once to install the browser. (" + (e as Error).message.split("\n")[0] + ")"
    );
  }
}

async function findPasswordPage(page: Page, baseUrl: string): Promise<boolean> {
  const has = async () => (await page.locator('input[type="password"]:visible').count()) > 0;
  if (await has()) return true;
  // try a visible "login / sign in" link or common paths
  const link = page.getByRole("link", { name: /log\s?in|sign\s?in/i }).first();
  if (await link.count()) {
    await link.click().catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    if (await has()) return true;
  }
  for (const p of ["/login", "/signin", "/account/login", "/auth/login", "/Login"]) {
    await page.goto(new URL(p, baseUrl).href, { waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
    if (await has()) return true;
  }
  return false;
}

/** Logs in through a real browser form. Returns whether it looks successful. */
export async function loginInPage(page: Page, project: Project, cred: Credential): Promise<boolean> {
  await page.goto(project.loginUrl || project.baseUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  if (!(await findPasswordPage(page, project.baseUrl))) return false;

  const pwd = page.locator('input[type="password"]:visible').first();
  // username = the closest visible text/email input before the password field in the same form/page
  const userInput = page
    .locator('input:visible:not([type=password]):not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button])')
    .first();
  const hadPwdUrl = page.url();
  if (await userInput.count()) await userInput.fill(cred.username);
  await pwd.fill(cred.password);

  const submit = page
    .locator('button[type=submit]:visible, input[type=submit]:visible, button:visible:has-text("Log in"), button:visible:has-text("Login"), button:visible:has-text("Sign in")')
    .first();
  if (await submit.count()) await submit.click().catch(() => {});
  else await pwd.press("Enter");

  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  const stillPwd = (await page.locator('input[type="password"]:visible').count()) > 0;
  return !stillPwd || page.url() !== hadPwdUrl;
}

export async function sessionFromContext(ctx: BrowserContext, base: string, cred: Credential, ok: boolean, authHeader?: string): Promise<Session> {
  const cookies = await ctx.cookies(base);
  return {
    credId: cred.id,
    label: cred.label,
    loggedIn: ok,
    cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    authHeader,
  };
}

/** Log in every credential separately and return one session each. */
export async function loginAll(project: Project, log: (m: string) => void = () => {}): Promise<Session[]> {
  if (!project.credentials.length) return [];
  const browser = await launch();
  const out: Session[] = [];
  try {
    for (const cred of project.credentials) {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await ctx.newPage();
      let authHeader: string | undefined;
      page.on("request", (r) => {
        const h = r.headers()["authorization"];
        if (h) authHeader = h;
      });
      let ok = false;
      try {
        ok = await loginInPage(page, project, cred);
      } catch (e) {
        log(`Login error for ${cred.label}: ${(e as Error).message}`);
      }
      // visit base once more so token-in-storage apps fire an authorised request
      if (ok && !authHeader) await page.goto(project.baseUrl, { waitUntil: "networkidle", timeout: 15000 }).catch(() => {});
      out.push(await sessionFromContext(ctx, project.baseUrl, cred, ok, authHeader));
      log(`${cred.label}: ${ok ? "logged in" : "LOGIN FAILED"}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  return out;
}
