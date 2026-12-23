"""Loopback-only control panel; all trust checks run in the Python backend."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
from .runtime import Harness, SCENARIOS, evaluate

class Handler(BaseHTTPRequestHandler):
    def reply(self, payload, status=200, kind="application/json"):
        body = json.dumps(payload).encode() if kind == "application/json" else payload
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            return self.reply(Path(__file__).with_name("dashboard.html").read_bytes(), kind="text/html; charset=utf-8")
        if self.path == "/api/scenarios":
            return self.reply([{"key": k, "name": v.name, "description": v.description,
                                "expected": v.expected} for k, v in SCENARIOS.items()])
        return self.reply({"error": "Not found"}, 404)

    def do_POST(self):
        # Another origin cannot set this custom header without CORS approval.
        # This is a local demo, not a multi-user authentication boundary.
        if self.headers.get("X-AgentInfra-Demo") != "local":
            return self.reply({"error": "Local demo header required"}, 403)
        origin = self.headers.get("Origin")
        if origin and origin != f"http://127.0.0.1:{self.server.server_port}":
            return self.reply({"error": "Unexpected origin"}, 403)
        if self.path == "/api/eval":
            return self.reply(evaluate())
        if self.path == "/api/run":
            try:
                n = int(self.headers.get("Content-Length", "0"))
                if not 0 < n <= 4096:
                    raise ValueError("Invalid body length")
                data = json.loads(self.rfile.read(n))
                scenario = SCENARIOS[data["scenario"]]
            except (ValueError, KeyError, TypeError):
                return self.reply({"error": "Unknown or invalid scenario"}, 400)
            return self.reply(Harness().run(scenario))
        return self.reply({"error": "Not found"}, 404)

def serve(port=8765):
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        print(f"AgentInfra running at http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
