"""Starts deepick-printer.py with the options from Home Assistant's page, and again 15 seconds after it ended."""
import json
import os
import subprocess
import time

with open("/data/options.json", encoding="utf-8") as f:
    options = json.load(f)
env = dict(os.environ, DEEPICK_PRINTER_URL=options.get("url") or "https://curator.deepick.eu",
           DEEPICK_PRINTER_KEY=options["key"].strip(), DEEPICK_PRINTER_DEVICE=options["device"])
while True:
    code = subprocess.call(["python3", "/deepick-printer.py"], env=env)
    print(f"deepick-printer ended with {code}, starting again in 15 s", flush=True)
    time.sleep(15)
