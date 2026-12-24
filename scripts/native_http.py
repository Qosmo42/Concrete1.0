# SPDX-License-Identifier: AGPL-3.0-only
"""Bridge the isolated Tabby ASGI application to the in-process native loopback transport."""

from pathlib import Path
import asyncio
import sys
import traceback

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "native"))
import glimmer_http


async def run(app, host, port):
    from common import signals

    assert host == "127.0.0.1"
    loop = asyncio.get_running_loop()
    tasks = set()
    from common.video_state import disconnected

    async def handle(pipe, method, path, headers, body, remote_port):
        scope = dict(
            type="http",
            http_version="1.1",
            scheme="http",
            method=method,
            path=path,
            raw_path=path.encode(),
            root_path="",
            query_string=b"",
            client=("127.0.0.1", remote_port),
            server=(host, port),
            asgi=dict(version="3.0", spec_version="2.3"),
            headers=[(k.lower(), v) for k, v in headers],
            state={},
        )
        first = True

        async def receive():
            nonlocal first, body
            if first:
                first = False
                data, body = body, b""
                return dict(type="http.request", body=data, more_body=False)
            while not pipe.closed and not signals.SHUTTING_DOWN:
                await asyncio.sleep(0.035)
            return dict(type="http.disconnect")

        async def send(msg):
            if pipe.closed:
                return
            if msg["type"] == "http.response.start":
                mime = dict(msg.get("headers", [])).get(b"content-type", b"application/json")
                pipe.start(msg["status"], mime.decode("ascii"))
            elif msg["type"] == "http.response.body":
                while not pipe.write(bytes(msg.get("body", b""))):
                    await asyncio.sleep(0.002)
                if not msg.get("more_body"):
                    pipe.finish()

        try:
            disconnected.set(lambda: pipe.closed)
            await app(scope, receive, send)
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            print("HTTP handler error", type(exc).__name__, flush=True)
            traceback.print_exc()
        finally:
            pipe.finish()

    def submit(*args):
        task = loop.create_task(handle(*args))
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    def callback(*args):
        loop.call_soon_threadsafe(submit, *args)

    server = glimmer_http.Listener(callback)
    signals.SERVER_SERVING = True
    async with app.router.lifespan_context(app):
        listener = loop.run_in_executor(None, server.serve, port)
        try:
            while not server.running() and not listener.done():
                await asyncio.sleep(0.01)
            if listener.done():
                raise RuntimeError("Native listener did not start")
            print(f"Serving OAI API via C++ transport http://127.0.0.1:{port}/v1", flush=True)
            while not signals.SHUTTING_DOWN and not listener.done():
                await asyncio.sleep(0.08)
        finally:
            server.stop()
            await listener
            if tasks:
                for task in list(tasks):
                    task.cancel()
                await asyncio.gather(*list(tasks), return_exceptions=True)
            print("C++ listener stopped", flush=True)
