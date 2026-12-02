# Workspace Restore

A GNOME Shell extension that automatically restores window workspace and monitor assignments when your display configuration changes (e.g. plugging in or disconnecting a monitor).

## Features

- **Automatic snapshot**: Saves which workspace and monitor each window is on whenever windows move, keyed by your current monitor configuration.
- **Automatic restore**: When monitors change, windows are moved back to their saved positions after a short delay.
- **Manual rules with monitor targeting**: Assign apps to a specific workspace and/or monitor via the preferences UI. Rules with a specific monitor override "Any" rules, so you can configure different behavior for docked vs. laptop-only.
- **Conditional rules**: Add the same app twice with different monitor targets. For example, put Brave on workspace 1 when undocked, but on your second external monitor when docked.
- **Multi-monitor aware**: Tracks monitor connectors so your dual-monitor layout and single-laptop layout each get their own saved state.

## Requirements

- GNOME Shell 50+
- `glib-compile-schemas` (usually part of `libglib2.0-dev` or `glib2-devel`)

## Installation

```sh
git clone https://github.com/atenghamn/workplace-restore-gnome-extension.git
cd workspace-restore
chmod +x install.sh
./install.sh
```

This compiles the GSettings schema and symlinks the repo into `~/.local/share/gnome-shell/extensions/`. After installing, log out and back in (Wayland) or press Alt+F2 and type `r` (X11), then enable the extension:

```sh
gnome-extensions enable workspace-restore@gnome-ext
```

To uninstall:

```sh
./install.sh uninstall
```

## Configuration

Open the extension preferences:

```sh
gnome-extensions prefs workspace-restore@gnome-ext
```

Each rule assigns an application to a **workspace** and optionally a **monitor** (identified by connector name, e.g. `DP-1`, `eDP-1`). When rules are configured, they take priority over the automatic snapshot-based restore.

### Monitor targeting

Set the monitor dropdown to a specific connector to pin an app to that display. Leave it on "Any" to only control the workspace without moving between monitors.

### Conditional rules (docked vs. undocked)

You can add the same app multiple times with different monitor targets. When restoring, a rule targeting a connected monitor takes priority over an "Any" rule. If the targeted monitor is not connected, the rule is skipped and the "Any" fallback is used.

**Example** — Brave on laptop when undocked, second external when docked:

| Monitor | Workspace |
|---------|-----------|
| Any     | 1         |
| DP-2    | 1         |

**Example** — Obsidian always on the laptop screen:

| Monitor | Workspace |
|---------|-----------|
| eDP-1   | 1         |

Since the laptop connector (`eDP-1`) is always connected, this single rule works for both configurations. When the laptop is secondary, the workspace number has no visual effect.

## How it works

1. Whenever a window moves to a different workspace or monitor, the extension snapshots all normal windows — recording each window's app ID, workspace index, and monitor index — and saves this to `state.json`, keyed by a string identifying the current monitor configuration (e.g. `DP-1+eDP-1`). Saves are debounced so rapid moves only trigger a single disk write.
2. When GNOME fires a `monitors-changed` signal, the extension waits 2 seconds for the display to settle, then restores windows from the saved state matching the new monitor configuration.
3. If manual rules are configured in preferences, those are applied instead of the snapshot. For each app, the most specific matching rule is used (a connected-monitor rule beats an "Any" rule).

## License

[GPLv2+](LICENSE)
