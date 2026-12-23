"""CLI: `taskbridge gateway` or `taskbridge node --config <file>`."""

from __future__ import annotations

import argparse
import logging
import os
import signal
import threading

from . import gateway


def main() -> None:
    parser = argparse.ArgumentParser(prog="taskbridge")
    sub = parser.add_subparsers(dest="command", required=True)
    gw = sub.add_parser("gateway", help="run the MCP gateway")
    gw.add_argument("--host", default=os.environ.get("TASKBRIDGE_HOST", "127.0.0.1"))
    gw.add_argument("--port", type=int, default=int(os.environ.get("TASKBRIDGE_PORT", "8787")))
    gw.add_argument("--db", default=os.environ.get("TASKBRIDGE_DB", "taskbridge.sqlite3"))
    node = sub.add_parser("node", help="run a node connected to the gateway")
    node.add_argument("--config", default=os.environ.get("TASKBRIDGE_NODE_CONFIG", "~/.config/taskbridge/node.json"))
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    if args.command == "gateway":
        server = gateway.serve(args.host, args.port, args.db)
        logging.getLogger("taskbridge.gateway").info("listening on http://%s:%d/mcp (db %s)", args.host, args.port, args.db)
        stop = threading.Event()
        signal.signal(signal.SIGTERM, lambda *_: stop.set())  # PID 1 in a container ignores SIGTERM by default
        stop.wait()
        server.shutdown()
    else:
        from .node import Node, load_config

        Node(load_config(args.config)).run()


if __name__ == "__main__":
    main()
