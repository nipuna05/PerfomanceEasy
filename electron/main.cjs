// Desktop shell: runs the built Next.js app on a free local port inside a window.
const { app, BrowserWindow, shell, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const http = require("http");
const { spawn } = require("child_process");

const root = app.isPackaged ? path.join(process.resourcesPath, "app") : path.join(__dirname, "..");
// Portable build: keep data + test browser next to the .exe so the folder can be moved or run from a USB stick
if (process.env.PORTABLE_EXECUTABLE_DIR) app.setPath("userData", path.join(process.env.PORTABLE_EXECUTABLE_DIR, "PerformanceEasyData"));
const userData = app.getPath("userData");
process.env.PE_DATA_DIR = path.join(userData, "data");
process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PE_BROWSERS_PATH || path.join(userData, "browsers");
process.env.NODE_ENV = "production";

if (!app.requestSingleInstanceLock()) app.quit();

const hasChromium = () => fs.existsSync(process.env.PLAYWRIGHT_BROWSERS_PATH) && fs.readdirSync(process.env.PLAYWRIGHT_BROWSERS_PATH).some((d) => d.startsWith("chromium"));

const splash = (win, msg) =>
  win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(
    `<body style="font:16px system-ui;background:#0f172a;color:#fff;display:grid;place-items:center;height:100vh;margin:0;text-align:center"><div><h1>⚡ Performance Easy</h1><p>${msg}</p></div></body>`));

/** First launch only: download the Chromium that Playwright drives (about 170 MB). */
function installChromium() {
  return new Promise((resolve, reject) => {
    const cli = path.join(root, "node_modules", "playwright-core", "cli.js");
    const p = spawn(process.execPath, [cli, "install", "chromium"], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "ignore" });
    p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error("Chromium download failed (exit " + c + "). Check your internet connection."))));
    p.on("error", reject);
  });
}

async function startServer() {
  const next = require(path.join(root, "node_modules", "next"));
  const nextApp = next({ dev: false, dir: root, hostname: "127.0.0.1" });
  await nextApp.prepare();
  const handler = nextApp.getRequestHandler();
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => handler(req, res));
    srv.listen(0, "127.0.0.1", () => resolve(srv.address().port));
  });
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 860, backgroundColor: "#0f172a", title: "Performance Easy", autoHideMenuBar: true, webPreferences: { contextIsolation: true } });
  try {
    if (!hasChromium()) {
      splash(win, "First start: downloading the test browser (about 170 MB). This happens once ...");
      await installChromium();
    }
    splash(win, "Starting ...");
    const port = await startServer();
    const origin = `http://127.0.0.1:${port}`;
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith(origin)) return { action: "allow" };
      shell.openExternal(url);
      return { action: "deny" };
    });
    await win.loadURL(origin);
  } catch (e) {
    dialog.showErrorBox("Performance Easy could not start", String(e && e.message ? e.message : e));
    app.quit();
  }
});

app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on("window-all-closed", () => app.quit());
