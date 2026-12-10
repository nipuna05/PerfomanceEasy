# Performance Easy

Web app that tests website and API performance with free tools only (Next.js, Playwright, undici).

1. **Discover** - give a URL and credentials. The app logs in, crawls pages, records load times, API calls, console errors and failed requests, then **auto-builds scenarios**.
2. **API import** - load an OpenAPI/Swagger (JSON/YAML) or Postman file. Auth: bearer, API-key header, or a login endpoint (one token per user).
3. **Scenarios** - review, edit, enable or disable. Write (CRUD) scenarios are generated *disabled*.
4. **Load test** - users, ramp-up, duration, think time, pass/fail thresholds. Several credentials = several separate logged-in users.
5. **Report** - HTML report (Ctrl+P for PDF): bugs by severity, page results, per-step p50/p95/p99, chart, limitations used, standards.

**Limitations**: per project, read-only mode, never-touch URLs and no-CRUD URLs (`*` wildcard). They apply to the crawler, generation and the load run itself.

## Run
```
npm install
npm run setup     # installs Chromium once
npm run dev       # http://localhost:3000
```
Data is stored in `./data` (git-ignored; credentials are plain text, local use only).
Only test systems you are allowed to load-test.
