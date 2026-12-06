// Aggregates local Claude Code logs into JSON: today, last 7 days, current 5h block.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const ROOT = join(homedir(), ".claude", "projects");
const now = Date.now();
const DAY = 86400000;
const BLOCK = 5 * 3600000;
const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
const since = now - 8 * DAY;

const files = [];
const walk = (d) => {
  let ents; try { ents = readdirSync(d, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".jsonl")) { try { if (statSync(p).mtimeMs >= since) files.push(p); } catch {} }
  }
};
walk(ROOT);

const msgs = new Map(); // dedupe streamed chunks by message id (keep the last)
for (const f of files) {
  let text; try { text = readFileSync(f, "utf8"); } catch { continue; }
  for (const line of text.split("\n")) {
    if (!line.includes('"usage"')) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    const u = o.message?.usage; if (!u || !o.timestamp) continue;
    const t = Date.parse(o.timestamp); if (!(t >= since)) continue;
    const key = o.message.id ?? o.uuid;
    msgs.set(key, { t, tok: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), out: u.output_tokens ?? 0, cache: u.cache_read_input_tokens ?? 0, model: o.message.model });
  }
}
const list = [...msgs.values()].sort((a, b) => a.t - b.t);
const sum = (from) => list.filter((m) => m.t >= from).reduce((s, m) => ({ tokens: s.tokens + m.tok, output: s.output + m.out, cacheRead: s.cacheRead + m.cache, messages: s.messages + 1 }), { tokens: 0, output: 0, cacheRead: 0, messages: 0 });

// 5h block: starts at the first message (floored to the hour) after a >5h gap.
let blockStart = null, last = null;
for (const m of list) {
  if (blockStart === null || m.t - blockStart >= BLOCK || (last !== null && m.t - last >= BLOCK)) {
    const d = new Date(m.t); d.setMinutes(0, 0, 0); blockStart = d.getTime();
  }
  last = m.t;
}
const active = blockStart !== null && now < blockStart + BLOCK;
const days = [];
for (let i = 6; i >= 0; i--) {
  const s = new Date(startToday); s.setDate(s.getDate() - i);
  const e = s.getTime() + DAY;
  days.push({ date: `${String(s.getMonth() + 1).padStart(2, "0")}-${String(s.getDate()).padStart(2, "0")}`, tokens: list.filter((m) => m.t >= s.getTime() && m.t < e).reduce((a, m) => a + m.tok, 0) });
}
console.log(JSON.stringify({
  updated: now,
  today: sum(startToday.getTime()),
  week: sum(now - 7 * DAY),
  block: active ? { ...sum(blockStart), start: blockStart, reset: blockStart + BLOCK } : null,
  days,
}));
