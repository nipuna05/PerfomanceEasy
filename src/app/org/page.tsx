"use client";
import { useEffect, useState } from "react";

type View = "start" | "enter" | "create" | "connect";
const TOUR = "https://nipuna05.github.io/PerfomanceEasy/#tour";

export default function OrgPage() {
  const [view, setView] = useState<View>("start");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [created, setCreated] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [key, setKey] = useState("");
  const [needsKey, setNeedsKey] = useState(false);
  const [signup, setSignup] = useState<{ users: number; seconds: number } | null>(null);
  const [quiz, setQuiz] = useState({ person: "", email: "", company: "", teamSize: "", testKind: "", site: "", consent: false });
  const setQ = (k: string, v: string | boolean) => setQuiz((q) => ({ ...q, [k]: v }));
  const [server, setServer] = useState("");
  const [serverPw, setServerPw] = useState("");
  const [withPw, setWithPw] = useState(false);
  useEffect(() => { fetch("/api/org/config").then((r) => r.json()).then((j) => { setNeedsKey(!!j.createNeedsKey); setSignup(j.signupLimits || null); }); }, []);

  const go = (v: View) => { setView(v); setErr(""); };
  const post = async (url: string, body: unknown) => { setBusy(true); setErr(""); const r = await fetch(url, { method: "POST", body: JSON.stringify(body) }); const j = await r.json(); setBusy(false); return { ok: r.ok, j }; };

  const enter = async (e: React.FormEvent) => { e.preventDefault(); const { ok, j } = await post("/api/org/enter", { code }); if (!ok) return setErr(j.error); location.href = "/"; };
  const create = async (e: React.FormEvent) => { e.preventDefault(); const { ok, j } = await post("/api/org/create", { name, key, quiz }); if (!ok) return setErr(j.error || "Could not create the organization."); setCreated(j.code); };
  const connect = async (e: React.FormEvent) => {
    e.preventDefault();
    const { ok, j } = await post("/api/sync-client/connect", { serverUrl: server, code, serverPassword: serverPw, includePasswords: withPw });
    if (!ok) return setErr(j.error);
    if (!j.result?.ok) return setErr(j.result?.message || "Connected, but the first sync failed.");
    location.href = "/";
  };

  // ---- after creating: show the code and what to do next ----
  if (created)
    return (
      <div className="panel" style={{ maxWidth: 600, margin: "30px auto", textAlign: "center" }}>
        <h2>Your team space is ready 🎉</h2>
        <p className="muted">This is your <b>organization code</b>. It is the key to your projects and test history. Anyone who has it can open them, so share it only with your team.</p>
        <div style={{ font: "700 26px Consolas,monospace", letterSpacing: 2, background: "var(--brand-soft)", border: "2px dashed var(--brand)", borderRadius: 12, padding: "16px 10px", margin: "14px 0", userSelect: "all" }}>{created}</div>
        <button className="sec" onClick={() => { navigator.clipboard?.writeText(created); setCopied(true); }}>{copied ? "Copied ✓" : "Copy code"}</button>
        <div style={{ textAlign: "left", margin: "20px auto 6px", maxWidth: 440 }}>
          <b>What to do next</b>
          <ol style={{ margin: "8px 0 0", paddingLeft: 20, lineHeight: 1.9 }}>
            <li>Copy the code and keep it somewhere safe (you can also see it again in the 🏢 menu, top right).</li>
            <li>Click <b>Continue</b>, then <b>Create your first project</b> and paste your website address.</li>
            <li>The app checks the site, analyses it and builds the tests for you.</li>
          </ol>
        </div>
        <p style={{ marginTop: 18 }}><button onClick={() => (location.href = "/")}>Continue →</button></p>
      </div>
    );

  // ---- forms ----
  if (view !== "start")
    return (
      <div className="panel" style={{ maxWidth: 520, margin: "30px auto" }}>
        <p style={{ margin: "0 0 10px" }}><a href="#" onClick={(e) => { e.preventDefault(); go("start"); }}>← Back to the start</a></p>
        {err && <p className="warn" style={{ marginBottom: 10 }}>{err}</p>}
        {view === "enter" && (
          <form onSubmit={enter}>
            <h2>🔑 Enter your team&apos;s code</h2>
            <p className="muted">Ask the person who created the organization for its code. It looks like <b>ORG-XXXX-XXXX-XXXX</b>. Capital letters and dashes don&apos;t matter.</p>
            <label>Organization code</label>
            <input autoFocus required placeholder="ORG-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} style={{ fontFamily: "Consolas,monospace", letterSpacing: 1 }} />
            <p style={{ marginTop: 14 }}><button disabled={busy || !code.trim()}>{busy ? "Checking..." : "Open my team's projects"}</button></p>
            <p className="muted">Don&apos;t have a code? <a href="#" onClick={(e) => { e.preventDefault(); go("create"); }}>Create a new organization</a>.</p>
          </form>
        )}
        {view === "create" && (
          <form onSubmit={create}>
            <h2>🆕 Create your team space</h2>
            <p className="muted">Give it a name (your team or company). We will generate a secret code for it. Everything you test is saved under that code.</p>
            <label>Organization name *</label>
            <input autoFocus required placeholder="e.g. QA Team, Acme Ltd" value={name} onChange={(e) => setName(e.target.value)} />
            {needsKey && (<><label>Invite code</label><input required placeholder="INV-XXXX-XXXX-XXXX (from the person who runs this server)" value={key} onChange={(e) => setKey(e.target.value)} /></>)}
            {signup && (
              <>
                <h3 style={{ margin: "18px 0 4px" }}>A few quick questions</h3>
                <p className="muted" style={{ marginTop: 0 }}>Only the email and the tick-box are required. The rest is optional and helps the server owner know who is using this.</p>
                <div className="grid2"><div>
                <label>Your name (optional)</label>
                <input value={quiz.person} onChange={(e) => setQ("person", e.target.value)} />
                </div><div>
                <label>Email (work or personal) *</label>
                <input required type="email" value={quiz.email} onChange={(e) => setQ("email", e.target.value)} />
                </div></div>
                <div className="grid2"><div>
                <label>Company or team (optional)</label>
                <input value={quiz.company} onChange={(e) => setQ("company", e.target.value)} />
                </div><div>
                <label>Team size (optional)</label>
                <select value={quiz.teamSize} onChange={(e) => setQ("teamSize", e.target.value)}>
                  <option value="">Skip</option>{["1-5", "6-20", "21-100", "100+"].map((x) => <option key={x}>{x}</option>)}
                </select>
                </div></div>
                <div className="grid2"><div>
                <label>What will you test? (optional)</label>
                <select value={quiz.testKind} onChange={(e) => setQ("testKind", e.target.value)}>
                  <option value="">Skip</option>{["Web pages", "APIs", "Both"].map((x) => <option key={x}>{x}</option>)}
                </select>
                </div><div>
                <label>Address of the first site or API you will test (optional)</label>
                <input placeholder="https://www.example.com" value={quiz.site} onChange={(e) => setQ("site", e.target.value)} />
                </div></div>
                <label style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 12 }}>
                  <input type="checkbox" required checked={quiz.consent} onChange={(e) => setQ("consent", e.target.checked)} style={{ width: "auto", marginTop: 3 }} />
                  <span>I will only load-test sites that I own or have permission to test. *</span>
                </label>
                <p className="muted">Organizations created here can run tests of up to {signup.users} virtual users for {signup.seconds} seconds. You can test public sites and also pages behind a login (add test credentials in your project). Sites on a private company network are not reachable from this server: use the desktop app for those.</p>
              </>
            )}
            <p style={{ marginTop: 14 }}><button disabled={busy || !name.trim()}>{busy ? "Creating..." : "Create & get my code"}</button></p>
          </form>
        )}
        {view === "connect" && (
          <form onSubmit={connect}>
            <h2>🔗 Connect to a shared server</h2>
            <p className="muted">For the <b>desktop app</b>. You keep working on this PC, and your projects, runs and history sync with your team&apos;s server. You need the server address and the organization code from whoever runs the server.</p>
            <label>Server address</label>
            <input autoFocus required placeholder="http://10.1.2.3:3100  or  https://perf.mycompany.com" value={server} onChange={(e) => setServer(e.target.value)} />
            <label>Organization code</label>
            <input required placeholder="ORG-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} style={{ fontFamily: "Consolas,monospace", letterSpacing: 1 }} />
            <label>Server password (only if the server has one)</label>
            <input type="password" value={serverPw} onChange={(e) => setServerPw(e.target.value)} />
            <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}><input type="checkbox" checked={withPw} onChange={(e) => setWithPw(e.target.checked)} />Also send saved passwords and tokens to the server (off = they stay on this PC)</label>
            <p style={{ marginTop: 14 }}><button disabled={busy || !server.trim() || !code.trim()}>{busy ? "Connecting and syncing..." : "Connect & sync"}</button></p>
          </form>
        )}
      </div>
    );

  // ---- welcome screen ----
  const card = (icon: string, title: string, text: string, btn: string, v: View, primary = false) => (
    <div className="panel" style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8, borderColor: primary ? "var(--brand)" : undefined, borderWidth: primary ? 2 : 1 }}>
      <div style={{ fontSize: 30 }}>{icon}</div>
      <h3 style={{ margin: 0 }}>{title}</h3>
      <p className="muted" style={{ flex: 1, fontSize: 13, margin: 0 }}>{text}</p>
      <button className={primary ? "" : "sec"} onClick={() => go(v)}>{btn}</button>
    </div>
  );
  return (
    <div style={{ maxWidth: 960, margin: "10px auto" }}>
      <div style={{ textAlign: "center", margin: "16px 0 26px" }}>
        <h1 style={{ margin: "0 0 6px", fontSize: 32, letterSpacing: -0.5 }}>Welcome to Performance Easy ⚡</h1>
        <p className="muted" style={{ fontSize: 15, margin: 0 }}>Find out how fast your website or API is, and what is broken. Your work is saved in an <b>organization</b>, a team space protected by a secret code. Start by choosing one:</p>
      </div>
      <div className="cards" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 16 }}>
        {card("🆕", "I'm new here", "Create your own team space. You get a secret code to keep and to share with teammates.", "Create an organization & get my code", "create", true)}
        {card("🔑", "My team already has a code", "A teammate created an organization and gave you its code. Enter it to see the same projects and results.", "Enter a code", "enter")}
        {card("🔗", "Desktop app + shared server", "Work on this PC and keep everything in sync with your team's server. You need the server address and the code.", "Connect to a server", "connect")}
      </div>
      <div className="panel" style={{ marginTop: 22 }}>
        <b>How it works</b>
        <div className="cards" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", marginTop: 10, boxShadow: "none" }}>
          {[["1", "Get in", "Create an organization or enter a code."], ["2", "Add a website", "Paste its address. The app checks if it needs a login and analyses it."], ["3", "Run & read", "Run a small load test, then open the report with the bugs it found."]].map(([n, t, d]) => (
            <div key={n} style={{ display: "flex", gap: 10 }}><span className="pill" style={{ background: "var(--brand)", width: 26, height: 26, lineHeight: "26px", textAlign: "center", padding: 0, flex: "none" }}>{n}</span><div><b>{t}</b><div className="muted">{d}</div></div></div>
          ))}
        </div>
        <p style={{ margin: "14px 0 0" }}>▶ <a href={TOUR} target="_blank" rel="noreferrer">Watch the short video tour</a></p>
      </div>
    </div>
  );
}
