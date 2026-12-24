#!/usr/bin/env python3
"""Fetch 511.org SF Muni StopMonitoring JSON for one stop code.

Usage: fetch_511.py <stopCode>
The API key is read from /config/secrets.yaml (key: api_511_key) so it never
appears in YAML/command lines. Prints "{}" on any error (sensor -> -1).
"""
import gzip
import re
import sys
import urllib.parse
import urllib.request

def api_key():
    with open("/config/secrets.yaml", encoding="utf-8") as f:
        m = re.search(r'^api_511_key:\s*"?([^"\s#]+)"?', f.read(), re.M)
    return m.group(1) if m else ""

def main():
    if len(sys.argv) < 2 or not sys.argv[1].isdigit():
        print("{}")
        return
    q = urllib.parse.urlencode({"api_key": api_key(), "agency": "SF",
                                "stopCode": sys.argv[1], "format": "json"})
    req = urllib.request.Request(f"https://api.511.org/transit/StopMonitoring?{q}",
                                 headers={"Accept-Encoding": "gzip"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            data = r.read()
            if r.info().get("Content-Encoding") == "gzip":
                data = gzip.decompress(data)
        print(data.decode("utf-8-sig"))
    except Exception:  # noqa: BLE001 - sensor treats {} as "no data"
        print("{}")

if __name__ == "__main__":
    main()
