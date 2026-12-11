# Performance Easy

Web app that tests website and API performance with free tools only (Next.js, Playwright, undici).

1. **Discover** - give a URL and credentials. The app logs in, crawls pages, records load times, API calls, console errors and failed requests, then **auto-builds scenarios**.
2. **API import** - load an OpenAPI/Swagger (JSON/YAML) or Postman file. Auth: bearer, API-key header, or a login endpoint (one token per user).
3. **Scenarios** - review, edit, enable or disable. Write (CRUD) scenarios are generated *disabled*.
4. **Load test** - users, ramp-up, duration, think time, pass/fail thresholds. Several credentials = several separate logged-in users.
5. **Report** - HTML report (Ctrl+P for PDF): bugs by severity, page results, per-step p50/p95/p99, chart, limitations used, standards.
6. **Compare runs** - on any run, "Compare with previous run" shows what got slower, faster, fixed or started failing.

**Limitations**: per project, read-only mode, never-touch URLs and no-CRUD URLs (`*` wildcard). They apply to the crawler, generation and the load run itself.

## Run
```
npm install
npm run setup     # installs Chromium once
npm run dev       # http://localhost:3100
```
Data is stored in `./data` (git-ignored; credentials are plain text, local use only).
Only test systems you are allowed to load-test.

## Organizations (instead of a login)
There are no user accounts. Work is grouped by **organization code**:
- On first start choose **Create a new organization**. You get a secret code like `ORG-7K4M-X9P2-Q3WD`.
- Enter that code (on any copy of the app that holds the same data) to open the organization's projects, runs and history.
- Members can view the code again from the organization menu (top right). **Switch** leaves the organization.
- Anyone who has the code has full access to that organization, so share it only with your team. One organization cannot see another's data.
- Each copy of the app (desktop, portable or hosted) keeps its own data. To work together, use one hosted copy.

## Working as a team (one shared server)
Everyone must use **one** copy of the app so they see the same data. The quickest way:
1. On a PC that stays switched on, get the code (`git clone`, or copy the folder) and double-click **`start-server.bat`** (first time it installs and builds, a few minutes).
2. It prints the addresses to share, e.g. `http://10.1.2.3:3100`. Teammates on the same network open that in their browser, enter the **organization code**, and see the same projects, runs and history.
3. The first time, Windows asks whether to let Node.js through the firewall: allow it on **private networks**.
4. **To update the server:** stop it (close the window), run `git pull`, then run `start-server.bat` again. It notices the new code and rebuilds by itself. (Docker: `docker compose up -d --build`.) Browsers may need a refresh (Ctrl+F5).
For a server that is always on or reachable from outside the office, use the Docker setup above and set `PE_PASSWORD`.

## Sync between the desktop app and the web server
Run a shared server (above), then in the desktop app open **Connect to a server**, enter the server address and the organization code.
- Each side keeps its own copy and works offline. Projects, runs, history and deletions sync both ways: when the app opens, every minute while it is open, and with **Sync now** in the organization menu.
- Tests run on the PC that starts them, so the desktop app can test sites only reachable from that PC (intranet, VPN). The results sync to everyone.
- If the same project is edited on both sides, the **newest edit wins** (it compares the two PCs' clocks, so keep them accurate).
- Saved passwords and tokens are **not** sent unless you tick *Send saved passwords*. A project that arrives without a password never wipes the one you already saved.
- A project that is running an analysis is skipped until it finishes. Syncing never overwrites a finished run.

## Hosting outside your office (safety settings)
Set these environment variables on a hosted copy (all optional; with none set the app is open, which is fine on your own PC):

| Variable | What it does |
|---|---|
| `PE_ADMIN_KEY` | Creating an organization needs this key (shown as an "Admin key" box on the create form). People with an organization code can still enter it. |
| `PE_ALLOWED_TARGETS` | Only these sites can be crawled or load-tested, e.g. `*.mycompany.com,api.partner.io`. |
| `PE_BLOCK_PRIVATE=1` | Refuses `localhost`, private networks and cloud-metadata addresses. On by default in the Docker setup. |
| `PE_PRIVATE_ALLOW` | Exceptions to that block, for company-hosted copies that can reach internal test environments: hosts, `*.` wildcards, single IPs or IPv4 ranges, e.g. `*.mycompany.local,10.20.0.0/16,dev-server`. Cloud-metadata addresses are never allowed. |
| `PE_MAX_USERS`, `PE_MAX_DURATION` | Caps for one load test (virtual users, seconds). Docker defaults: 200 and 1800. |
| `PE_PASSWORD` | A browser password box in front of the whole app. |

Wrong organization codes are rate-limited (10 failures per 10 minutes per client). Put the server behind HTTPS.
Example: `PE_ADMIN_KEY=long-secret PE_ALLOWED_TARGETS="*.mycompany.com" docker compose up -d --build`

## Host it as a web app with a link
Live copy: https://performance-easy.onrender.com (anyone can create an organization with a short sign-up form; the page /welcome has the video tour, downloads and quick start).

See [DEPLOY.md](DEPLOY.md) (Render, Fly.io or Azure; config files `render.yaml` and `fly.toml` included).

## Install as an app (PWA)
Open the app in Edge/Chrome and click **Install app** (or the install icon in the address bar) for a Windows window with its own icon.
On a phone, open the hosted address and choose **Add to Home Screen**. Install prompts need `localhost` or HTTPS.

## Windows desktop app
Two builds: an **installer** and a **portable** single `.exe` (no install; data and the test browser are kept in a `PerformanceEasyData` folder next to it). Both are on the Releases page.
```
npm install
npm run dist      # builds dist-desktop/Performance Easy Setup x.y.z.exe
npm run desktop   # or just run it without installing
```
The first start downloads the test browser (Chromium, about 170 MB) once. Data is kept in `%APPDATA%\performance-easy`.
The installer is not code-signed, so Windows SmartScreen shows "unknown publisher": choose *More info -> Run anyway*.

## Hosted copy (Docker)
```
docker compose up -d --build                                  # http://<server>:3100
PE_PASSWORD=choose-a-long-secret docker compose up -d --build   # with an extra password box in front
```
On a server reachable from the internet, set `PE_PASSWORD` too: the app can send load to any URL, and without it anyone could create an organization.
Put it behind HTTPS (e.g. a reverse proxy) before sharing it. Data lives in the `pe-data` volume.
Environment: `PE_PASSWORD` (optional shared password), `PE_DATA_DIR` (data folder), `PE_NO_SANDBOX=1` (already set in the image).

## How we decide the number of virtual users
A load test should copy the **busiest period** of the system: how many people use it at the same time at peak.
The **Load test** tab has a calculator for this (Little's Law: people at once = arrival rate × time each person stays):

- from visits in the busiest hour: `visits × average minutes per visit ÷ 60`
- from visits per day: busiest-hour share (usually 8-15%) × daily visits, then the same formula
- from registered users: registered users × share active at the same time (staff systems 10-30%, public sites 1-5%)

The easiest way is **From a log file**: choose an IIS, Apache or nginx access log (ask the server team for one busy day or week; they do not need to give you server access). It is analysed inside your browser and never uploaded. The app ignores images, scripts and bots, ends a visit after 30 minutes without a request, and shows the busiest hour, the average visit length and the most people active at the same moment. Without a log, use analytics (for example Google Analytics, Azure Application Insights) or the other methods. The calculator then proposes
**Normal day (50%)**, **Peak (100%)**, **Stress (150%)** and **Spike (200%)**. Each virtual user acts like one real person
(opens pages, pauses for the think time, repeats). The chosen size and the reasoning are saved with the run and printed in the report.
