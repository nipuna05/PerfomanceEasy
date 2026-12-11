# Hosting Performance Easy as a web app (with a link)

GitHub Pages cannot run this app (it needs a server and a real browser), so the web app runs in a container on a cloud service. Your team opens its https link, enters the organization code, and the desktop apps can sync to it ("Connect to a server").

## Before you start: secrets and settings
| Setting | What to put | Why |
|---|---|---|
| `PE_ADMIN_KEY` | a long random secret | only people who know it can **create** organizations |
| `PE_ALLOWED_TARGETS` | e.g. `*.mycompany.com` (optional) | limits which sites can be tested |
| `PE_BLOCK_PRIVATE` | `1` (already set) | blocks localhost / internal addresses |
| `PE_PRIVATE_ALLOW` | e.g. `*.mycompany.local,10.20.0.0/16` (optional) | exceptions to the block above. Only useful when the server can really reach your internal network (a copy hosted inside the company, or a cloud server with a VPN). A plain Render server cannot. |
| `PE_MAX_USERS`, `PE_MAX_DURATION` | `200`, `1800` (already set) | caps on test size |
| `PE_PASSWORD` | optional | extra password box in front of the whole site |

You need **2 GB RAM** (the test browser is heavy) and a **persistent disk mounted at `/data`** (organizations, projects and runs are stored there).

## Option A: Render (easiest, click-through)
1. Create an account at render.com and connect your GitHub.
2. New > **Blueprint** > pick `nipuna05/PerfomanceEasy`. It reads `render.yaml`.
3. Fill in `PE_ADMIN_KEY` (and optionally the others) when asked, then **Apply**.
4. After the build, open the `https://performance-easy-….onrender.com` link. Health check: `/api/health`.
Needs a paid plan (disk + 2 GB). Check Render's current pricing.

## Option B: Fly.io (cheap, command line)
1. Install `flyctl`, then `fly auth login`.
2. Edit `app = "…"` in `fly.toml` to a unique name.
3. `fly launch --copy-config --no-deploy` then `fly volumes create pe_data --size 1`
4. `fly secrets set PE_ADMIN_KEY=your-long-secret`
5. `fly deploy` and open `https://<app>.fly.dev`.

## Option C: Azure Container Apps
Build and push the image (`docker build -t <registry>/performance-easy .`), create a Container App with ingress on port 3100, 2 CPU / 4 GB (or 1 / 2 GB), an Azure Files volume mounted at `/data`, and the settings above as secrets. Ask your IT team if you have an Azure subscription already.

## After it is live
1. Open `<your link>/admin`, enter the admin key, and create an **invite code** for each new team (single use, optional expiry). Send the team the invite code, never the admin key.
2. The team opens the link, chooses **Create an organization**, enters its invite code, and gets its own organization code to share inside the team.
3. Desktop app users: **Desktop app + shared server** on the welcome screen, enter the link and the code.
4. Keep the codes private: anyone with it has full access to that organization.

The Docker image has not been built on the author's machine yet, so expect to fix small things on the first deploy.
