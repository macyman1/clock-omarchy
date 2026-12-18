"""Update two marked blocks and roll back both if Hyprland rejects either."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

BEGIN = "-- BEGIN omarchy-clock\n"
END = "-- END omarchy-clock\n"


def edit(original, body):
    if BEGIN in original or END in original:
        if original.count(BEGIN) != 1 or original.count(END) != 1:
            raise ValueError("Incomplete or duplicate Clock config block")
        before, remainder = original.split(BEGIN)
        _, after = remainder.split(END)
        if not body:
            return before.removesuffix("\n") + after
        return before + BEGIN + body + END + after
    if not body:
        return original
    return original + "\n" + BEGIN + body + END


def replace(target, text):
    with tempfile.NamedTemporaryFile(dir=target.parent, mode="w", delete=False) as stream:
        stream.write(text)
        temp = Path(stream.name)
    try:
        shutil.copymode(target, temp)
        subprocess.run(["luac", "-p", temp], check=True)
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)


def hypr(*args):
    return subprocess.check_output(["hyprctl", *args], text=True).strip()


def reload_config():
    hypr("reload")
    errors = hypr("configerrors")
    if errors:
        raise RuntimeError(errors)


def main():
    action, conf, backup = sys.argv[1:]
    path = Path(conf) / "hypr"
    if hypr("configerrors"):
        raise SystemExit("Existing Hyprland errors. Check hyprctl configerrors before installing.")
    if action == "install":
        managed = BEGIN in (path / "bindings.lua").read_text()
        for item in json.loads(hypr("-j", "binds")):
            if item["modmask"] != 72 or item["key"].lower() != "c":
                continue
            # Hyprland reports a numeric callback ID for Lua dispatchers.
            if not managed or item["description"] != "Clock":
                raise SystemExit("Super+Alt+C is already assigned. No shortcut was overwritten.")

    edits = {}
    for file, block in [("bindings", "binding"), ("hyprland", "window")]:
        target = (path / f"{file}.lua").resolve(strict=True)
        old = target.read_text()
        body = Path(f"share/{block}.lua").read_text() if action == "install" else ""
        new = edit(old, body)
        if old != new:
            edits[target] = old, new

    if not edits:
        return
    for target in edits:
        shutil.copy2(target, Path(backup) / target.name)
    changed = {}
    try:
        for target, (old, new) in edits.items():
            if target.read_text() != old:
                raise RuntimeError(f"{target} changed during install")
            replace(target, new)
            changed[target] = old
        reload_config()
    except BaseException:
        for target, old in changed.items():
            replace(target, old)
        reload_config()
        raise


if __name__ == "__main__":
    main()
