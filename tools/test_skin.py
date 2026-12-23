import argparse
import os
import re
import shutil
import subprocess
import sys
import time

TOOLS = r"C:\OpenCode\mp-tools"
sys.path.insert(0, TOOLS)
import audit_runner as ar

ap = argparse.ArgumentParser()
ap.add_argument("--arch", choices=["x64", "x86"], required=True)
ap.add_argument("--theme", default="Horus Vision")
ap.add_argument("--wait", type=int, default=45)
args = ap.parse_args()

root = rf"C:\OpenCode\runtime-test-{args.arch}"
cfg = os.path.join(root, "data", "MediaPortal.xml")
skin = os.path.join(root, "data", "skin", "Reflex")
ss = os.path.join(skin, "SkinSettings.xml")
exe = os.path.join(root, "MediaPortal.exe")
log = os.path.join(root, "data", "log", "MediaPortal.log")
out_dir = r"C:\OpenCode\Reflex\evidence"
os.makedirs(out_dir, exist_ok=True)
shot = os.path.join(out_dir, f"{args.arch}-Reflex-{args.theme.replace(' ', '_')}.png")

shutil.copyfile(cfg, cfg + ".audit_bak")
shutil.copyfile(ss, ss + ".audit_bak")
try:
    s = open(cfg, encoding="utf-8-sig").read()
    s = re.sub(r'(<section name="skin">\s*<entry name="name">)[^<]*(</entry>)', r'\g<1>Reflex\g<2>', s, count=1, flags=re.S)
    open(cfg, "w", encoding="utf-8").write(s)
    t = open(ss, encoding="utf-8-sig").read()
    t = re.sub(r'(<section name="theme">\s*<entry name="name">)[^<]*(</entry>)', r'\g<1>' + args.theme + r'\g<2>', t, count=1, flags=re.S)
    open(ss, "w", encoding="utf-8").write(t)
    if os.path.exists(log):
        os.remove(log)
    subprocess.run(["taskkill", "/F", "/IM", "MediaPortal.exe"], capture_output=True)
    time.sleep(1.5)
    subprocess.Popen([exe, "/windowed"], cwd=root)
    time.sleep(args.wait)
    cap = subprocess.run([sys.executable, os.path.join(TOOLS, "capture_window.py"), "MediaPortal", shot], capture_output=True, text=True, errors="replace", timeout=75)
    time.sleep(1)
    subprocess.run(["taskkill", "/F", "/IM", "MediaPortal.exe"], capture_output=True)
    time.sleep(1)
finally:
    shutil.copyfile(cfg + ".audit_bak", cfg)
    shutil.copyfile(ss + ".audit_bak", ss)
    os.remove(cfg + ".audit_bak")
    os.remove(ss + ".audit_bak")

txt = open(log, encoding="utf-8", errors="replace").read() if os.path.exists(log) else ""
skin_line = next((l.strip() for l in txt.splitlines() if "Main: Skin is " in l), "")
errors = [l[:200] for l in txt.splitlines() if ar.relevant_error(l)]
missing = [l[:200] for l in txt.splitlines() if "SKIN: Missing" in l or "Could not find" in l]
print("SHOT", shot, os.path.getsize(shot) if os.path.exists(shot) else 0, "rc", cap.returncode)
print("SKIN", skin_line)
print("ERRORS", len(errors), "MISSING", len(missing), "LOG_LINES", len(txt.splitlines()))
for l in errors[:8]: print("ERR", l)
for l in missing[:8]: print("MISS", l)
