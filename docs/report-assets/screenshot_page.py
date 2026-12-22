"""Full-page PNG of a local page once it has rendered (Streamlit draws after load, so plain --screenshot is empty).

Usage: python -I screenshot_page.py URL OUT.png [WAIT_SECONDS] [WIDTH]
Drives headless Edge through its DevTools protocol on 127.0.0.1 (the websockets package is installed with Streamlit).
"""
import asyncio
import base64
import json
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from websockets.asyncio.client import connect

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
PORT = 9333


async def shoot(url, out, wait, width):
    ws_url = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list").read())
    ws_url = next(x["webSocketDebuggerUrl"] for x in ws_url if x["type"] == "page")
    async with connect(ws_url, max_size=200 * 1024 * 1024) as ws:
        await asyncio.wait_for(_shoot(ws, url, out, wait, width), 60 + wait)


async def _shoot(ws, url, out, wait, width):
    n = 0

    async def call(method, **params):
        nonlocal n
        print(method, file=sys.stderr, flush=True)
        n += 1
        await ws.send(json.dumps({"id": n, "method": method, "params": params}))
        while True:
            msg = json.loads(await ws.recv())
            if msg.get("id") == n:
                return msg.get("result", {})

    await call("Emulation.setDeviceMetricsOverride", width=width, height=1000, deviceScaleFactor=1, mobile=False)
    await call("Page.navigate", url=url)
    await asyncio.sleep(wait)
    # Streamlit scrolls inside its own container: size the window to the content height, then capture.
    h = (await call("Runtime.evaluate", returnByValue=True, expression=
         "(document.querySelector('[data-testid=stMainBlockContainer]') || document.body).scrollHeight + 120"))["result"]["value"]
    await call("Emulation.setDeviceMetricsOverride", width=width, height=min(int(h) + 40, 8000), deviceScaleFactor=1,
               mobile=False)
    await asyncio.sleep(2)
    png = await call("Page.captureScreenshot", format="png")
    Path(out).write_bytes(base64.b64decode(png["data"]))


def main():
    url, out = sys.argv[1], sys.argv[2]
    wait = float(sys.argv[3]) if len(sys.argv) > 3 else 8
    width = int(sys.argv[4]) if len(sys.argv) > 4 else 1500
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        edge = subprocess.Popen([EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                                 f"--remote-debugging-port={PORT}", "--remote-debugging-address=127.0.0.1",
                                 f"--user-data-dir={profile}", "about:blank"],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(50):
                try:
                    urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version", timeout=1)
                    break
                except OSError:
                    asyncio.run(asyncio.sleep(0.2))
            asyncio.run(shoot(url, out, wait, width))
        finally:
            edge.terminate()
            edge.wait(10)
    print(out)


if __name__ == "__main__":
    main()
