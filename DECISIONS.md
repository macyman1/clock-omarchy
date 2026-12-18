# Engineering decisions

## 1 · Frame benchmark

- Inspected the HP Laptop 15s-fq4xxx. Omarchy 4.6.1, Hyprland 0.57.2, Intel Iris Xe, eDP-1 1920×1080 at 60 Hz and scale 1.5. The shell reserves 22 logical pixels. Target 460×740 on taller displays and fit inside the 698 available logical pixels here. Test additional sizes in a separate Wayland session without changing the laptop scale.
- Use the requested Tauri v2, React and fixed dark design. Use Omarchy’s launcher and window conventions. This system requires Lua. Its user config loads bindings.lua, then looknfeel.lua with a global 88% active opacity rule. Add our own opacity override after it without changing any other window.
- Benchmark the production-optimized React digits and ring together, in the native WebKitGTK shell. Skip the first 2 seconds, measure the next 10 using requestAnimationFrame, restart on visibility changes. Estimate missed refreshes per interval as max(0, round(dt / 16.667 ms) − 1). This measures frame scheduling, not panel presentation.
- Keep local builds and tests on the embedded Tauri protocol. The developer build needs no web server or open TCP port.
- Pin Tauri 2.13.1 with gtk 0.19. Cargo had paired gtk 0.18 with older Tauri 2.11.x and newer macros expecting an unavailable menu error variant. Updating the GTK Rust binding lets the current Tauri v2 build resolve as a compatible set.
- Use a private Sway output only for repeatable layout checks and input tests. Measure on eDP-1 under Hyprland. Keep the desktop’s fractional scale, font scaling and global window rules intact. Scope captures to the focused Clock surface.
- Window rule reference: [Hyprland’s window rules](https://wiki.hypr.land/configuring/core/rules/window-rules/). Use the [Tauri CSP](https://v2.tauri.app/security/csp/) for embedded local files and [window-scoped permissions](https://v2.tauri.app/reference/acl/capability/).
- **Keep Tauri.** [Native spike](docs/captures/01-spike.png) on WebKitGTK 2.54.3, 460×668 Wayland window, 505×734 CSS viewport with system font scale. The 600 intervals averaged 16.67 ms (59.99 fps), p95 17 ms, maximum 20 ms, 0 estimated misses. Screenshot sample at (12,12) was RGB 0,0,0.

## 2 · Shell

- Start in 24-hour time, matching the installed Omarchy clock. Offer 12-hour time, seconds and reduced motion in Settings. The system preference takes priority over the in-app motion setting.
- Use the native modal dialog for focus containment and focus return, with a custom monochrome surface, Motion drag handle, and isolated backdrop. The keyboard can switch tabs by number or with arrows from the tab bar. The initial shell uses in-memory preferences until the shared engine is connected.
- Use explicit component names for SVG progress arcs. The spike exposed a name collision with Tailwind's ring utility. Scope screenshots to Clock in either Hyprland or a test Wayland session.
