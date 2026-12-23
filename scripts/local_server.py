"""Loopback only. Source bytes are handled by /objects, outside the API event."""

import os, sys, json, threading, time, logging, shutil, mimetypes
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlsplit
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE / "backend"))
os.environ["DG_LOCAL"] = "1"
from shared import auth, transfer, queues
from shared.s3_store import Store, encode
from shared.config import Problem, uid, PART
from lambdas.api_handler.handler import lambda_handler


def deliver(channel, msg):
    from lambdas.file_coordinator.handler import lambda_handler as main
    from lambdas.email_notifier.handler import lambda_handler as email
    from lambdas.data_processor.handler import lambda_handler as chunk

    fn = {"MAIN": main, "EMAIL": email, "CHUNK": chunk}[channel]
    for count in range(1, 4):
        record = dict(
            messageId=uid(),
            eventSource="aws:sqs",
            body=json.dumps(msg),
            attributes={"ApproximateReceiveCount": str(count)},
        )
        if not fn({"Records": [record]}, None)["batchItemFailures"]:
            return
        time.sleep(0.1 * count)
    Store().immutable("temporary/dlq/" + uid() + ".json", encode(msg))


def consume():
    while True:
        try:
            deliver(*queues.LOCAL.get())
        except Exception as e:
            logging.error(type(e).__name__)
        finally:
            queues.LOCAL.task_done()


def resume():
    s = Store()
    for p in (s.base / "app/datasets").glob("*/*/runs/*/run_manifest.json"):
        m = json.loads(p.read_bytes())
        if m["status"] in ("QUEUED", "PROFILING", "PROCESSING", "AGGREGATING"):
            ch = "MAIN"
        elif m["status"] in ("COMPLETED", "COMPLETED_WITH_WARNINGS", "FAILED") and m.get(
            "notification_status"
        ) in ("PENDING", "QUEUED"):
            ch = "EMAIL"
        else:
            continue
        queues.send(ch, m["user_id"], m["dataset_id"], m["run_id"])


class HTTP(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, code, body=b"", headers=None):
        self.send_response(code)
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def execute(self):
        target = urlsplit(self.path)
        path = target.path
        if self.headers.get("Host") not in (
            f"localhost:{self.server.server_port}",
            f"127.0.0.1:{self.server.server_port}",
        ):
            return self.reply(403)
        size = int(self.headers.get("Content-Length", 0))
        if size < 0 or size > PART:
            return self.reply(413)
        if path.startswith("/objects/"):
            p = transfer.decode(path[9:], self.command)
            if self.command == "PUT":
                return self.reply(
                    200, headers={"ETag": transfer.put_local(Store(), p, self.rfile.read(size))}
                )
            file = Store().base / p["key"]
            if not file.is_file():
                return self.reply(404)
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", f'attachment; filename="{file.name}"')
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(file.stat().st_size))
            self.end_headers()
            with file.open("rb") as f:
                shutil.copyfileobj(f, self.wfile)
            return
        if path == "/health" or path.startswith("/api/"):
            if size > 256000:
                return self.reply(413)
            event = dict(
                version="2.0",
                rawPath=path,
                rawQueryString=target.query,
                headers=dict(self.headers.items()),
                body=self.rfile.read(size).decode(),
                isBase64Encoded=False,
                requestContext={
                    "http": {"sourceIp": self.client_address[0], "method": self.command, "path": path}
                },
            )
            res = lambda_handler(event, None)
            return self.reply(res["statusCode"], res["body"].encode(), res["headers"])
        dist = BASE / "frontend/dist"
        file = (dist / path.lstrip("/")).resolve()
        if not file.is_relative_to(dist.resolve()):
            return self.reply(404)
        if not file.is_file():
            file = dist / "index.html"
        return self.reply(
            200,
            file.read_bytes(),
            {
                "Content-Type": {".js": "application/javascript", ".css": "text/css"}.get(
                    file.suffix, mimetypes.guess_type(str(file))[0] or "application/octet-stream"
                )
            },
        )

    def handle_request(self):
        try:
            self.execute()
        except Problem as e:
            self.reply(e.code)
        except (ConnectionError, BrokenPipeError):
            pass
        except Exception:
            self.reply(400)

    do_GET = do_POST = do_OPTIONS = do_PATCH = do_PUT = do_DELETE = handle_request


if __name__ == "__main__":
    auth.init_local()
    server = ThreadingHTTPServer(("127.0.0.1", int(os.getenv("DG_PORT", "8000"))), HTTP)
    threading.Thread(target=consume, daemon=True).start()
    resume()
    url = f"http://127.0.0.1:{server.server_port}"
    print("DataGuard AI | LOCAL simulation | " + url, flush=True)
    if "--open" in sys.argv:
        import webbrowser

        webbrowser.open(url)
    server.serve_forever()
