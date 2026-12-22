"""Local demonstration of the replay endpoint contract. No API key or real bookings."""

import json
from http.server import BaseHTTPRequestHandler, HTTPServer

from bolidiff.adapters import booking


class Sandbox(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/replay":
            return self.send_error(404)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 65536:
                return self.send_error(400)
            transcript = json.loads(self.rfile.read(length))["transcript"]
            if not isinstance(transcript, str):
                return self.send_error(400)
        except (ValueError, TypeError, KeyError):
            return self.send_error(400)
        # Replace this line with a fresh, isolated session and return its observed state.
        state = booking(transcript)
        body = json.dumps({"state": state}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    with HTTPServer(("127.0.0.1", 8765), Sandbox) as server:
        print("Listening at http://127.0.0.1:8765/replay", flush=True)
        server.serve_forever()
