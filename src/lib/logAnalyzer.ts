// Reads a web-server access log and works out the busiest hour, the average visit length and the
// highest number of people active at the same moment. Pure TypeScript with no Node APIs, so it runs
// in the browser: the log file never leaves the user's computer.

export interface LogResult {
  format: string;
  lines: number; parsed: number; counted: number; // counted = page requests kept (no images/css/js/bots)
  firstMs: number; lastMs: number; // wall-clock times as written in the log (read them with getUTC* methods)
  visits: number;
  busiestHourMs: number; visitsBusiestHour: number; avgMinutesBusiestHour: number;
  peakConcurrent: number; peakAtMs: number;
  hourly: { hourMs: number; visits: number }[]; // visits started per hour, for the busiest day
}

const MONTHS: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const STATIC = /\.(css|js|mjs|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|eot|otf|mp4|mp3|webm|pdf|zip)(\?|$)/i;
const BOT = /bot|spider|crawl|slurp|monitor|pingdom|uptime|health|probe|curl|wget|python-requests|go-http|headless/i;
const GAP = 30 * 60000; // a visit ends after 30 minutes without a request
const DWELL = 60000; // the last page of a visit counts as one minute of reading

// 10.0.0.1 - - [10/Oct/2023:13:55:36 +0000] "GET /x HTTP/1.1" 200 2326 "ref" "UA"
const COMMON = /^(\S+) \S+ \S+ \[(\d{1,2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})(?: [+-]\d{4})?\] "(\S+) (\S+)[^"]*" (\d{3}) \S+(?: "[^"]*" "([^"]*)")?/;
const ISO = /(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/;
const IPV = /\b(\d{1,3}(?:\.\d{1,3}){3})\b/;

interface Hit { t: number; visitor: string; path: string; status: number }

export class LogAnalyzer {
  private fields: string[] | null = null;
  private format = "";
  private lines = 0; private parsed = 0; private counted = 0;
  private first = Infinity; private last = -Infinity;
  private open = new Map<string, { start: number; last: number }>();
  private starts: number[] = []; private ends: number[] = [];

  addLine(raw: string) {
    const line = raw.trim();
    if (!line) return;
    if (line.startsWith("#")) { if (line.startsWith("#Fields:")) { this.fields = line.slice(8).trim().split(/\s+/); this.format = "IIS / W3C"; } return; }
    this.lines++;
    const h = this.parse(line);
    if (!h) return;
    this.parsed++;
    this.first = Math.min(this.first, h.t); this.last = Math.max(this.last, h.t);
    if (STATIC.test(h.path)) return;
    if (BOT.test(h.visitor)) return;
    this.counted++;
    const v = this.open.get(h.visitor);
    if (v && h.t - v.last <= GAP) { if (h.t > v.last) v.last = h.t; return; }
    if (v) this.close(v);
    this.open.set(h.visitor, { start: h.t, last: h.t });
  }

  private close(v: { start: number; last: number }) { this.starts.push(v.start); this.ends.push(v.last + DWELL); }

  private parse(line: string): Hit | null {
    if (this.fields) { // IIS / W3C extended
      const p = line.split(" ");
      const f = (n: string) => { const i = this.fields!.indexOf(n); return i >= 0 ? p[i] : undefined; };
      const date = f("date"), time = f("time");
      if (!date || !time) return null;
      const m = ISO.exec(`${date} ${time}`); if (!m) return null;
      const ua = f("cs(User-Agent)") || "";
      return { t: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), visitor: `${f("c-ip") || "?"}|${ua}`, path: f("cs-uri-stem") || "", status: Number(f("sc-status")) || 0 };
    }
    const c = COMMON.exec(line);
    if (c) {
      if (!this.format) this.format = c[11] !== undefined ? "Apache / nginx (combined)" : "Apache / nginx (common)";
      return { t: Date.UTC(+c[4], MONTHS[c[3]] ?? 0, +c[2], +c[5], +c[6], +c[7]), visitor: `${c[1]}|${c[11] || ""}`, path: c[9], status: Number(c[10]) };
    }
    const iso = ISO.exec(line), ip = IPV.exec(line); // fallback: any line with a timestamp and an IP address
    if (iso && ip) {
      if (!this.format) this.format = "Generic (timestamp + IP)";
      const path = /\s(\/[^\s"?]*)/.exec(line)?.[1] || "";
      return { t: Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +iso[4], +iso[5], +iso[6]), visitor: ip[1], path, status: Number(/"\s*(\d{3})\s/.exec(line)?.[1]) || 0 };
    }
    return null;
  }

  finish(): LogResult | null {
    for (const v of this.open.values()) this.close(v);
    this.open.clear();
    if (!this.starts.length) return null;
    const hour = 3600000, n = this.starts.length;
    const perHour = new Map<number, { visits: number; minutes: number }>();
    for (let i = 0; i < n; i++) {
      const h = Math.floor(this.starts[i] / hour) * hour;
      const x = perHour.get(h) || { visits: 0, minutes: 0 };
      x.visits++; x.minutes += (this.ends[i] - this.starts[i]) / 60000; perHour.set(h, x);
    }
    let busiest = 0, best = -1;
    for (const [h, x] of perHour) if (x.visits > best) { best = x.visits; busiest = h; }
    // highest overlap of visits, found by sweeping the sorted start and end times
    const s = [...this.starts].sort((a, b) => a - b), e = [...this.ends].sort((a, b) => a - b);
    let j = 0, cur = 0, peak = 0, peakAt = s[0];
    for (let i = 0; i < n; i++) { while (j < n && e[j] <= s[i]) { j++; cur--; } cur++; if (cur > peak) { peak = cur; peakAt = s[i]; } }
    const day = Math.floor(busiest / 86400000) * 86400000;
    const hourly = Array.from({ length: 24 }, (_, k) => ({ hourMs: day + k * hour, visits: perHour.get(day + k * hour)?.visits ?? 0 }));
    const b = perHour.get(busiest)!;
    return {
      format: this.format || "Unknown", lines: this.lines, parsed: this.parsed, counted: this.counted, firstMs: this.first, lastMs: this.last, visits: n,
      busiestHourMs: busiest, visitsBusiestHour: b.visits, avgMinutesBusiestHour: Math.round((b.minutes / b.visits) * 10) / 10,
      peakConcurrent: peak, peakAtMs: peakAt, hourly,
    };
  }
}

/** Streams a File line by line (works for logs of hundreds of MB). */
export async function analyzeFile(file: File, onProgress: (pct: number) => void): Promise<LogResult | null> {
  const a = new LogAnalyzer();
  const reader = file.stream().getReader(), dec = new TextDecoder();
  let rest = "", read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.length;
    const parts = (rest + dec.decode(value, { stream: true })).split("\n");
    rest = parts.pop() ?? "";
    for (const l of parts) a.addLine(l);
    onProgress(Math.min(99, Math.round((read / Math.max(file.size, 1)) * 100)));
  }
  if (rest) a.addLine(rest);
  onProgress(100);
  return a.finish();
}

export const fmtWall = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);
