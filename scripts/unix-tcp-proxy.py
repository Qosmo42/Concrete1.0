#!/usr/bin/env python3
"""Zero-dependency Unix domain socket to TCP bidirectional proxy.

Used in 'warm' mode so UGOS infer_gateway_serv (which communicates with
llama-server over a Unix domain socket under /run/ugreen/llama-gw-socks/)
can talk transparently to an always-running Dockerized llama-server bound to
127.0.0.1:<port>.
"""

from __future__ import annotations

import argparse
import asyncio
import logging
import os
import signal
import sys
from pathlib import Path

LOG = logging.getLogger("unix-tcp-proxy")


async def pipe_stream(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
) -> None:
    try:
        while True:
            chunk = await reader.read(65536)
            if not chunk:
                break
            writer.write(chunk)
            await writer.drain()
    except (ConnectionResetError, BrokenPipeError, asyncio.CancelledError):
        pass
    finally:
        try:
            if writer.can_write_eof():
                writer.write_eof()
        except Exception:
            pass


async def handle_client(
    local_reader: asyncio.StreamReader,
    local_writer: asyncio.StreamWriter,
    tcp_host: str,
    tcp_port: int,
    active_writers: set[asyncio.StreamWriter],
) -> None:
    remote_writer: asyncio.StreamWriter | None = None
    active_writers.add(local_writer)
    try:
        remote_reader, remote_writer = await asyncio.open_connection(tcp_host, tcp_port)
        active_writers.add(remote_writer)
    except OSError as exc:
        LOG.warning("Upstream connect %s:%d failed: %s", tcp_host, tcp_port, exc)
        active_writers.discard(local_writer)
        local_writer.close()
        try:
            await local_writer.wait_closed()
        except Exception:
            pass
        return

    task_a = asyncio.create_task(pipe_stream(local_reader, remote_writer))
    task_b = asyncio.create_task(pipe_stream(remote_reader, local_writer))
    try:
        await asyncio.gather(task_a, task_b)
    except asyncio.CancelledError:
        task_a.cancel()
        task_b.cancel()
        await asyncio.gather(task_a, task_b, return_exceptions=True)
    finally:
        for w in (local_writer, remote_writer):
            active_writers.discard(w)
            try:
                w.close()
            except Exception:
                pass


async def run_proxy(
    socket_path: Path,
    tcp_host: str,
    tcp_port: int,
    socket_mode: int,
) -> None:
    socket_path.parent.mkdir(parents=True, exist_ok=True)
    if socket_path.exists() or socket_path.is_socket():
        socket_path.unlink()

    active_tasks: set[asyncio.Task[None]] = set()
    active_writers: set[asyncio.StreamWriter] = set()

    def on_connect(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
        task = asyncio.create_task(handle_client(r, w, tcp_host, tcp_port, active_writers))
        active_tasks.add(task)
        task.add_done_callback(active_tasks.discard)

    server = await asyncio.start_unix_server(on_connect, path=str(socket_path))
    os.chmod(socket_path, socket_mode)
    LOG.info("Listening on %s -> %s:%d (mode=%o)", socket_path, tcp_host, tcp_port, socket_mode)

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass

    try:
        await stop_event.wait()
    finally:
        LOG.info("Shutting down proxy on %s", socket_path)
        server.close()
        for w in list(active_writers):
            try:
                w.close()
            except Exception:
                pass
        for t in list(active_tasks):
            t.cancel()
        if active_tasks:
            await asyncio.gather(*active_tasks, return_exceptions=True)
        await server.wait_closed()
        try:
            if socket_path.exists() or socket_path.is_socket():
                socket_path.unlink()
        except OSError:
            pass


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Unix domain socket to TCP proxy")
    parser.add_argument("--unix-socket", required=True, type=Path, help="Path to listen Unix socket")
    parser.add_argument("--tcp-host", default="127.0.0.1", help="Upstream TCP host")
    parser.add_argument("--tcp-port", required=True, type=int, help="Upstream TCP port")
    parser.add_argument(
        "--socket-mode",
        default="0660",
        help="Octal permissions for created Unix socket (default: 0660)",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    args = parse_args(argv)
    mode = int(args.socket_mode, 8)
    try:
        asyncio.run(run_proxy(args.unix_socket, args.tcp_host, args.tcp_port, mode))
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
