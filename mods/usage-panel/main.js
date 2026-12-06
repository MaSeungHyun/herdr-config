import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, exec, home, checking, window, watchFolder } from "herdr";

const SCRIPT = `${home()}/.config/herdr-app/mods/usage-panel/usage.mjs`;
const PROJECTS = `${home()}/.claude/projects`;
const POLL_MS = 30000;

const fmt = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${n}`);
const hm = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default class UsagePanel extends View {
  data = null;
  error = null;
  busy = false;

  async reload() {
    if (this.busy) return;
    this.busy = true;
    try {
      const r = await exec("node", [SCRIPT], { timeout: 20000 });
      if (r.code === 0) { this.data = JSON.parse(r.stdout); this.error = null; }
      else this.error = r.stderr.trim() || `exit ${r.code}`;
    } catch (e) {
      this.error = String(e);
    }
    this.busy = false;
  }

  init(_props, cx) {
    if (checking()) return;
    // Refresh on log changes (debounced by the poll) and on a timer so the reset countdown stays current.
    cx.spawn(async (c) => {
      for (;;) {
        if (window()?.visible !== false) { await this.reload(); c.notify(); }
        await c.sleep(POLL_MS);
      }
    });
    cx.spawn(async (c) => {
      for (;;) {
        await watchFolder(PROJECTS);
        await c.sleep(2000);
        await this.reload();
        c.notify();
      }
    });
  }

  row(t, label, value, sub) {
    return h_flex().items_center().gap(8)
      .child(div().w(56).text_color(t.muted).child(label))
      .child(div().text_color(t.foreground).child(value))
      .when(Boolean(sub), (el) => el.child(div().text_color(t.dim).child(sub)));
  }

  render() {
    const t = theme();
    const d = this.data;
    const box = v_flex().size_full().p(12).gap(8).bg(t.chrome).text_size(12);
    box.child(div().text_color(t.foreground).child("Claude Code usage"));
    if (this.error) return box.child(div().text_color(t.blocked).child(this.error));
    if (!d) return box.child(div().text_color(t.dim).child("Loading…"));

    const max = Math.max(1, ...d.days.map((x) => x.tokens));
    const now = Date.now();
    box
      .child(this.row(t, "Today", fmt(d.today.tokens), `${d.today.messages} msgs`))
      .child(this.row(t, "7 days", fmt(d.week.tokens), `${d.week.messages} msgs`))
      .child(d.block
        ? this.row(t, "5h block", fmt(d.block.tokens), `resets ${clock(d.block.reset)} (in ${hm(d.block.reset - now)})`)
        : this.row(t, "5h block", "idle", "starts on next message"))
      .child(h_flex().gap(4).items_end().h(40).mt(4)
        .children(d.days.map((x) => v_flex().items_center().gap(2).flex_1().justify_end()
          .child(div().w_full().h(Math.max(2, Math.round((x.tokens / max) * 28))).rounded(2).bg(x.tokens ? t.accent : t.dim))
          .child(div().text_size(9).text_color(t.dim).child(x.date.slice(3))))))
      .child(div().text_size(10).text_color(t.dim).child(`tokens = input + output + cache writes · updated ${clock(d.updated)}`));
    return box;
  }
}
