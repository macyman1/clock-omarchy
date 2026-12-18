# Clock for Omarchy

A monochrome desktop clock for Omarchy, with world time, alarms, a lap stopwatch, and concurrent countdown timers. A background service keeps alarms and timers running after you close the window. The installed app works offline.

<p align="center">
  <img src="docs/captures/03-clock.png" width="230" alt="Digital clock with world times for London, New York, and Tokyo">
  <img src="docs/captures/06-alarm.png" width="230" alt="One-off and repeating alarms with on and off switches">
  <img src="docs/captures/05-timer.png" width="230" alt="Running countdown timer with a circular progress ring">
</p>

## Install

Run this from an active **Omarchy / Hyprland session with Lua configuration**. The installer expects `hyprland.lua` and `bindings.lua` in your Hyprland config directory.

- **Build tools:** Git, Node.js 22.12+ with npm, Rust with Cargo, and the [Tauri v2 Linux prerequisites](https://v2.tauri.app/start/prerequisites/#linux), including WebKitGTK.
- **Desktop tools:** `hyprctl`, `luac`, `python3`, `systemctl`, PipeWire’s `pw-play`, Quickshell’s `qs`, and `desktop-file-validate`.

```sh
git clone https://github.com/macyman1/clock-omarchy.git
cd clock-omarchy
./install.sh
```

Open **Clock** from the launcher or press **Super + Alt + C**. Install as your regular user, not with `sudo`. The installer builds from source, adds the launcher and user services, and backs up the Hyprland Lua files it edits. It refuses to overwrite an existing shortcut and rolls back its Lua changes if Hyprland rejects them.

## What you can do

| Mode | Features |
| --- | --- |
| **Clock** | Switch between analog and digital faces, search and reorder world cities, or open full-screen digital StandBy. |
| **Alarm** | Set one-off or repeating alarms, choose a tone or silent alert, and adjust or disable snooze. |
| **Stopwatch** | Use the analog or digital face, record lap splits, and see the fastest and slowest completed laps. |
| **Timer** | Run up to 32 countdowns at once. Pause, resume, or cancel each independently. |

Settings include 12- or 24-hour time, optional seconds, and reduced motion. The app also respects your system’s reduced-motion preference.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `1` / `2` / `3` / `4` | Clock / Alarm / Stopwatch / Timer |
| `A` / `F` | Switch faces / enter StandBy |
| `Space` / `L` / `R` | Start or pause / record a lap / reset, where available |
| `N` | Add an alarm or timer on its tab |
| `Esc` | Dismiss the current sheet, StandBy, or ringing alert |
| `Ctrl+Q` | Close the window without stopping the background service |

## Background alerts and desktop widget

The user service runs separately from the window. Alarms and timers can ring and show an alert even when the app window is closed. **They don’t wake a suspended laptop**; the service checks overdue alerts when the system resumes.

The optional analog widget starts in the upper-right corner of each screen, behind application windows. Drag its face to move it. To resize it, scroll over the face or drag the lower-right arrow that appears on hover. The widget remembers its position and size for each display. Turning it off doesn’t stop alarms or timers.

```sh
# Hide the desktop widget
systemctl --user disable --now omarchy-clock-widget.service

# Restore it
systemctl --user enable --now omarchy-clock-widget.service
```

If alerts aren’t appearing, check the clock service and its log:

```sh
systemctl --user status omarchy-clock.service
journalctl --user -u omarchy-clock.service -b
```

## Development

The UI uses **React, TypeScript, and Vite** in a **Tauri v2** window. A **Rust** background service owns timing and saved state; the desktop widget runs separately in **Quickshell**. The development command builds the UI and opens the native window without starting a browser dev server.

```sh
npm ci
npm run dev
cargo test --manifest-path src-tauri/Cargo.toml
```

Press **Ctrl + Shift + F** in the development build to see frame timings. Read [Engineering decisions](DECISIONS.md) for the timing model, persistence, and benchmark setup, or browse the [full screenshot gallery](docs/captures).

## Uninstall

From the cloned repository:

```sh
./install.sh --uninstall
```

This removes the app, launcher, services, and managed Hyprland changes. Your saved clocks and settings stay in `${XDG_DATA_HOME:-$HOME/.local/share}/omarchy-clock`.
