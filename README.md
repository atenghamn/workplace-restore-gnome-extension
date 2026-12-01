# Workspace Restore

A GNOME Shell extension that automatically restores window workspace and monitor assignments when your display configuration changes (e.g. plugging in or disconnecting a monitor).

## Features

- **Automatic snapshot**: Periodically saves which workspace and monitor each window is on, keyed by your current monitor configuration.
- **Automatic restore**: When monitors change, windows are moved back to their saved positions after a short delay.
- **Manual workspace rules**: Optionally assign specific apps to fixed workspaces via the preferences UI (overrides snapshot-based restore).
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

From there you can add per-app workspace rules (e.g. "Firefox always on workspace 2"). When rules are configured, they take priority over the automatic snapshot-based restore.

## How it works

1. Whenever a window moves to a different workspace or monitor, the extension snapshots all normal windows — recording each window's app ID, workspace index, and monitor index — and saves this to `state.json`, keyed by a string identifying the current monitor configuration (e.g. `DP-1+eDP-1`). Saves are debounced so rapid moves only trigger a single disk write.
2. When GNOME fires a `monitors-changed` signal, the extension waits 2 seconds for the display to settle, then restores windows from the saved state matching the new monitor configuration.
3. If manual workspace mappings are configured in preferences, those are applied instead of the snapshot.

## License

[GPLv2+](LICENSE)
