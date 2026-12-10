import type { Page } from "playwright";
import { launch, loginInPage, sessionFromContext } from "./auth";
import { isExcluded } from "./restrictions";
import { buildScenarios, mergeScenarios } from "./scenarios";
import { getProject, saveProject } from "./store";
import type { FormInfo, PageInfo, Project } from "./types";

const SKIP_EXT = /\.(png|jpe?g|gif|svg|ico|css|js|map|pdf|zip|docx?|xlsx?|pptx?|mp4|mp3|woff2?|ttf)(\?|$)/i;
const SKIP_LINK = /log\s?out|sign\s?out|signoff|delete|remove/i; // never click-crawl destructive/exit links

function normalise(u: string): string | null {
  try {
    const x = new URL(u);
    x.hash = "";
    return x.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

async function extract(page: Page): Promise<{ links: { href: string; text: string }[]; forms: FormInfo[] }> {
  return page.evaluate(() => {
    const links = Array.from(document.querySelectorAll("a[href]")).map((a) => ({
      href: (a as HTMLAnchorElement).href,
      text: (a.textContent || "").trim(),
    }));
    const forms = Array.from(document.forms).map((f) => ({
      action: f.action || location.href,
      method: (f.method || "get").toUpperCase(),
      fields: Array.from(f.elements)
        .filter((e) => (e as HTMLInputElement).name)
        .map((e) => {
          const i = e as HTMLInputElement;
          return { name: i.name, type: i.type || e.tagName.toLowerCase(), required: i.required, value: i.type === "hidden" ? i.value : undefined };
        }),
    }));
    return { links, forms };
  });
}

/** Runs in the background; progress is written to the project file. */
export async function discover(projectId: string) {
  const update = (fn: (p: Project) => void) => {
    const p = getProject(projectId);
    if (!p) return;
    fn(p);
    saveProject(p);
  };
  const log = (m: string) => update((p) => p.discovery.log.push(`${new Date().toLocaleTimeString()}  ${m}`));

  update((p) => (p.discovery = { status: "running", log: [], pages: [], changes: p.discovery.changes }));
  const project = getProject(projectId)!;
  const base = new URL(project.baseUrl);
  const browser = await launch().catch((e) => {
    update((p) => { p.discovery.status = "error"; p.discovery.log.push(e.message); });
    return null;
  });
  if (!browser) return;

  try {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    const apiBuf: PageInfo["apiCalls"] = [];
    const failBuf: PageInfo["failedRequests"] = [];
    const consoleBuf: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") consoleBuf.push(m.text().slice(0, 300)); });
    page.on("pageerror", (e) => consoleBuf.push(`Uncaught: ${e.message.slice(0, 300)}`));
    page.on("requestfailed", (r) => failBuf.push({ method: r.method(), url: r.url(), status: 0, reason: r.failure()?.errorText }));
    page.on("response", (r) => {
      if (r.status() >= 400 && r.request().resourceType() !== "document") failBuf.push({ method: r.request().method(), url: r.url(), status: r.status() });
      const t = r.request().resourceType();
      if (t === "xhr" || t === "fetch") apiBuf.push({ method: r.request().method(), url: r.url(), status: r.status() });
    });

    let loginOk: boolean | undefined;
    if (project.credentials.length) {
      log(`Logging in as "${project.credentials[0].label}" ...`);
      loginOk = await loginInPage(page, project, project.credentials[0]).catch(() => false);
      log(loginOk ? "Login OK." : "Login not detected - crawling as anonymous. Check the login URL / credentials.");
    } else log("No credentials given - crawling public pages only.");

    const queue: { url: string; depth: number }[] = [{ url: normalise(page.url() !== "about:blank" && loginOk ? page.url() : project.baseUrl)!, depth: 0 }];
    const seen = new Set<string>(queue.map((q) => q.url));
    const pages: PageInfo[] = [];

    while (queue.length && pages.length < project.maxPages) {
      const { url, depth } = queue.shift()!;
      if (isExcluded(project.restrictions, url)) { log(`Skipped (excluded): ${url}`); continue; }
      apiBuf.length = 0; failBuf.length = 0; consoleBuf.length = 0;
      const t0 = Date.now();
      let status = 0;
      try {
        const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
        status = res?.status() ?? 0;
        await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      } catch (e) {
        log(`Failed ${url}: ${(e as Error).message.split("\n")[0]}`);
        continue;
      }
      const loadMs = Date.now() - t0;
      const { links, forms } = await extract(page);
      pages.push({
        url: page.url(), title: (await page.title()) || url, status, depth, links: links.length, forms,
        apiCalls: apiBuf.filter((a, i, arr) => arr.findIndex((b) => b.method === a.method && b.url === a.url) === i).slice(0, 30),
        loadMs, consoleErrors: [...new Set(consoleBuf)].slice(0, 10), failedRequests: failBuf.slice(0, 20),
      });
      log(`[${pages.length}] ${status} ${url} (${loadMs} ms, ${forms.length} forms)`);

      if (depth < project.maxDepth) {
        for (const l of links) {
          const n = normalise(l.href);
          if (!n || seen.has(n)) continue;
          const u = new URL(n);
          if (u.origin !== base.origin || SKIP_EXT.test(u.pathname) || SKIP_LINK.test(l.text) || SKIP_LINK.test(u.pathname)) continue;
          if (isExcluded(project.restrictions, n)) continue;
          seen.add(n);
          queue.push({ url: n, depth: depth + 1 });
        }
      }
    }

    const scenarios = buildScenarios(getProject(projectId)!, pages);
    update((p) => {
      const m = mergeScenarios(p.scenarios, scenarios, ["nav:", "crud:"]);
      p.discovery.pages = pages;
      p.discovery.loginOk = loginOk;
      p.discovery.status = "done";
      p.discovery.at = new Date().toISOString();
      p.scenarios = m.merged;
      p.discovery.changes = { added: m.added, gone: m.gone, newSteps: m.newSteps, at: p.discovery.at };
    });
    log(`Done. ${pages.length} pages, ${scenarios.length} scenarios generated.`);
    await sessionFromContext(ctx, project.baseUrl, project.credentials[0] ?? { id: "", label: "", username: "", password: "" }, !!loginOk);
  } catch (e) {
    update((p) => { p.discovery.status = "error"; p.discovery.log.push(`Error: ${(e as Error).message}`); });
  } finally {
    await browser.close();
  }
}
