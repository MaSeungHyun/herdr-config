// Claude Code status line — "pill chip" style
//  [ Opus 5.5 ]  [ ctx ▇▇▇▇▇▇     62% ]  [ 5h : 23% ↻ 2h13m ]  [ 7d : 81% ↻ 2d21h ]  windowbar
// Pills/bars are drawn with background-colored spaces only (no ambiguous-width glyphs),
// so alignment stays correct in Korean-locale terminals. ↻ is treated as 2 cells.
const os = require('os');

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let d = {};
  try { d = JSON.parse(raw); } catch {}
  const line = render(d);
  process.stdout.write(line + '\n');
});

// ── palette (Catppuccin Mocha) ───────────────────────────────────
const P = {
  base:   [30, 30, 46],
  chip:   [49, 50, 68],   // surface0 — pill background
  track:  [69, 71, 90],   // surface1 — empty bar cells
  text:   [205, 214, 244],
  sub:    [147, 153, 178], // labels
  dim:    [108, 112, 134],
  mauve:  [203, 166, 247],
  path:   [116, 199, 236],
  green:  [166, 227, 161],
  yellow: [249, 226, 175],
  red:    [243, 139, 168],
};
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const NOBOLD = '\x1b[22m';
const fg = ([r, g, b]) => `\x1b[38;2;${r};${g};${b}m`;
const bg = ([r, g, b]) => `\x1b[48;2;${r};${g};${b}m`;

const lerp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

// Linear green → yellow → red gradient. x in [0,1].
function gradient(x) {
  x = clamp(x, 0, 1);
  return x < 0.5 ? lerp(P.green, P.yellow, x / 0.5) : lerp(P.yellow, P.red, (x - 0.5) / 0.5);
}

// ── model color (per family) ─────────────────────────────────────
const MODEL_COLOR = {
  opus:   [203, 166, 247], // mauve
  sonnet: [250, 179, 135], // peach/orange
  haiku:  [148, 226, 213], // teal
  fable:  [245, 194, 231], // pink
};

function modelColor(m) {
  const s = `${m?.id || ''} ${m?.display_name || ''}`.toLowerCase();
  const fam = (s.match(/opus|sonnet|haiku|fable/) || [])[0];
  return MODEL_COLOR[fam] || P.text;
}

// ── pill helper ──────────────────────────────────────────────────
// body may contain fg codes; background is re-applied after any RESET.
function pill(body) {
  return body + RESET;
}

// ── context ──────────────────────────────────────────────────────
// Color by fill: 0–50% green, ~75% yellow, 100% red (linear).
function contextPill(p) {
  const col = gradient(clamp((p - 25) / 75, 0, 1));
  const W = 10;
  const filled = Math.round(clamp(p, 0, 100) / 100 * W);
  const barStr = bg(col) + ' '.repeat(filled) + bg(P.track) + ' '.repeat(W - filled) + RESET;
  return pill(`${fg(P.sub)}ctx ${barStr} ${fg(col)}${BOLD}${Math.round(p)}%${NOBOLD}`);
}

// ── usage limits (pace-based color) ──────────────────────────────
// pace = used% / elapsed% of the window.
//   pace ≤ 0.6 → green (plenty), 1.0 → yellow (on track), ≥ 1.5 → red (slow down). Linear between.
function pace(used, resetsAt, periodSec) {
  const t = toMs(resetsAt);
  if (t == null) return null;
  const remaining = clamp((t - Date.now()) / 1000, 0, periodSec);
  const elapsed = Math.max(1 - remaining / periodSec, 0.1); // soften the first 10% of the window
  return (used / 100) / elapsed;
}

function paceColor(used, pc) {
  if (used >= 95) return P.red;
  if (pc == null) return gradient(clamp((used - 25) / 75, 0, 1)); // fallback: plain %
  return gradient(clamp((pc - 0.6) / 0.9, 0, 1)); // 0.6→0, 1.05→0.5, 1.5→1
}

function toMs(v) {
  if (v == null) return null;
  let t = typeof v === 'number' ? v : Date.parse(v);
  if (!isFinite(t)) return null;
  return t < 1e12 ? t * 1000 : t;
}

function fmtLeft(resetsAt) {
  const t = toMs(resetsAt);
  if (t == null) return '';
  let m = Math.max(0, Math.round((t - Date.now()) / 60000));
  const dd = Math.floor(m / 1440); m -= dd * 1440;
  const hh = Math.floor(m / 60); m -= hh * 60;
  return dd ? `${dd}d${hh}h` : hh ? `${hh}h${String(m).padStart(2, '0')}m` : `${m}m`;
}

function limitPill(label, lim, periodSec) {
  const used = lim.used_percentage;
  const col = paceColor(used, pace(used, lim.resets_at, periodSec));
  const left = fmtLeft(lim.resets_at);
  const reset = left ? ` ${fg(P.dim)}↻ ${left}` : '';
  return pill(`${fg(P.sub)}${label} : ${fg(col)}${BOLD}${Math.round(used)}%${NOBOLD}${reset}`);
}

// ── path ─────────────────────────────────────────────────────────
function shortPath(p) {
  if (!p) return '';
  p = p.replace(/\\/g, '/');
  const home = os.homedir().replace(/\\/g, '/');
  if (p.toLowerCase().startsWith(home.toLowerCase())) p = '~' + p.slice(home.length);
  const parts = p.split('/').filter(Boolean);
  return parts.length > 4 ? '../' + parts.slice(-4).join('/') : p;
}

// ── layout helpers ───────────────────────────────────────────────
// Visible width: strip ANSI; wide chars (Hangul/CJK, ↻, …) count as 2 cells.
const WIDE = /[↻…ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/;
const cw = (ch) => (WIDE.test(ch) ? 2 : 1);
const ANSI = /\x1b\[[0-9;]*m/g;
function visWidth(s) {
  let w = 0;
  for (const ch of s.replace(ANSI, '')) w += cw(ch);
  return w;
}

// Truncate a styled string to `max` cells, ending with "…". ANSI codes are kept intact.
function truncate(s, max) {
  if (visWidth(s) <= max) return s;
  if (max <= 0) return '';
  const budget = max - 2; // room for "…"
  let w = 0, out = '';
  const re = /(\x1b\[[0-9;]*m)|([\s\S])/gu;
  let m;
  while ((m = re.exec(s))) {
    if (m[1]) { out += m[1]; continue; }
    const c = cw(m[2]);
    if (w + c > budget) break;
    out += m[2]; w += c;
  }
  return out + RESET + fg(P.dim) + '…' + RESET;
}

const MARGIN = 7; // cells reserved: padding(1)+built-in spacing on both sides + slack
const GAP = 3;
const MIN_PART = 6; // below this a part is dropped instead of truncated

// ── render ───────────────────────────────────────────────────────
// ── shared rate limits ───────────────────────────────────────────
// Limits are account-wide, but each session only knows its own last API response (missing after
// resume/compact, stale after long idle). Merge them through a file, newest observation wins:
//  - a session's data counts as a NEW observation only when it differs from what that same
//    session reported last time (idle sessions keep re-sending the same stale value → ignored);
//  - so a drop (manual/early reset) is accepted as soon as any active session sees it.
const RL_FILE = require('path').join(os.homedir(), '.claude', 'statusline-ratelimits.json');
const WINDOWS = ['five_hour', 'seven_day'];
function sharedRateLimits(own, sid, transcript) {
  const fs = require('fs');
  const now = Date.now();
  // Transcript touched in the last 2 min ⇒ this session just got an API response ⇒ its data is fresh.
  let fresh = false;
  try { fresh = now - fs.statSync(transcript).mtimeMs < 120e3; } catch {}
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(RL_FILE, 'utf8')); } catch {}
  const seen = (cache.seen = cache.seen || {});
  const mine = (seen[sid || 'none'] = seen[sid || 'none'] || {});
  let dirty = false;

  for (const k of WINDOWS) {
    const o = own?.[k], c = cache[k];
    const ot = toMs(o?.resets_at);
    if (o?.used_percentage == null || ot == null || ot <= now) continue; // no data / expired window
    const sig = o.used_percentage + '@' + ot;
    const prev = mine[k];
    const ct = toMs(c?.resets_at);
    let take;
    if (ct == null || ct <= now) take = true;        // cache empty or its window already ended
    else if (ot > ct) take = true;                   // a newer window
    else if (prev === undefined) take = fresh;       // first sight: only if the session is recently active
    else take = prev !== sig || (fresh && ot === ct); // fresh response (value went up OR down)
    if (take) { cache[k] = { used_percentage: o.used_percentage, resets_at: o.resets_at }; dirty = true; }
    if (prev !== sig) { mine[k] = sig; dirty = true; }
  }
  mine.t = now;
  for (const id of Object.keys(seen)) if (now - (seen[id].t || 0) > 3 * 86400e3) { delete seen[id]; dirty = true; }
  if (dirty) try {
    fs.writeFileSync(RL_FILE + '.tmp', JSON.stringify(cache));
    fs.renameSync(RL_FILE + '.tmp', RL_FILE);
  } catch {}

  const out = {};
  for (const k of WINDOWS) {
    const c = cache[k];
    if (!c) continue;
    // Window already reset and nobody has seen the new one yet → 0%, next reset unknown.
    out[k] = toMs(c.resets_at) <= now ? { used_percentage: 0, resets_at: null } : c;
  }
  return out;
}

// ── publish to Herdr (labels on this terminal) ───────────────────
// Herdr's status bar reads these labels, so it needs no polling or files. Only runs inside a
// Herdr terminal (HC_TERMINAL_ID), and only spawns `hc` when a value actually changed.
function publishToHerdr(d, rl) {
  const term = process.env.HC_TERMINAL_ID;
  if (!term) return;
  try {
    const fs = require('fs');
    const ms = (lim) => (lim?.used_percentage == null || toMs(lim.resets_at) == null)
      ? '' : `${Math.round(lim.used_percentage)}@${toMs(lim.resets_at)}`;
    const vals = {
      'cc.model': d.model?.display_name || d.model?.id || '',
      'cc.ctx': d.context_window?.used_percentage != null ? String(Math.round(d.context_window.used_percentage)) : '',
      'cc.five': ms(rl.five_hour),
      'cc.seven': ms(rl.seven_day),
      'cc.ver': d.version || '',
    };
    const sig = JSON.stringify(vals);
    const f = require('path').join(os.tmpdir(), `herdr-cc-${term.replace(/[^\w.-]/g, '_')}.sig`);
    let prev = ''; try { prev = fs.readFileSync(f, 'utf8'); } catch {}
    if (prev === sig) return;
    fs.writeFileSync(f, sig);
    const args = ['label', term, ...Object.entries(vals).map(([k, v]) => `${k}=${v}`), `cc.t=${Date.now()}`];
    require('child_process').spawn('hc', args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch {}
}

function render(d) {
  const left = [];
  const right = [];

  const model = d.model?.display_name || d.model?.id || 'Claude';
  left.push(`${fg(modelColor(d.model))}${BOLD}${model}${NOBOLD}${RESET}`);

  // ctx sits on the right with the limits (folder path and session title are no longer shown).
  const ctx = d.context_window?.used_percentage;
  if (ctx != null) right.push(contextPill(ctx));

  const rl = sharedRateLimits(d.rate_limits, d.session_id, d.transcript_path);
  publishToHerdr(d, rl);
  if (rl.five_hour?.used_percentage != null) right.push(limitPill('5h', rl.five_hour, 5 * 3600));
  if (rl.seven_day?.used_percentage != null) right.push(limitPill('7d', rl.seven_day, 7 * 86400));

  let L = left.join(' '.repeat(GAP));
  let R = right.join(' '.repeat(GAP));
  let T = '';

  const cols = parseInt(process.env.COLUMNS, 10);
  if (!cols) return [L, T, R].filter(Boolean).join(' '.repeat(GAP));
  const W = cols - MARGIN;

  // Shrink order: right group → left group → title (title survives longest).
  const need = () => [L, T, R].filter(Boolean).reduce((a, s) => a + visWidth(s), 0)
    + GAP * ([L, T, R].filter(Boolean).length - 1);
  if (need() > W && R) {
    const room = W - need() + visWidth(R);
    R = room >= MIN_PART ? truncate(R, room) : '';
  }
  if (need() > W && L) {
    const room = W - need() + visWidth(L);
    L = room >= MIN_PART ? truncate(L, room) : '';
  }
  if (need() > W && T) T = truncate(T, W);

  const l = visWidth(L), t = visWidth(T), r = visWidth(R);
  const free = W - l - t - r;

  if (!T) return L + ' '.repeat(Math.max(free, L && R ? GAP : 0)) + R;

  // Center the title in the full width, nudged so it never overlaps L or R.
  let start = Math.floor((W - t) / 2);
  const minStart = L ? l + GAP : 0;
  const maxStart = W - t - (R ? r + GAP : 0);
  start = Math.min(Math.max(start, minStart), Math.max(maxStart, minStart));
  const afterTitle = W - start - t - r;
  return L + ' '.repeat(start - l) + T + (R ? ' '.repeat(Math.max(afterTitle, GAP)) + R : '');
}
