# Clock for Omarchy

Open **Clock** in the launcher or press **Super+Alt+C**. Closing the window keeps the alarm and timer service running. The desktop analog face appears in the upper-right corner behind your windows. To hide it, run `systemctl --user disable --now omarchy-clock-widget.service`. To restore it, use `enable --now` in the same command.

Use **1–4** to switch tabs, **A** to switch faces, **F** for StandBy, **Space** for start or pause, **L** for a lap, **R** for reset, and **N** to add an alarm or timer. Escape dismisses the current sheet, StandBy or ringing alert. **Ctrl+Q** closes the window.

Run `./install.sh` to build and install in your account. Run `./install.sh --uninstall` to remove the application and desktop integration while keeping your data. The installer targets the Lua configuration in Omarchy. The packaged application works offline.

Run `npm run dev` for the development build. **Ctrl+Shift+F** shows frame timing. Use `cargo test --manifest-path src-tauri/Cargo.toml` for the engine tests. See [engineering decisions and measurements](DECISIONS.md) and [screenshots](docs/captures).
