// Dependency-free SVG charts, used by the report (server) and the run page (browser).
export interface TimelinePoint { t: number; vus: number; avgMs: number; errors: number; rps?: number }
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const nice = (max: number) => { // a round axis maximum, e.g. 17 -> 20, 830 -> 1000
  if (max <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max))), n = max / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
};
const human = (v: number, unit: string) => (unit === "ms" && v >= 1000 ? `${+(v / 1000).toFixed(1)} s` : `${fmt(v)} ${unit}`);
const fmt = (n: number) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : `${Math.round(n * 10) / 10}`);

/** Response time (area), active users (line) and errors per second (bars), with axes, grid and an optional p95 limit. */
export function timelineSvg(tl: TimelinePoint[], opts: { limitMs?: number } = {}): string {
  if (tl.length < 2) return `<p style="color:#64748b">Not enough data for a chart yet.</p>`;
  const W = 800, H = 260, L = 52, R = 44, T = 14, B = 34, w = W - L - R, h = H - T - B;
  const maxT = Math.max(tl[tl.length - 1].t, 1);
  const maxAvg = Math.max(...tl.map((p) => p.avgMs), 1);
  const showLimit = !!opts.limitMs && maxAvg >= opts.limitMs * 0.3; // only draw the limit when the data comes close to it
  const yMs = nice(showLimit ? Math.max(maxAvg * 1.1, opts.limitMs! * 1.2) : maxAvg * 1.2);
  const yV = nice(Math.max(...tl.map((p) => p.vus), 1));
  const yE = Math.max(...tl.map((p) => p.errors), 0);
  const x = (t: number) => L + (t / maxT) * w;
  const ym = (v: number) => T + h - (v / yMs) * h;
  const yv = (v: number) => T + h - (v / yV) * h;
  let g = "";
  for (let i = 0; i <= 4; i++) {
    const yy = T + (h / 4) * i;
    g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#e2e8f0"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#64748b">${fmt(yMs - (yMs / 4) * i)}</text>`;
    g += `<text x="${W - R + 8}" y="${yy + 4}" font-size="11" fill="#16a34a">${fmt(yV - (yV / 4) * i)}</text>`;
  }
  const step = maxT <= 30 ? 5 : maxT <= 120 ? 20 : maxT <= 600 ? 60 : 300;
  for (let t = 0; t <= maxT; t += step) g += `<text x="${x(t)}" y="${H - 14}" text-anchor="middle" font-size="11" fill="#64748b">${t}s</text>`;
  const area = `M${x(tl[0].t)},${T + h} ` + tl.map((p) => `L${x(p.t)},${ym(p.avgMs)}`).join(" ") + ` L${x(tl[tl.length - 1].t)},${T + h} Z`;
  const bw = Math.max(2, Math.min(10, w / tl.length - 2));
  const bars = yE > 0 ? tl.map((p) => p.errors ? `<rect x="${x(p.t) - bw / 2}" y="${T + h - Math.max(3, (p.errors / Math.max(yE, 1)) * h * 0.35)}" width="${bw}" height="${Math.max(3, (p.errors / Math.max(yE, 1)) * h * 0.35)}" fill="#dc2626" opacity=".8"/>` : "").join("") : "";
  const lim = opts.limitMs ?? 0;
  const limit = showLimit && lim <= yMs ? `<line x1="${L}" x2="${W - R}" y1="${ym(lim)}" y2="${ym(lim)}" stroke="#ea580c" stroke-dasharray="6 4"/><text x="${L + 6}" y="${ym(lim) - 5}" font-size="11" fill="#ea580c">p95 limit ${lim} ms</text>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Response time, users and errors over time" style="display:block;max-width:100%"><rect x="${L}" y="${T}" width="${w}" height="${h}" fill="#f8fafc"/>${g}
<path d="${area}" fill="#2563eb" opacity=".14"/><polyline fill="none" stroke="#2563eb" stroke-width="2.2" points="${tl.map((p) => `${x(p.t)},${ym(p.avgMs)}`).join(" ")}"/>
<polyline fill="none" stroke="#16a34a" stroke-width="2" stroke-dasharray="5 3" points="${tl.map((p) => `${x(p.t)},${yv(p.vus)}`).join(" ")}"/>${bars}${limit}
<text x="14" y="${T + h / 2}" transform="rotate(-90 14 ${T + h / 2})" text-anchor="middle" font-size="11" fill="#64748b">avg response (ms)</text>
<text x="${W - 8}" y="${T + h / 2}" transform="rotate(90 ${W - 8} ${T + h / 2})" text-anchor="middle" font-size="11" fill="#16a34a">users</text></svg>
<div style="font-size:12px;color:#64748b;margin-top:4px"><span style="color:#2563eb">■</span> average response time &nbsp; <span style="color:#16a34a">■</span> active users &nbsp; ${yE > 0 ? '<span style="color:#dc2626">■</span> errors per second &nbsp; ' : ""}${showLimit ? '<span style="color:#ea580c">╌</span> p95 limit' : ""}</div>`;
}

/** Horizontal bars, one per item; colour by thresholds (value > bad = red, > warn = amber, else green). */
export function barsSvg(items: { label: string; value: number }[], opts: { unit?: string; warn?: number; bad?: number; max?: number; labelWidth?: number } = {}): string {
  if (!items.length) return `<p style="color:#64748b">No data.</p>`;
  const unit = opts.unit ?? "ms", LW = opts.labelWidth ?? 230, W = 800, rowH = 26, VW = 70, bw = W - LW - VW - 10;
  const mv = Math.max(...items.map((i) => i.value), 1);
  // scale to the data; widen to show the limits only when the data comes near them
  const near = opts.warn !== undefined && mv >= opts.warn * 0.25;
  const max = nice(opts.max ?? (near ? Math.max(mv * 1.1, (opts.warn as number) * 1.3) : mv * 1.2));
  const col = (v: number) => (opts.bad !== undefined && v > opts.bad ? "#dc2626" : opts.warn !== undefined && v > opts.warn ? "#f59e0b" : "#22c55e");
  const mark = (v: number | undefined, c: string) => v !== undefined && v <= max ? `<line x1="${LW + (v / max) * bw}" x2="${LW + (v / max) * bw}" y1="0" y2="${items.length * rowH}" stroke="${c}" stroke-dasharray="4 3"/>` : "";
  const rows = items.map((it, i) => {
    const y = i * rowH, bwid = Math.max(2, (it.value / max) * bw);
    const label = it.label.length > 38 ? it.label.slice(0, 36) + "…" : it.label;
    return `<text x="${LW - 8}" y="${y + 17}" text-anchor="end" font-size="12" fill="#334155">${esc(label)}</text><rect x="${LW}" y="${y + 4}" width="${bwid}" height="${rowH - 9}" rx="3" fill="${col(it.value)}"/><text x="${LW + bwid + 6}" y="${y + 17}" font-size="12" fill="#0f172a" font-weight="600">${human(it.value, unit)}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${items.length * rowH + 4}" width="100%" role="img" style="display:block;max-width:100%">${mark(opts.warn, "#f59e0b")}${mark(opts.bad, "#dc2626")}${rows}</svg>`;
}

/** One stacked bar: segments are { label, value, color }. */
export function stackedBarSvg(parts: { label: string; value: number; color: string }[]): string {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return `<div style="padding:10px 14px;border-radius:8px;background:#dcfce7;color:#166534;font-weight:600">✔ No bugs found</div>`;
  let seg = "";
  for (const p of parts) if (p.value) seg += `<div title="${esc(p.label)}: ${p.value}" style="flex:${p.value};background:${p.color};color:#fff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;min-width:24px">${p.value}</div>`;
  return `<div style="display:flex;height:26px;border-radius:7px;overflow:hidden">${seg}</div><div style="font-size:12px;color:#64748b;margin-top:4px">${parts.filter((p) => p.value).map((p) => `<span style="color:${p.color}">■</span> ${p.label} ${p.value}`).join(" &nbsp; ")}</div>`;
}
