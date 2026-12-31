"""Windows launcher for the bundled, local-only edition of Snapthyr."""

import argparse
import http.client
import json
import logging
import os
import secrets
import time
import webbrowser
from pathlib import Path

from waitress import create_server

from snapthyr.__main__ import single_agent
from snapthyr.config import Config
from snapthyr.runtime import Runtime
from snapthyr.web import create_app


def show(port, browser):
    url = f"http://127.0.0.1:{port}/"
    print("Open Snapthyr at", url, flush=True)
    if browser:
        try:
            webbrowser.open_new_tab(url)
        except (OSError, webbrowser.Error):
            print("If the browser did not open, paste the address above into it.")


def reopen(info, browser):
    """When launched again, return to the running copy for this user."""
    for _ in range(10):
        try:
            port, token = json.loads(info.read_text(encoding="utf-8"))
            conn = http.client.HTTPConnection("127.0.0.1", int(port), timeout=1)
            try:
                conn.request("GET", "/")
                if conn.getresponse().getheader("X-SNAPTHYR-Instance") == token:
                    show(port, browser)
                    return True
            finally:
                conn.close()
        except (OSError, ValueError, http.client.HTTPException):
            pass
        time.sleep(0.3)
    return False


def serve(home, info, browser):
    rt = Runtime(Config.load(home))
    app = create_app(rt)
    token = secrets.token_hex(16)

    @app.after_request
    def mark(response):
        response.headers["X-SNAPTHYR-Instance"] = token
        return response

    try:
        server = create_server(
            app, host="127.0.0.1", port=0, threads=6, max_request_body_size=257 * 1024**2
        )
        port = int(server.effective_port)
        info.write_text(json.dumps([port, token]), encoding="utf-8")
        print("Keep this window open. Press Ctrl+C here to stop Snapthyr.\n", flush=True)
        show(port, browser)
        server.run()
    finally:
        app.stop_event.set()
        app.worker.pool.shutdown(wait=True)
        rt.close()


def main():
    parser = argparse.ArgumentParser(description="Open Snapthyr or unlock a recovery kit offline.")
    parser.add_argument("--no-browser", action="store_true", help="Print the address only")
    parser.add_argument("--home", type=Path, help="Use a separate workspace directory")
    parser.add_argument("--unlock", type=Path, help="Open a Snapthyr .zip.age kit offline")
    parser.add_argument("--key", type=Path, help="Matching age identity file")
    parser.add_argument("--output", type=Path, help="New destination ZIP")
    args = parser.parse_args()
    if args.unlock:
        from snapthyr.recovery import MAX_KIT, unlock

        if not args.key or not args.output:
            parser.error("Specify --key and --output")
        if args.unlock.stat().st_size > MAX_KIT + 1024**2 or args.key.stat().st_size > 4096:
            parser.error("Input too large")
        content = unlock(args.unlock.read_bytes(), args.key.read_text("utf8"))
        with args.output.open("xb") as archive:
            archive.write(content)
        print("Recovered ZIP", args.output)
        return
    base = Path(os.environ.get("LOCALAPPDATA", Path.home()))
    home = (args.home or base / "Snapthyr" / "Windows").resolve()
    info = home / "instance.json"
    print("Snapthyr   |   Cloud backup and disaster recovery\n", flush=True)
    try:
        with single_agent(home):
            serve(home, info, not args.no_browser)
    except RuntimeError as exc:
        if not isinstance(exc.__cause__, OSError) or not reopen(info, not args.no_browser):
            raise


if __name__ == "__main__":
    logging.basicConfig(level=logging.ERROR)
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Exception:
        logging.exception("Unable to start Snapthyr")
        if os.isatty(0):
            input("Press Enter to close this window.")
        raise SystemExit(1)
