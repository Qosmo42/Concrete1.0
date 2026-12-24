#!/usr/bin/env python3
"""Does the newest version of the host program (valinet/nbt-aacp, branch main) still have what nbt-wireless holds on to?"""
import re, sys, urllib.request
BASE = "https://raw.githubusercontent.com/valinet/nbt-aacp/%s/"; TESTED = "be19f03d58da62f6528e1e372c041db5efacb4dc"


def get(path, version="main"):
    try:
        with urllib.request.urlopen(urllib.request.Request(BASE % version + path, headers={"User-Agent": "nbt-wireless-check"}), timeout=60) as r: return r.read().decode("utf-8", "replace")
    except OSError as e: print("  could not read %s (%s): %s" % (path, version, e)); return ""


def function(text, name):
    m = re.search(r"^static int %s\(.*?^}" % name, text, re.M | re.S); return m and m[0]


bad = 0
def look(what, good):
    global bad
    print("  %s %s" % ("ok   " if good else "GONE ", what)); bad += not good


boot = get("scripts/nbt-aa-boot.sh"); look("boot.sh starts cluster-trace.sh when trace-cluster exists", "$P/trace-cluster" in boot and "sh $P/cluster-trace.sh" in boot)
new, old = (get("src/android_auto/nbt_native_service.c", v) for v in ("main", TESTED))
look("the bridge board's USB ID 1d6b:0104", bool(re.search(r"USB_VENDOR_LINUX\s+0x1d6b", new, re.I) and re.search(r"BRIDGE_PRODUCT\s+0x0*104", new, re.I)))
look("find_phone() is the one the tests use", bool(function(old, "find_phone")) and function(new, "find_phone") == function(old, "find_phone"))
sys.exit(1 if bad else 0)
