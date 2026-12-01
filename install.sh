#!/bin/bash
set -euo pipefail

UUID="workspace-restore@gnome-ext"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions/$UUID"
REPO_DIR="$(cd "$(dirname "$0")" && pwd)"

case "${1:-install}" in
    install)
        echo "Compiling schemas..."
        glib-compile-schemas "$REPO_DIR/schemas"

        echo "Symlinking $REPO_DIR -> $EXT_DIR"
        rm -rf "$EXT_DIR"
        ln -sfn "$REPO_DIR" "$EXT_DIR"

        echo "Done. Restart GNOME Shell to pick up changes (log out/in on Wayland)."
        ;;

    uninstall)
        if [ -L "$EXT_DIR" ]; then
            echo "Removing symlink $EXT_DIR"
            rm "$EXT_DIR"
        elif [ -d "$EXT_DIR" ]; then
            echo "Warning: $EXT_DIR is not a symlink. Remove manually if intended."
            exit 1
        else
            echo "Nothing to uninstall."
        fi
        ;;

    *)
        echo "Usage: $0 [install|uninstall]"
        exit 1
        ;;
esac
