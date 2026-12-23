from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from backend.service import dispatch, Conflict
import json, os
from pathlib import Path


class Request(BaseHTTPRequestHandler):
    def handle_call(self):
        try:
            if self.headers.get("Host") not in ("127.0.0.1:8787", "localhost:8787"):
                return self.send_error(403)
            if self.path == "/":
                raw = (
                    Path("dist/index.html")
                    .read_bytes()
                    .replace(b'window.SHAADI_API=""', b'window.SHAADI_API="/api"')
                )
                return self.reply(200, raw, "text/html; charset=utf-8")
            if not self.path.startswith("/api/") or self.command != "POST":
                return self.send_error(404)
            n = int(self.headers.get("Content-Length", 0))
            if n > 4500000 or self.headers.get_content_type() != "application/json":
                return self.send_error(400)
            self.reply(
                200, dispatch(self.path.split("/")[-1], json.loads(self.rfile.read(n)))
            )
        except PermissionError as e:
            self.reply(401, {"error": str(e)})
        except Conflict as e:
            self.reply(409, {"error": str(e)})
        except (ValueError, TypeError, KeyError, IndexError, AttributeError) as e:
            self.reply(400, {"error": str(e)})

    do_POST = do_GET = handle_call

    def reply(self, status, value, mime="application/json"):
        data = value if isinstance(value, bytes) else json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    print("Baithak · http://127.0.0.1:8787", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8787), Request).serve_forever()
