# herdr-config

Private repo for [Herdr](https://herdr.app) desktop-app settings, shared between PCs.
On each machine the clone lives at the app settings folder:

- macOS: `~/.config/herdr-app`
- Windows: `%USERPROFILE%\.config\herdr-app`

Herdr has no built-in settings sync, so this repo is the sync path.

## How to sync

Quit the Herdr app first if you are about to pull a large change or replace the folder, so it does not overwrite files.

```bash
# After you change settings (on that PC)
cd ~/.config/herdr-app   # Windows: %USERPROFILE%\.config\herdr-app
git add -A
git status               # make sure no secrets or PC-only files slipped in
git commit -m "Update herdr settings"
git push
```

```bash
# On the other PC
cd ~/.config/herdr-app
git pull
```

Then reload or restart the Herdr app.

## Included

- `keys.json`, `settings.json`, `shared.json`, `installed.json`
- `themes/`, `layouts/`, `mods/`, `frame/`, `icons/`
- `claude/statusline.js`, `cursor/statusline.js`, `cursor/usage-fetch.py`
- `AGENTS.md`, `herdr.d.ts`, `gpui-kit.d.ts`

## Excluded (per-machine or session state)

- `*.sock`, `telemetry/`, `window.json`, `view.json`
- `update-notes.json`, `update-notes-cache.md`, `update-notes-media/`
- `*.bak-*`, `*.log`
- `data/` (live agent/tab/space state)
- `seen.json` (per-session seen flags)

## Status line hooks (Claude Code / Cursor CLI)

These are not inside this repo. Point them at the scripts after a clone:

Claude Code (`~/.claude/settings.json`):

```json
"statusLine": {
  "type": "command",
  "command": "node \"$HOME/.config/herdr-app/claude/statusline.js\"",
  "padding": 1,
  "refreshInterval": 60
}
```

Cursor CLI (`~/.cursor/cli-config.json`):

```json
"statusLine": {
  "type": "command",
  "command": "node \"$HOME/.config/herdr-app/cursor/statusline.js\"",
  "padding": 1,
  "updateIntervalMs": 1000,
  "timeoutMs": 8000
}
```

On Windows the same paths work as `C:/Users/<you>/.config/herdr-app/...`.
The Cursor usage helper (`usage-fetch.py`) reads a local Cursor auth file or `CURSOR_ACCESS_TOKEN`; it never prints the token.
