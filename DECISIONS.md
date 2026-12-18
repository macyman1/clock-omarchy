# Engineering decisions

## 1 · Frame benchmark

- Inspected the HP Laptop 15s-fq4xxx. Omarchy 4.6.1, Hyprland 0.57.2, Intel Iris Xe, eDP-1 1920×1080 at 60 Hz and scale 1.5. The shell reserves 22 logical pixels. Target 460×740 on taller displays and fit inside the 698 available logical pixels here. Test additional sizes in a separate Wayland session without changing the laptop scale.
- Use the requested Tauri v2, React and fixed dark design. Use Omarchy’s launcher and window conventions. This system requires Lua. Its user config loads bindings.lua, then looknfeel.lua with a global 88% active opacity rule. Add our own opacity override after it without changing any other window.
- Benchmark the production-optimized React digits and ring together, in the native WebKitGTK shell. Skip the first 2 seconds, measure the next 10 using requestAnimationFrame, restart on visibility changes. Estimate missed refreshes per interval as max(0, round(dt / 16.667 ms) − 1). This measures frame scheduling, not panel presentation.
- Keep local builds and tests on the embedded Tauri protocol. The developer build needs no web server or open TCP port.
- Pin Tauri 2.13.1 with gtk 0.19. Cargo had paired gtk 0.18 with older Tauri 2.11.x and newer macros expecting an unavailable menu error variant. Updating the GTK Rust binding lets the current Tauri v2 build resolve as a compatible set.
- Use a private Sway output only for repeatable layout checks and input tests. Measure on eDP-1 under Hyprland. Keep the desktop’s fractional scale, font scaling and global window rules intact. Scope captures to the focused Clock surface.
- Follow [Hyprland’s window rules](https://wiki.hypr.land/configuring/core/rules/window-rules/). Use the [Tauri CSP](https://v2.tauri.app/security/csp/) for embedded local files and [window-scoped permissions](https://v2.tauri.app/reference/acl/capability/).
- **Keep Tauri.** [Native spike](docs/captures/01-spike.png) on WebKitGTK 2.54.3, 460×668 Wayland window, 505×734 CSS viewport with system font scale. The 600 intervals averaged 16.67 ms (59.99 fps), p95 17 ms, maximum 20 ms, 0 estimated misses. Screenshot sample at (12,12) was RGB 0,0,0.

## 2 · Shell

- Start in 24-hour time, matching the installed Omarchy clock. Offer 12-hour time, seconds and reduced motion in Settings. The system preference takes priority over the in-app motion setting.
- Use the native modal dialog for focus containment and focus return, with a custom monochrome surface, Motion drag handle, and isolated backdrop. The keyboard can switch tabs by number or with arrows from the tab bar. The initial shell uses in-memory preferences until the shared engine is connected.
- Use explicit component names for SVG progress arcs. The spike exposed a name collision with Tailwind's ring utility. Scope screenshots to Clock in either Hyprland or a test Wayland session.

## 3 · Clock and world time

- Bundle 418 public-domain IANA zone.tab city entries and UTC. Regenerate with `node scripts/zones.mjs`. Use Intl for offsets on the selected date and preserve non-integer hours. A few familiar city aliases lead to their representative IANA zone. The initial list is London, New York and Tokyo. Day faces use local 06:00–17:59 and invert at night, with no location or sunrise service.
- The large analog face uses a 202-unit SVG with an explicit transform origin. Negative viewBox coordinates displaced the hands on this WebKit build. Checked both sizes after correcting this.
- Use draggable city rows with Edit buttons and Alt+Arrow keys as alternatives. Verified a pointer reorder, a sheet flick, search for Kathmandu (+15 minutes from India), F/Escape, fullscreen state and 460×740, 950×1050 and 1920×1080 output. StandBy is always digital for distance reading. Fit the clock and list side by side on wide windows.

## 4 · Stopwatch

- Display elapsed time with a static tabular readout. Only the DOM text and needle transforms are updated while running. The dial shows 60 seconds, a 30-minute subdial and the current lap hand.
- Keep split timestamps, derive individual laps by subtraction, and rank only completed laps. Ties with no distinct fastest and slowest stay white. Stop preserves the current split, Start continues it, and Reset is available when stopped. Bound storage to 1,000 laps.
- Checked Start, Lap, Stop, Reset, the face toggle and red/green rankings using real keyboard input. Portrait tiles keep the laps beneath the controls. Wide landscape windows put them to the right.

## 5 · Timer

- Timer duration ranges from 1 second to 99:59:59. Start at 5 minutes. The nine-slot wheels recycle labels and vary their transform and opacity around the selected row. Direct entry, arrows, Home/End and Page Up/Down supplement drag and wheel input.
- Keep one large ring and list additional timers below or to the right. Select a timer to enlarge it. Each has independent pause/resume and cancellation. Bound the simultaneous timer count to 32. N opens another timer while one is active and focuses duration entry when idle.
- Checked mouse scrolling, typing, drag, presets and two concurrent timers. Switching away from a paused timer and back revealed a partial draw-in; paused rings now restore directly to the saved fraction. Verified again with the 1-minute timer paused at 00:59 and another 10-minute timer running.

## 6 · Alarms

- No sample alarms ship with the app. The editor opens at the next whole minute. Empty weekday selection means once. Other selections use Monday = 0 through Sunday = 6. Snooze starts at nine minutes and can be switched off or adjusted to 1–30 minutes.
- A focused row can be deleted with Delete. Edit slides all rows over to reveal separate minus buttons. An active alert gets its own modal over any open sheet. Escape acknowledges and stops the active alert.
- Entered 07:30 on weekdays, 19:00 once and 09:15 on weekends, then checked sorting, toggle and minus-button deletion in the test session. Screenshots show these test entries. The temporary view model is replaced in phase 7.

## 7 · Engine and alerts

- One executable, two modes. The daemon starts before GTK is initialized. Each UI owns a lock; additional launches focus the existing window. An expired alert requests a temporary fullscreen window if there is no subscriber and the session is graphical. Dismissal closes only this temporary window. The service continues if the user quits the UI.
- One state owner serializes commands. Each accepted change is written to a private temporary file, synced, atomically renamed and followed by a directory sync. A bad save leaves the previous revision intact. A due alert still rings if storage fails. A wall-time estimate bridges downtime only if the kernel boot ID changed.
- Use absolute [Linux timerfd deadlines](https://man7.org/linux/man-pages/man2/timerfd_create.2.html) with CLOCK_BOOTTIME for durations and CLOCK_REALTIME for alarms. No timer wakes the laptop. When logind emits [PrepareForSleep](https://www.freedesktop.org/software/systemd/man/latest/org.freedesktop.login1.html), save state on sleep and recheck deadlines and zone on resume. Coalesce multiple missed occurrences of a repeat. Use [compatible DST disambiguation](https://docs.rs/jiff/latest/jiff/tz/enum.Disambiguation.html) for nonexistent and repeated civil times.
- Exchange strictly typed, newline-delimited JSON only on a mode 0600 Unix socket inside the private runtime directory. Check credentials on both ends. Bound request size, read and write times and concurrent connections. Push a fresh snapshot on mutations and resume. The view derives elapsed values from performance.now anchored to kernel time. Preferences, city order, timer defaults and stopwatch splits all belong to the daemon.
- [Freedesktop notification actions](https://specifications.freedesktop.org/notification/latest/protocol.html) carry the same commands as the overlay. Synthesize four original tones in memory and pipe raw PCM to pw-play with an eight-second gain ramp. Only one alert tone plays at a time. No system volume change. The Silent option retains visual and notification actions.
- Verified a UI-closed alarm with live Quickshell and a PipeWire notification stream, then stopped playback by snoozing. Exercised both notification actions and logind sleep/resume on a private D-Bus with a stopped and resumed daemon, leaving the actual laptop awake. Captured a 3-second timer expiry and an automatically opened alert window. Verified unchanged anchors and lap history across a UI quit and a daemon restart.

## 8 · Omarchy integration

- Install into the current account from a Bash executable, callable as `./install.sh` in Fish. Use `~/.local/bin/clock`, the XDG applications and scalable hicolor icon directories, and a systemd user service. Start at graphical login and keep the service independent of the window. Restrict the unit to Unix and netlink sockets. Use the same SVG design for the launcher and the embedded PNG.
- Omarchy on this machine reads `~/.config/hypr/bindings.lua`. The older `bindings.conf` is absent and would have no effect. Follow the installed `o.bind` launch-or-focus convention for Super+Alt+C, which was free. Put the window override at the end of `hyprland.lua` so it takes precedence over the existing general opacity rule. The rule targets only the exact Wayland app ID.
- Size to 460×740, limiting the height to the logical display height minus 52 for the reserved top bar and margins. On the built-in display this gives 460×668. Keep fullscreen and tiling available. Back up the original Lua files, syntax-check, reload, check for errors and restore both on failure. Track installed files by checksum. `./install.sh --uninstall` leaves the user's clocks and settings intact.
- Verified the launcher, service start on demand via the Omarchy launch-or-focus command, matching keybinding in both the live config and Omarchy menu, single-window focus, and no service interruption on an unchanged Fish reinstall. A test instance of the installed binary with unit restrictions showed the automatic fullscreen alert on the private Wayland display and closed on Stop. The production data contains no test alarms or timers.

## Desktop widget and window controls

Use the installed Omarchy titlebar plugin's per-window no_bar rule for the Clock app ID. The screenshot includes the area above the window because an ordinary app-only crop excludes compositor decorations. Put an original 178-pixel analog face in the upper-right corner of each screen on the Wayland bottom layer. The surface accepts no input and reserves no workspace. A separate Quickshell user service starts it at graphical login. Its hands use local system time and update once per second.

## 9 · Motion and accessibility audit

Ctrl+Shift+F in the development build displays rolling frame time and summaries for each interaction on the native Wayland surface. With the desktop widget enabled, three sampled tab changes recorded 37 intervals each at 59.97–60.06 fps with zero estimated misses. A sheet drag and its spring return recorded 61 intervals at 59.98 fps, p95 17 ms, zero misses. The running timer recorded 601 intervals at 59.99 fps, p95 18 ms, zero misses. An earlier pass across five tab changes had three estimated misses. These statistics describe the measured runs. See the [interaction capture](docs/captures/09-drag.png).

The one-hour real-time stopwatch and timer test completed with a maximum absolute error of 2.548 ms. Checked a private logind suspend/resume sequence with both deadlines crossed while the engine was stopped. Physical laptop suspend remains unverified.
