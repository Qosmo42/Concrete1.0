"""Session-local browser UI. Only explicitly uploaded documents enter the workspace."""

import contextlib
import json
import secrets
import shutil
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib import import_module
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from typing import cast

from .artifacts import output
from .conversion import convert
from .document import objects, plan
from .engine import format_doc
from .gateway import describe
from .manuscript import Index, changes
from .pages import audit
from .pdf_import import read_pdf, render_page
from .profile import Profile
from .publication import publish_manuscript
from .review import save
from .routes import ROUTES, capabilities
from .wordml import load_doc

ASSETS = Path(__file__).parent / "assets" / "studio"


class Workspace:
    def __init__(self, root):
        self.root = root
        self.files = {}

    def upload(self, ext, stream, size):
        if ext not in {".docx", ".md", ".tex", ".pdf", ".yaml", ".yml", ".json"}:
            raise ValueError("Unsupported document type")
        key = secrets.token_hex(16)
        source = self.root / (key + ext)
        if size <= 0:
            raise ValueError("Empty document. Add content before uploading.")
        with output(source, ext) as temp, temp.open("wb") as file:
            while size:
                part = stream.read(min(1 << 20, size))
                if not part:
                    raise ValueError("Upload interrupted")
                file.write(part)
                size -= len(part)
        self.files[key] = source
        return {"key": key}

    def run(self, action, data, work):
        if action == "engines":
            return capabilities()
        if action == "discard":
            existing = self.files.pop(data["key"], None)
            if existing:
                existing.unlink(missing_ok=True)
            return {}
        src = self.files[data["key"]]
        if action == "info":
            if src.suffix == ".pdf":
                return read_pdf(src)
            if src.suffix == ".docx":
                doc = load_doc(src)
                index = Index.build(src, doc)
                return dict(
                    objects=objects(doc),
                    blocks=index.rows,
                    revision=index.revision,
                    paragraph_styles=[style.name for style in doc.styles if style.type == 1],
                )
        if action == "page" and src.suffix == ".pdf":
            dest = work / "page.png"
            dest.write_bytes(render_page(src, int(data["page"])))
            return dest
        if action == "compare":
            baseline = self.files[data["earlier"]]
            if src.suffix not in (".md", ".docx") or src.suffix != baseline.suffix:
                raise ValueError("Select two versions of the same document type.")
            return changes(src, baseline, data.get("cursor", 0))
        if action == "revise":
            from .structure import CHANGES, restructure

            preview = data.get("preview", True)
            dest = work / "revised.docx"
            result = restructure(
                src, dest, CHANGES.validate_python(data["operations"]), data["revision"], preview=preview
            )
            return result if preview else dest
        if action == "sharing":
            from .word_review import sharing_inventory

            return sharing_inventory(src)
        if action == "word-compare":
            from .word_review import compare_word

            dest = work / "comparison.docx"
            compare_word(src, self.files[data["earlier"]], dest, data["author"])
            return dest
        if action == "word-resolve":
            from .word_review import resolve_word

            dest = work / "resolved.docx"
            preview = data.get("preview", True)
            result = resolve_word(
                src, dest, data["revision"], data["decision"], data["removeComments"], preview=preview
            )
            return result if preview else dest
        if action == "template-fields":
            from .templates import inventory

            return inventory(src)
        if action in {"template-fill", "template-merge"}:
            from .templates import FillValues, fill, merge, read_records

            preview = data.get("preview", True)
            if action == "template-fill":
                dest = work / "document.docx"
                result = fill(
                    src,
                    dest,
                    FillValues.validate_python(data["values"]),
                    data["revision"],
                    preview=preview,
                )
                return result if preview else dest
            dest = work / "documents"
            result = merge(
                src,
                dest,
                read_records(data["table"], data["format"]),
                data["revision"],
                preview=preview,
            )
            return result if preview else Path(shutil.make_archive(str(dest), "zip", dest))
        if action == "convert":
            mode = data["mode"]
            dest = work / ("result" + ROUTES[mode][1])
            convert(
                src,
                dest,
                mode,
                embed_source=data.get("embed", False),
                toc=data.get("toc", False),
                tex=data.get("tex", "xelatex"),
                from_section=data.get("from_section", 1),
                dpi=data.get("dpi", 200),
                language=data.get("language", "eng"),
            )
            return dest
        profile = (
            Profile.load(self.files[data["profile"]])
            if data.get("profile")
            else Profile.model_validate(data["rules"])
        )
        baseline = self.files[data["baseline"]] if data.get("baseline") else None
        if action in {"audit", "check"} and src.suffix == ".pdf":
            report = audit(src, profile, images=action == "audit", baseline=baseline)
            if action == "check":
                return report
            dest = work / "review.html"
            save(report, dest)
            return dest, report["status"]
        if action == "plan":
            return plan(src, profile)
        if action == "apply":
            if data["profile_revision"] != profile.revision:
                raise ValueError("Preview this profile first")
            dest = work / "formatted.docx"
            format_doc(src, profile, dest, expected=data["revision"])
            return dest
        if action == "publish":
            release = work / "release"
            receipt = publish_manuscript(
                src,
                profile,
                release,
                renderer=data["renderer"],
                baseline=baseline,
                screen=data.get("screen", False),
            )
            return Path(shutil.make_archive(str(work / "release"), "zip", release)), receipt["status"]
        raise ValueError("Unknown action for this input")


class Handler(BaseHTTPRequestHandler):
    # Do not leave an idle browser connection holding shutdown open.
    timeout = 60

    @property
    def studio(self):
        return cast("StudioServer", self.server)

    def log_message(self, format, *args):
        pass

    def respond(self, value, mime="application/json", status=200):
        audit = None
        if isinstance(value, tuple):
            value, audit = value
        if isinstance(value, dict):
            value = json.dumps(value, default=str).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        if audit:
            self.send_header("X-Review-Status", audit)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src blob: data:; base-uri 'none'; form-action 'none'",
        )
        self.send_header(
            "Content-Length", str(value.stat().st_size if isinstance(value, Path) else len(value))
        )
        self.end_headers()
        if isinstance(value, Path):
            with value.open("rb") as f:
                shutil.copyfileobj(f, self.wfile)
        else:
            self.wfile.write(value)

    def do_GET(self):
        assets = {
            "/": ("index.html", "text/html; charset=utf-8"),
            "/studio.js": ("studio.js", "text/javascript"),
            "/studio.css": ("studio.css", "text/css"),
        }
        if self.path not in assets or self.headers.get("Host") != self.studio.address:
            self.send_error(404)
            return
        name, mime = assets[self.path]
        self.respond(ASSETS / name, mime)

    def do_POST(self):
        if (
            self.headers.get("Host") != self.studio.address
            or self.headers.get("Origin") != "http://" + self.studio.address
            or self.headers.get("Authorization") != "Bearer " + self.studio.token
        ):
            self.send_error(403)
            return
        try:
            size = int(self.headers.get("Content-Length", "-1"))
            if size < 0 or self.headers.get("Transfer-Encoding"):
                raise ValueError("Expected a fixed content length")
            space = self.studio.space
            if self.path.startswith("/upload/"):
                self.respond(space.upload(self.path.removeprefix("/upload/"), self.rfile, size))
                return
            with TemporaryDirectory(dir=space.root) as temp:
                result = space.run(self.path[1:], json.loads(self.rfile.read(size)), Path(temp))
                self.respond(
                    result,
                    "application/octet-stream"
                    if isinstance(result, (Path, tuple))
                    else "application/json",
                )
        except (ConnectionError, BrokenPipeError):
            return
        except Exception as error:
            detail = describe(error, self.studio.space.root)
            self.respond({"error": detail["message"], "code": detail["code"]}, status=400)


class StudioServer(ThreadingHTTPServer):
    daemon_threads = False

    def __init__(self, folder):
        super().__init__(("127.0.0.1", 0), Handler)
        self.space = Workspace(folder)
        self.address = f"127.0.0.1:{self.server_port}"
        self.token = secrets.token_urlsafe()


def native_window(server, url):
    lib = import_module("pytauri_wheel.lib")
    config = {
        "build": {"frontendDist": url.split("#")[0]},
        "app": {
            "windows": [
                {
                    "title": "DocxFoundry Studio",
                    "width": 1360,
                    "height": 850,
                    "minWidth": 780,
                    "minHeight": 560,
                    "dragDropEnabled": False,
                    "url": url,
                }
            ]
        },
    }
    commands = import_module("pytauri").Commands()
    with import_module("anyio.from_thread").start_blocking_portal() as portal:
        app = lib.builder_factory().build(
            context=lib.context_factory(ASSETS.parent.resolve(), tauri_config=config),
            invoke_handler=commands.generate_handler(portal),
        )
        thread = Thread(target=server.serve_forever)
        thread.start()
        try:
            app.run_return()
        finally:
            server.shutdown()
            thread.join()


def launch(browser=True, native=False):
    if not (ASSETS / "studio.js").exists():
        raise RuntimeError("Build Studio with npm ci --prefix studio and npm run build --prefix studio")
    with TemporaryDirectory(prefix="docxfoundry-") as folder, StudioServer(Path(folder)) as server:
        url = f"http://{server.address}/#{server.token}"
        if native:
            return native_window(server, url)
        if sys.stdout:
            print(url, flush=True)
        if browser:
            webbrowser.open(url)
        with contextlib.suppress(KeyboardInterrupt):
            server.serve_forever()


def desktop():
    launch(native=sys.platform == "win32" and sys.version_info < (3, 14))
