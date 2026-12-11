# Performance Easy: setting it up inside the company network

For the IT / infrastructure team. This sets up **one shared copy** of Performance Easy on a machine inside the company network, so the QA team can open it in a browser and test the internal (non-public) environments.

## What it is
A web application (Node.js + a headless Chromium browser) that crawls a website, builds test scenarios and runs load tests against it. It stores its data in plain files (organizations, projects, run history). There is no database to install and no outside service it depends on.

## What you need
| | |
|---|---|
| Machine | A Windows or Linux server/VM inside the network, always on. **2 CPU, 4 GB RAM** minimum (the test browser is heavy), 10 GB disk. |
| Software | **Option A:** Docker (with Compose). **Option B:** Node.js 22 and Git (Windows or Linux). |
| Network | Inbound: TCP **3100** from the QA team's PCs. Outbound: the internal test environments to be tested, plus the internet once for the first install (npm packages and the Chromium download). |

## Option A: Docker (recommended)
```
git clone https://github.com/nipuna05/PerfomanceEasy.git
cd PerfomanceEasy
```
Create a file named `.env` next to `docker-compose.yml`:
```
# Which internal systems may be tested (hosts, *. wildcards, IPs or IPv4 ranges)
PE_PRIVATE_ALLOW=*.mycompany.local,10.20.0.0/16
# Optional: only these sites may be tested at all
# PE_ALLOWED_TARGETS=*.mycompany.local,*.mycompany.com
# Caps on one test (virtual users, seconds)
PE_MAX_USERS=200
PE_MAX_DURATION=1800
```
Then:
```
docker compose up -d --build
```
Open `http://<server-name>:3100`. Data lives in the Docker volume `pe-data`.

## Option B: Windows / Node.js, no Docker
```
git clone https://github.com/nipuna05/PerfomanceEasy.git
cd PerfomanceEasy
npm install
npm run setup          (downloads the test browser once)
```
Set the settings below as environment variables, then double-click **start-server.bat** (it builds on first run and prints the addresses). For a Windows service, run it with NSSM or Task Scheduler ("at startup"). Data is stored in the `data` folder.

On Linux, use `npm run build` and `npm run serve` instead of the .bat file.

## Settings (environment variables)
| Variable | Purpose |
|---|---|
| `PE_PRIVATE_ALLOW` | Internal hosts/ranges that may be tested, e.g. `*.mycompany.local,10.20.0.0/16,dev-server`. Only needed if `PE_BLOCK_PRIVATE=1`. |
| `PE_BLOCK_PRIVATE` | `1` (Docker default) blocks localhost and private addresses except those in `PE_PRIVATE_ALLOW`. Cloud-metadata addresses (169.254.x.x) are always blocked. Leave unset on a purely internal copy if you don't need the restriction. |
| `PE_ALLOWED_TARGETS` | Optional allow-list of every site that may be tested. |
| `PE_ADMIN_KEY` | Optional. If set, creating an organization needs an invite code made at `/admin` with this key. |
| `PE_PASSWORD` | Optional extra password box in front of the whole site. |
| `PE_MAX_USERS`, `PE_MAX_DURATION` | Caps for a single load test. |
| `PE_DATA_DIR` | Where data is stored (Docker: `/data`). |

## HTTPS (recommended)
The app speaks plain HTTP on port 3100. Put it behind your usual reverse proxy (IIS, nginx, a load balancer) with a company certificate, forwarding to `127.0.0.1:3100`. Allow long-running requests (a load test can run for minutes).

## How people get in
There are no user accounts. Each team has an **organization code** (`ORG-XXXX-XXXX-XXXX`) created on first visit; whoever has the code sees that team's projects and history. Tell users to keep the code private. Nothing leaves the network unless the server can reach the internet and someone tests an internet site.

## Safety notes for the security team
- The app **generates load against whatever address it is given**. Keep it on the internal network, use `PE_ALLOWED_TARGETS` / `PE_PRIVATE_ALLOW` to limit what can be tested, and use read-only mode (the default) for production-like systems.
- Test credentials entered in projects are stored in plain text in the data folder. Restrict access to that folder or volume, and use test accounts only.
- The Docker image runs Chromium with the sandbox disabled (normal inside a container). Run the container without extra privileges.

## Backup and updates
- **Backup:** copy the `pe-data` Docker volume (or the `data` folder). That is everything.
- **Update (Docker):** `git pull` then `docker compose up -d --build`.
- **Update (Windows):** `git pull`, then run `start-server.bat` again: it notices new code and rebuilds. Users see an "updating" page for a minute.
- **Health check:** `GET /api/health` returns `{"ok":true}`.

## Desktop app (optional)
QA staff can also install the Windows desktop app (releases page of the repository). It tests from the user's own PC and can **sync** its projects and results with this server: on the welcome screen choose *Desktop app + shared server* and enter `https://<server-name>` and the organization code.

## Not tested yet
The Docker image has only been verified on a cloud host so far. Expect to adjust small things on the first internal deployment, and report them to the QA team.
