// Cursor Agent CLI status line — Herdr Claude-style chips + KakaoTalk gauge gradient
//  [ Auto ]  [ left ▇▇▇▇░░░░ 64% 164k ]  [ ↻ 26d · 12/27 ]
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let d = {};
  try { d = JSON.parse(raw); } catch {}
  keepHerdrAgentVisible();
  process.stdout.write(render(d) + '\n');
});

const HERE = __dirname;
const CACHE_PATH = path.join(os.homedir(), '.cursor', 'usage-status.json');
const FETCH_PY = path.join(HERE, 'usage-fetch.py');
const CACHE_TTL_MS = 15 * 60 * 1000; // plan/reset changes slowly
const HERDR_STATUS_PS1 = path.join(os.homedir(), '.cursor', 'herdr-desktop-status.ps1');
const HERDR_STATUS_SH = path.join(os.homedir(), '.cursor', 'herdr-desktop-status.sh');
const HERDR_KEEPALIVE_MS = 20 * 1000;

// Keep Cursor visible in Herdr Agents: re-assert OSC 7501 while this pane lives.
// Windows uses the PowerShell helper; macOS/Linux use an optional shell helper.
function keepHerdrAgentVisible() {
  if (!process.env.HC_TERMINAL_ID) return;
  const helper = process.platform === 'win32' ? HERDR_STATUS_PS1 : HERDR_STATUS_SH;
  if (!fs.existsSync(helper)) return;
  try {
    const stamp = path.join(os.tmpdir(), `herdr-ca-keep-${process.env.HC_TERMINAL_ID.replace(/[^\w.-]/g, '_')}`);
    let last = 0;
    try { last = Number(fs.readFileSync(stamp, 'utf8')) || 0; } catch {}
    if (Date.now() - last < HERDR_KEEPALIVE_MS) return;
    fs.writeFileSync(stamp, String(Date.now()));
    if (process.platform === 'win32') {
      spawn('powershell', [
        '-NoProfile', '-ExecutionPolicy', 'Bypass',
        '-File', helper, 'idle',
      ], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else {
      spawn('bash', [helper, 'idle'], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {}
}

const P = {
  track:  [42, 38, 58],
  text:   [205, 214, 244],
  sub:    [147, 153, 178],
  dim:    [108, 112, 134],
  mauve:  [203, 166, 247],
};
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const NOBOLD = '\x1b[22m';
const fg = ([r, g, b]) => `\x1b[38;2;${r};${g};${b}m`;
const bg = ([r, g, b]) => `\x1b[48;2;${r};${g};${b}m`;

const lerp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

// KakaoTalk gauge: #6A30F1 → #E01E9B → #FF4B78 → #FF8C69
const GAUGE_STOPS = [
  [0.00, [106, 48, 241]],
  [0.30, [224, 30, 155]],
  [0.70, [255, 75, 120]],
  [1.00, [255, 140, 105]],
];

function gradient(x) {
  x = clamp(x, 0, 1);
  for (let i = 0; i < GAUGE_STOPS.length - 1; i++) {
    const [t0, c0] = GAUGE_STOPS[i];
    const [t1, c1] = GAUGE_STOPS[i + 1];
    if (x <= t1) {
      const u = t1 === t0 ? 0 : (x - t0) / (t1 - t0);
      return lerp(c0, c1, u);
    }
  }
  return GAUGE_STOPS[GAUGE_STOPS.length - 1][1];
}

const MODEL_COLOR = {
  auto:   [116, 199, 236],
  opus:   [203, 166, 247],
  sonnet: [250, 179, 135],
  haiku:  [148, 226, 213],
  gpt:    [166, 227, 161],
  grok:   [249, 226, 175],
  gemini: [137, 180, 250],
  composer: [245, 194, 231],
};

function modelColor(m) {
  const s = `${m?.id || ''} ${m?.display_name || ''} ${m?.displayName || ''}`.toLowerCase();
  const fam = (s.match(/auto|opus|sonnet|haiku|gpt|grok|gemini|composer/) || [])[0];
  return MODEL_COLOR[fam] || P.text;
}

function pill(body) {
  return body + RESET;
}

function fmtTokens(n) {
  if (n == null || !isFinite(n)) return '';
  const v = Math.max(0, Math.round(n));
  if (v >= 1000) {
    const k = v / 1000;
    return (k >= 100 ? Math.round(k) : (k >= 10 ? k.toFixed(0) : k.toFixed(1))) + 'k';
  }
  return String(v);
}

function gradientBar(fillPct, width) {
  const pct = clamp(fillPct, 0, 100);
  const W = width;
  const filled = Math.round(pct / 100 * W);
  let barStr = '';
  for (let i = 0; i < W; i++) {
    if (i < filled) {
      const t = W <= 1 ? 0 : i / (W - 1);
      barStr += bg(gradient(t)) + ' ';
    } else {
      barStr += bg(P.track) + ' ';
    }
  }
  barStr += RESET;
  const tipT = filled <= 1 ? 0 : (filled - 1) / Math.max(W - 1, 1);
  return { barStr, tip: gradient(tipT), pct };
}

function remainingPill(usedPct, remainingPct, remainingTokens, barWidth = 10) {
  let left = remainingPct;
  if (left == null && usedPct != null) left = 100 - usedPct;
  if (left == null) return '';
  const { barStr, tip, pct } = gradientBar(left, barWidth);
  const count = remainingTokens != null ? ` ${fg(P.dim)}${fmtTokens(remainingTokens)}` : '';
  return pill(`${fg(P.sub)}left ${barStr} ${fg(tip)}${BOLD}${Math.round(pct)}%${NOBOLD}${count}`);
}

// Used-% plan pool gauge (Auto/Composer or API). More fill = more used.
function usedPoolPill(label, usedPct, barWidth = 8) {
  if (usedPct == null || !isFinite(usedPct)) return '';
  const { barStr, tip, pct } = gradientBar(usedPct, barWidth);
  const shown = pct > 0 && pct < 1 ? pct.toFixed(1) : String(Math.round(pct));
  return pill(`${fg(P.sub)}${label} ${barStr} ${fg(tip)}${BOLD}${shown}%${NOBOLD}`);
}

function loadUsageCache() {
  try {
    const data = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function saveUsageCache(data) {
  try {
    fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
    const tmp = CACHE_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, CACHE_PATH);
  } catch {}
}

function fetchUsageFresh() {
  try {
    if (!fs.existsSync(FETCH_PY)) return null;
    const bins = process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python'];
    for (const bin of bins) {
      const r = spawnSync(bin, [FETCH_PY], {
        encoding: 'utf8',
        timeout: 6000,
        windowsHide: true,
      });
      if (r.error || r.status !== 0 || !r.stdout) continue;
      try {
        const data = JSON.parse(String(r.stdout).trim());
        if (data && data.ok) return data;
      } catch {
        continue;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function getUsage() {
  const cached = loadUsageCache();
  const age = cached?.fetchedAtMs != null ? Date.now() - cached.fetchedAtMs : Infinity;
  if (cached?.ok && age < CACHE_TTL_MS) return cached;

  const fresh = fetchUsageFresh();
  if (fresh) {
    fresh.fetchedAtMs = Date.now();
    saveUsageCache(fresh);
    return fresh;
  }
  return cached?.ok ? cached : null;
}

// ↻ 26d · 12/27   or   ↻ 12/27 when days unknown
function resetPill(usage) {
  if (!usage) return '';
  const days = usage.daysLeft;
  let dateLabel = '';
  if (usage.resetDate) {
    const m = String(usage.resetDate).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    dateLabel = m ? `${Number(m[2])}/${Number(m[3])}` : usage.resetDate;
  }
  let leftLabel = '';
  if (days != null && isFinite(days)) {
    if (days > 1) leftLabel = `${Math.floor(days)}d`;
    else if (days === 1) leftLabel = '1d';
    else if (days === 0) leftLabel = '오늘';
    else leftLabel = '지남';
  }
  if (!leftLabel && !dateLabel) return '';
  const body = leftLabel && dateLabel
    ? `↻ ${leftLabel} · ${dateLabel}`
    : leftLabel
      ? `↻ ${leftLabel}`
      : `↻ ${dateLabel}`;
  return pill(`${fg(P.mauve)}${body}`);
}

// Hangul/CJK are 2 cells. ↻ is 1 cell in Ghostty/Windows terminals (don't over-count).
const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/;
const cw = (ch) => (WIDE.test(ch) ? 2 : 1);
const ANSI = /\x1b\[[0-9;]*m/g;
function visWidth(s) {
  let w = 0;
  for (const ch of s.replace(ANSI, '')) w += cw(ch);
  return w;
}

function joinGap(parts, gap) {
  return parts.filter(Boolean).join(' '.repeat(gap));
}

function partsWidth(parts, gap) {
  const list = parts.filter(Boolean);
  if (!list.length) return 0;
  return list.reduce((a, s) => a + visWidth(s), 0) + gap * (list.length - 1);
}

// Cursor already passes usable width in render_width_chars (padding subtracted).
// Prefer the largest credible width; do not subtract another large margin.
function availableWidth(d) {
  const a = Number(d.render_width_chars) || 0;
  const b = parseInt(process.env.COLUMNS, 10) || 0;
  const c = Number(process.stdout && process.stdout.columns) || 0;
  return Math.max(a, b, c, 0);
}

const GAP = 2;

function remainingTokensOf(cw) {
  if (!cw) return null;
  const size = cw.context_window_size;
  if (size == null) return null;
  if (cw.remaining_percentage != null) return size * (cw.remaining_percentage / 100);
  if (cw.used_percentage != null) return size * (1 - cw.used_percentage / 100);
  if (cw.total_input_tokens != null) return Math.max(0, size - cw.total_input_tokens);
  return null;
}

function publishToHerdr(d, leftPct, usage) {
  const term = process.env.HC_TERMINAL_ID;
  if (!term) return;
  try {
    const vals = {
      'ca.model': d.model?.display_name || d.model?.displayName || d.model?.id || '',
      'ca.ctx': leftPct != null ? String(Math.round(leftPct)) : '',
      'cc.ctx': leftPct != null ? String(Math.round(100 - leftPct)) : '',
      'ca.reset': usage?.resetDate || '',
      'ca.days': usage?.daysLeft != null ? String(usage.daysLeft) : '',
      'ca.auto': usage?.auto != null ? String(Math.round(usage.auto)) : '',
      'ca.api': usage?.api != null ? String(Math.round(usage.api)) : '',
      'ca.plan': usage?.plan || '',
      'ca.ver': d.version || '',
    };
    const sig = JSON.stringify(vals);
    const f = path.join(os.tmpdir(), `herdr-ca-${term.replace(/[^\w.-]/g, '_')}.sig`);
    let prev = '';
    try { prev = fs.readFileSync(f, 'utf8'); } catch {}
    if (prev === sig) return;
    fs.writeFileSync(f, sig);
    const args = ['label', term, ...Object.entries(vals).map(([k, v]) => `${k}=${v}`), `ca.t=${Date.now()}`];
    spawn('hc', args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch {}
}

function render(d) {
  const model = d.model?.display_name || d.model?.displayName || d.model?.id || 'Cursor';
  const modelPill = `${fg(modelColor(d.model))}${BOLD}${model}${NOBOLD}${RESET}`;

  const ctx = d.context_window || {};
  let remainingPct = ctx.remaining_percentage;
  if (remainingPct == null && ctx.used_percentage != null) remainingPct = 100 - ctx.used_percentage;
  const remTokens = remainingTokensOf(ctx);
  const usage = getUsage();

  publishToHerdr(d, remainingPct, usage);

  const width = availableWidth(d);
  // Build right-side pills; shrink bars before dropping anything; never "…" mid-line.
  const barSizes = [
    { left: 10, pool: 8 },
    { left: 8, pool: 6 },
    { left: 6, pool: 5 },
  ];

  let leftParts = [modelPill];
  let rightParts = [];
  let gap = GAP;

  for (const size of barSizes) {
    rightParts = [];
    const gauge = remainingPill(ctx.used_percentage, remainingPct, remTokens, size.left);
    if (gauge) rightParts.push(gauge);
    // Auto + Composer share one pool; API is the named-model pool.
    const autoPill = usedPoolPill('A/C', usage?.auto, size.pool);
    const apiPill = usedPoolPill('API', usage?.api, size.pool);
    if (autoPill) rightParts.push(autoPill);
    if (apiPill) rightParts.push(apiPill);
    const reset = resetPill(usage);
    if (reset) rightParts.push(reset);

    if (!width) break;
    const total = partsWidth(leftParts, gap) + (leftParts.length && rightParts.length ? gap : 0) + partsWidth(rightParts, gap);
    if (total <= width) break;
  }

  // Still too wide: drop from the left of the right group (keep reset longest).
  if (width) {
    while (
      rightParts.length > 1 &&
      partsWidth(leftParts, gap) + gap + partsWidth(rightParts, gap) > width
    ) {
      rightParts.shift();
    }
  }

  const L = joinGap(leftParts, gap);
  const R = joinGap(rightParts, gap);
  if (!width) return joinGap([L, R], gap);

  const l = visWidth(L), r = visWidth(R);
  const free = width - l - r;
  return L + ' '.repeat(Math.max(free, L && R ? gap : 0)) + R;
}
