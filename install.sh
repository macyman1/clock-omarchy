#!/usr/bin/env bash
# Run directly, including from Fish. Keep the installation local to this user.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
action=install
case "${1:-}" in
    "") build=1 ;;
    --no-build) build=0 ;;
    --uninstall) action=uninstall; build=0 ;;
    *) echo "Usage: ./install.sh [--no-build | --uninstall]" >&2; exit 2 ;;
esac

conf=${XDG_CONFIG_HOME:-"$HOME/.config"}
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
state=${XDG_STATE_HOME:-"$HOME/.local/state"}/omarchy-clock
bin="$HOME/.local/bin/clock"
app="$data/applications/omarchy-clock.desktop"
icon="$data/icons/hicolor/scalable/apps/omarchy-clock.svg"
unit="$conf/systemd/user/omarchy-clock.service"
widget="$conf/quickshell/omarchy-clock-widget/shell.qml"
widget_unit="$conf/systemd/user/omarchy-clock-widget.service"
binary=src-tauri/target/release/clock
manifest="$state/installed.sha256"

for command in hyprctl luac python3 systemctl pw-play qs desktop-file-validate; do
    command -v "$command" >/dev/null || { echo "Missing $command" >&2; exit 1; }
done
if [[ ! -f "$conf/hypr/hyprland.lua" || ! -f "$conf/hypr/bindings.lua" ]]; then
    echo "This installer targets Omarchy with Lua Hyprland configuration." >&2
    exit 1
fi
if [[ -f "$manifest" ]]; then
    # Preserve locally replaced or modified files.
    sha256sum --check --quiet --ignore-missing "$manifest"
else
    [[ $action == install ]] || { echo "No managed installation found." >&2; exit 1; }
    for file in "$bin" "$app" "$icon" "$unit" "$widget" "$widget_unit"; do
        if [[ -e "$file" || -L "$file" ]]; then
            echo "An unmanaged file already exists at $file" >&2
            exit 1
        fi
    done
fi

if ((build)); then
    npm ci --no-audit --no-fund
    npm run build
    cargo build --release --locked -j "${CARGO_BUILD_JOBS:-2}" --manifest-path src-tauri/Cargo.toml
fi
if [[ $action == install ]]; then
    [[ -x "$binary" ]] || { echo "Build the release binary first." >&2; exit 1; }
    desktop-file-validate share/omarchy-clock.desktop
fi
mkdir -p "$state/backups"
backup=$(mktemp -d "$state/backups/$(date +%Y%m%d-%H%M%S)-XXXXXX")
python3 scripts/hypr.py "$action" "$conf" "$backup"
if rmdir "$backup" 2>/dev/null; then
    echo "Hyprland configuration already up to date."
else
    echo "Original Hyprland files saved in $backup"
fi

# Replace running binaries atomically. Skip unchanged files and avoid interrupting alarms.
install_file() {
    local mode=$1 source=$2 dest=$3 tmp
    cmp -s "$source" "$dest" && return 0
    mkdir -p "$(dirname "$dest")"
    tmp=$(mktemp "$dest.XXXXXX")
    install -m "$mode" "$source" "$tmp"
    mv -fT "$tmp" "$dest"
}
if [[ $action == uninstall ]]; then
    systemctl --user disable --now omarchy-clock.service
    if [[ -f "$widget_unit" ]]; then systemctl --user disable --now omarchy-clock-widget.service; fi
    rm -f -- "$widget" "$widget_unit" "$bin" "$icon" "$app" "$unit" "$manifest"
    systemctl --user daemon-reload
    echo "Clock removed. Your data remains in $data/omarchy-clock."
else
    restart=0
    if ! cmp -s "$binary" "$bin" || ! cmp -s share/omarchy-clock.service "$unit"; then
        restart=1
    fi
    install_file 755 "$binary" "$bin"
    install_file 644 share/omarchy-clock.desktop "$app"
    install_file 644 share/omarchy-clock.svg "$icon"
    install_file 644 share/omarchy-clock.service "$unit"
    install_file 644 share/DesktopClock.qml "$widget"
    install_file 644 share/omarchy-clock-widget.service "$widget_unit"
    sha256sum "$widget" "$widget_unit" "$bin" "$app" "$icon" "$unit" > "$manifest"
    systemctl --user daemon-reload
    systemctl --user enable --now omarchy-clock-widget.service
    systemctl --user enable omarchy-clock.service
    if ((restart)); then
        systemctl --user restart omarchy-clock.service
    else
        systemctl --user start omarchy-clock.service
    fi
    for _ in {1..60}; do
        [[ -S "$XDG_RUNTIME_DIR/omarchy-clock.sock" ]] && break
        sleep 0.05
    done
    systemctl --user is-active --quiet omarchy-clock.service && [[ -S "$XDG_RUNTIME_DIR/omarchy-clock.sock" ]] || {
        echo "Clock startup failed. Check journalctl --user -u omarchy-clock." >&2
        exit 1
    }
    echo "Clock installed. Use Super+Alt+C or search for Clock."
fi
if command -v update-desktop-database >/dev/null; then
    update-desktop-database -q "$data/applications"
fi
if command -v gtk-update-icon-cache >/dev/null; then
    gtk-update-icon-cache -q -f -t "$data/icons/hicolor"
fi
