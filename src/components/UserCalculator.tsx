"use client";
import { useState } from "react";

/**
 * Helps a tester decide how many virtual users to run: the number of people using the system at the same time
 * in its busiest period (peak concurrency). Three ways to work it out, the same ones performance specialists use.
 */
type Method = "visits" | "daily" | "registered";

export default function UserCalculator({ max, onUse }: { max: number; onUse: (users: number, basis: string) => void }) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<Method>("visits");
  const [n, setN] = useState({ visits: 600, minutes: 8, daily: 5000, share: 10, registered: 2000, active: 15 });
  const set = (k: keyof typeof n, v: string) => setN((x) => ({ ...x, [k]: Math.max(0, Number(v) || 0) }));

  // Little's Law: people in the system at once = arrival rate x time each person stays
  const peakVisitsPerHour = method === "visits" ? n.visits : method === "daily" ? (n.daily * n.share) / 100 : 0;
  const concurrent = method === "registered" ? Math.round((n.registered * n.active) / 100) : Math.max(1, Math.round((peakVisitsPerHour * n.minutes) / 60));
  const plan = [
    ["Normal day", Math.max(1, Math.round(concurrent * 0.5)), "about half of the peak: checks everyday behaviour"],
    ["Peak time", concurrent, "the busiest hour you expect: the main load test"],
    ["Stress", Math.round(concurrent * 1.5), "150% of the peak: shows what happens when you grow or get a rush"],
    ["Spike", Math.round(concurrent * 2), "double the peak, quickly: for sales, launches and deadlines"],
  ] as const;
  const how = method === "registered" ? `${n.registered} registered users × ${n.active}% active at the same time at peak = ${concurrent}`
    : method === "daily" ? `${n.daily} visits/day × ${n.share}% in the busiest hour = ${Math.round(peakVisitsPerHour)} visits/hour; × ${n.minutes} min per visit ÷ 60 = ${concurrent}`
    : `${n.visits} visits in the busiest hour × ${n.minutes} min per visit ÷ 60 = ${concurrent}`;
  const f = (label: string, k: keyof typeof n, hint?: string) => (
    <div><label>{label}</label><input type="number" min={0} value={n[k]} onChange={(e) => set(k, e.target.value)} />{hint && <span className="muted">{hint}</span>}</div>
  );

  return (
    <div style={{ marginBottom: 12 }}>
      <button className="sec" onClick={() => setOpen(!open)} style={{ padding: "4px 12px" }}>{open ? "Hide calculator" : "🧮 Not sure how many users? Calculate from your real traffic"}</button>
      {open && (
        <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "12px 14px", marginTop: 8, background: "var(--surface)" }}>
          <p style={{ margin: "0 0 8px" }}>A load test should copy the <b>busiest time</b> of your system: how many people use it <b>at the same time</b> (concurrent users) at peak. Work it out from what you know:</p>
          <div className="tabs" style={{ marginBottom: 10 }}>
            {([["visits", "Visits per peak hour"], ["daily", "Visits per day"], ["registered", "Registered users"]] as const).map(([k, l]) => <button key={k} className={method === k ? "on" : ""} onClick={() => setMethod(k)}>{l}</button>)}
          </div>
          <div className="row">
            {method === "visits" && <>{f("Visits (sessions) in the busiest hour", "visits", "from analytics or server logs")}{f("Average time a person stays (minutes)", "minutes", "typical visit length")}</>}
            {method === "daily" && <>{f("Visits (sessions) per day", "daily")}{f("Share that happens in the busiest hour (%)", "share", "usually 8-15%")}{f("Average time a person stays (minutes)", "minutes")}</>}
            {method === "registered" && <>{f("Registered / total users", "registered")}{f("Share active at the same time in peak (%)", "active", "internal staff systems 10-30%, public sites 1-5%")}</>}
          </div>
          <p className="muted" style={{ margin: "8px 0" }}>
            {method === "registered" ? `${n.registered} × ${n.active}% = ` : `(${Math.round(peakVisitsPerHour)} visits per hour × ${n.minutes} min) ÷ 60 = `}<b style={{ color: "var(--text)", fontSize: 15 }}>{concurrent} users at the same time</b>
          </p>
          <table><thead><tr><th>Test</th><th>Virtual users</th><th>Why</th><th /></tr></thead>
            <tbody>{plan.map(([name, u, why]) => (
              <tr key={name}><td><b>{name}</b></td><td>{u}{u > max ? <span className="muted"> (this server allows {max})</span> : ""}</td><td className="muted">{why}</td>
                <td><button className="sec" style={{ padding: "2px 10px" }} onClick={() => onUse(Math.max(1, Math.min(u, max)), `${name} test: ${Math.max(1, Math.min(u, max))} users. Peak concurrent users (Little\u2019s Law): ${how} users at the same time${name === "Peak time" ? "" : `; ${name} is ${Math.round((u / Math.max(concurrent, 1)) * 100)}% of the peak`}${u > max ? `; limited to ${max} by the server` : ""}.`)}>Use {Math.min(u, max)}</button></td></tr>
            ))}</tbody></table>
          <details style={{ marginTop: 6 }}><summary>How is this calculated?</summary>
            <p className="muted" style={{ margin: "6px 0" }}>This is Little&apos;s Law: people in the system at once = arrival rate × time each person stays. Take the numbers from your analytics (for example Google Analytics) or from the web server and load-balancer logs, for the busiest hour of the busiest week (month-end, sale day, enrolment). The share-based methods are estimates, so a real measurement is better. The chosen test size and this reasoning are saved with the run and printed in the report.</p>
          </details>
          <p className="muted" style={{ marginBottom: 0 }}>Tip: set the think time to what a real person pauses between clicks (3-10 seconds), so each virtual user behaves like one real person.</p>
        </div>
      )}
    </div>
  );
}
