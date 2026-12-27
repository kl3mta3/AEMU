import base64
import os
import re
import sys

import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

LINUX = """sudo apt-get update >/dev/null 2>&1 || true
sudo apt-get install -y x11-apps >/dev/null 2>&1 || true
xclock -update 1 -geometry 520x520+60+60 >/dev/null 2>&1 &
xclock -digital -update 1 -geometry 520x90+640+60 >/dev/null 2>&1 &
xeyes -geometry 400x260+640+220 >/dev/null 2>&1 &
for I in $(seq 1 22); do echo "AEMU Linux test, step $I of 22"; sleep 5; done
"""

WINDOWS = """cat > "$RUNNER_TEMP/aemu-count.ps1" <<'PS'
$Host.UI.RawUI.WindowTitle = 'AEMU Windows test'
1..110 | ForEach-Object { Write-Host ("AEMU Windows test  " + $_ + " of 110   " + (Get-Date -Format T)); Start-Sleep -Seconds 1 }
PS
powershell -NoProfile -Command "Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',\\"$(cygpath -w "$RUNNER_TEMP/aemu-count.ps1")\\""
powershell -NoProfile -Command "Start-Process notepad" || true
for I in $(seq 1 22); do echo "AEMU Windows test, step $I of 22"; sleep 5; done
"""

MAC = """open -a Clock || true
sleep 5
open -a Calculator || true
for I in $(seq 1 21); do echo "AEMU macOS test, step $I of 21"; sleep 5; done
"""

IOS = """APPS="com.apple.mobilesafari com.apple.Preferences com.apple.Maps com.apple.mobilecal com.apple.reminders com.apple.mobileslideshow"
for ROUND in 1; do
  for APP in $APPS; do
    echo "AEMU iOS test: opening $APP"
    xcrun simctl launch "$AEMU_UDID" "$APP" >/dev/null 2>&1 || true
    sleep 6
  done
done
"""

ANDROID = """for ROUND in 1 2 3 4 5; do
  echo "AEMU Android test, round $ROUND of 5"
  adb shell am start -a android.settings.SETTINGS >/dev/null 2>&1 || true
  sleep 5
  adb shell input swipe 500 1500 500 500 300 || true
  sleep 4
  adb shell input swipe 500 500 500 1500 300 || true
  sleep 4
  adb shell input keyevent 3 || true
  sleep 4
  adb shell am start -a android.intent.action.SHOW_ALARMS >/dev/null 2>&1 || true
  sleep 5
done
"""

TESTS = [
    ("aemu-test-linux.yml", "AEMU test: Linux", "desktop", {"family": "desktop", "runner": "ubuntu-latest", "label": "test Linux", "os": "", "device": "", "api": "35"}, LINUX),
    ("aemu-test-windows.yml", "AEMU test: Windows", "desktop", {"family": "desktop", "runner": "windows-latest", "label": "test Windows", "os": "", "device": "", "api": "35"}, WINDOWS),
    ("aemu-test-macos.yml", "AEMU test: macOS", "desktop", {"family": "desktop", "runner": "macos-latest", "label": "test macOS", "os": "", "device": "", "api": "35"}, MAC),
    ("aemu-test-ios.yml", "AEMU test: iOS", "apple", {"family": "apple", "runner": "macos-latest", "label": "test iOS", "os": "iOS", "device": "", "api": "35"}, IOS),
    ("aemu-test-android.yml", "AEMU test: Android", "android", {"family": "android", "runner": "ubuntu-latest", "label": "test Android", "os": "", "device": "pixel_6", "api": "34"}, ANDROID),
]


class Text(str):
    pass


def literal(dumper, value):
    return dumper.represent_scalar("tag:yaml.org,2002:str", str(value), style="|")


yaml.add_representer(Text, literal, Dumper=yaml.SafeDumper)


def mark(node):
    if isinstance(node, dict):
        return {key: mark(value) for key, value in node.items()}
    if isinstance(node, list):
        return [mark(value) for value in node]
    if isinstance(node, str) and "\n" in node:
        return Text("\n".join(line.rstrip() for line in node.split("\n")))
    return node


def build(out):
    source = open(os.path.join(ROOT, "workflows", "aemu-session.yml"), encoding="utf-8").read()
    script = open(os.path.join(ROOT, "workflows", "aemu_stream.py"), encoding="utf-8").read()
    body = "".join(("    " + line if line.strip() else "") + "\n" for line in script.splitlines())
    doc = yaml.safe_load(source.replace("__AEMU_STREAM_PY__\n", body))
    trigger = doc.pop(True)
    os.makedirs(out, exist_ok=True)
    for file, name, job, fixed, demo in TESTS:
        fixed = dict(fixed, mode="stream", script_kind="sh", script_b64=base64.b64encode(demo.encode()).decode())
        inputs = {key: dict(value) for key, value in trigger["workflow_dispatch"]["inputs"].items() if key in ("minutes", "session", "offer", "fps", "quality", "shots", "record")}
        inputs["minutes"]["default"] = "2"
        inputs["minutes"]["description"] = "Minutes to keep the session open"
        made = {"name": name, "run-name": name, "on": {"workflow_dispatch": {"inputs": inputs}}, "permissions": doc["permissions"], "env": doc["env"], "jobs": {"session": dict(doc["jobs"][job], name=name)}}
        text = yaml.safe_dump(mark(made), sort_keys=False, width=100000, allow_unicode=True)
        text = re.sub(r"inputs\.(%s)\b" % "|".join(fixed), lambda match: "'%s'" % fixed[match.group(1)], text)
        check = yaml.safe_load(text)
        assert check["env"]["AEMU_STREAM_PY"].strip() == script.strip(), file
        assert "inputs.family" not in text and "inputs.script_b64" not in text
        open(os.path.join(out, file), "w", encoding="utf-8", newline="\n").write(text)
        print(file, len(text))


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "workflows"))
