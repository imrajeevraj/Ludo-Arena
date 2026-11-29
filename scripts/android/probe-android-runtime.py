"""Measure Activity recreation, background CPU and TalkBack on the dedicated Android AVD."""
import json
import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sdk = os.getenv("ANDROID_HOME") or os.getenv("ANDROID_SDK_ROOT") or str(Path(os.environ["LOCALAPPDATA"]) / "Android/Sdk")
adb = [str(Path(sdk) / "platform-tools" / ("adb.exe" if os.name == "nt" else "adb")), "-s", os.getenv("ANDROID_SERIAL", "emulator-5554")]
pkg = "com.smvmsoftware.ludoarena"
activity = pkg + "/.MainActivity"
output = root / "audit/phase-06/evidence"
def run(*args):
    return subprocess.check_output([*adb, *args], encoding="utf-8", timeout=40).strip()
def sh(*args):
    return run("shell", *args)
def setting(scope, name, value):
    if value == "null":
        sh("settings", "delete", scope, name)
    else:
        sh("settings", "put", scope, name, value)
def shot(name):
    (output / "screenshots" / name).write_bytes(subprocess.check_output([*adb, "exec-out", "screencap", "-p"], timeout=15))
def save(name, value):
    (output / name).write_text(json.dumps(value, indent=2) + "\n", encoding="utf8")
def ticks(pid):
    stat = sh("run-as", pkg, "cat", "/proc/" + pid + "/stat")
    fields = stat.rsplit(")", 1)[1].split()
    return int(fields[11]) + int(fields[12])
if not adb[-1].startswith("emulator-") or run("emu", "avd", "name").splitlines()[0].strip() != "LudoArena_API36_Phone":
    raise SystemExit("Expected the dedicated Ludo Arena emulator")

apk = root / "dist/android-artifacts/LudoArena-1.0.0-beta.1-debug.apk"
# The named AVD is disposable. Begin with an offline first launch.
network = sh("settings", "get", "global", "airplane_mode_on")
try:
    sh("cmd", "connectivity", "airplane-mode", "enable")
    if sh("pm", "list", "packages", pkg):
        run("uninstall", pkg)
    run("install", str(apk))
    sh("input", "keyevent", "KEYCODE_HOME")
    sh("input", "swipe", "520", "1950", "520", "450", "320")
    time.sleep(1)
    sh("uiautomator", "dump", "/data/local/tmp/ludo-drawer.xml")
    if "Ludo Arena" in sh("cat", "/data/local/tmp/ludo-drawer.xml"):
        shot("09-launcher.png")
    sh("am", "start", "-n", activity)
    shot("10-first-launch-frame.png")
    time.sleep(4)
    sh("uiautomator", "dump", "/data/local/tmp/ludo-first-ui.xml")
    first = sh("cat", "/data/local/tmp/ludo-first-ui.xml")
    save("emulator/offline-first-launch.json", {
        "airplaneMode": sh("settings", "get", "global", "airplane_mode_on"),
        "appNodes": sum(n.get("package")==pkg for n in ET.fromstring(first).iter("node")),
        "homeLabelPresent": "Ludo Arena" in first or "LUDO ARENA" in first,
    })
finally:
    sh("cmd", "connectivity", "airplane-mode", "enable" if network=="1" else "disable")
pid = sh("pidof", pkg)
sh("input", "keyevent", "KEYCODE_HOME")
time.sleep(2)
before = ticks(pid)
started = time.monotonic()
time.sleep(8)
after = ticks(pid)
save("performance/background-cpu.json", dict(pid=pid, elapsedSeconds=time.monotonic()-started, processCpuTicks=after-before, ticksPerSecond=int(sh("getconf", "CLK_TCK"))))
sh("am", "start", "-W", "-n", activity)
time.sleep(1)
finish = sh("settings", "get", "global", "always_finish_activities")
try:
    setting("global", "always_finish_activities", "1")
    sh("input", "keyevent", "KEYCODE_HOME")
    time.sleep(2)
    old_pid = sh("pidof", pkg)
    launch = sh("am", "start", "-W", "-n", activity)
    save("performance/recreated-activity.json", {"beforePid": old_pid, "afterPid": sh("pidof", pkg), "amStart": launch})
finally:
    setting("global", "always_finish_activities", finish)

services = sh("settings", "get", "secure", "enabled_accessibility_services")
enabled = sh("settings", "get", "secure", "accessibility_enabled")
talkback = "com.google.android.marvin.talkback/com.google.android.marvin.talkback.TalkBackService"
try:
    setting("secure", "enabled_accessibility_services", talkback if services == "null" or not services else services + ":" + talkback)
    setting("secure", "accessibility_enabled", "1")
    time.sleep(4)
    sh("am", "start", "-W", "-n", activity)
    time.sleep(2)
    sh("input", "keyevent", "KEYCODE_TAB")
    time.sleep(1)
    raw = sh("dumpsys", "accessibility")
    (output / "accessibility/talkback-service.txt").write_text("\n".join(line for line in raw.splitlines() if "TalkBack" in line or "Bound services" in line), encoding="utf8")
    sh("uiautomator", "dump", "/data/local/tmp/ludo-phase06-ui.xml")
    xml = sh("cat", "/data/local/tmp/ludo-phase06-ui.xml")
    (output / "accessibility/talkback-ui.xml").write_text(xml, encoding="utf8")
    nodes = [e for e in ET.fromstring(xml).iter("node") if e.get("package") == pkg]
    shot("08-talkback-emulator.png")
    save("accessibility/talkback-session.json", dict(serviceConfigured=talkback in sh("settings","get","secure","enabled_accessibility_services"), appNodeCount=len(nodes), focusedLabels=[(n.get("text") or n.get("content-desc")) for n in nodes if n.get("focused")=="true"], accessibleLabels=[n.get("text") or n.get("content-desc") for n in nodes if n.get("text") or n.get("content-desc")], speechIntelligibility="Unmeasured"))
finally:
    setting("secure", "enabled_accessibility_services", services)
    setting("secure", "accessibility_enabled", enabled)
