#!/usr/bin/env python3
"""Exercise a built Rattle executable using real processes, sockets and files."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from pathlib import Path
import socket
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
HOST = "127.0.0.1"


def choose_ports():
    with ExitStack() as stack:
        sockets = [stack.enter_context(socket.socket()) for _ in range(4)]
        for sock in sockets:
            sock.bind((HOST, 0))
        return [sock.getsockname()[1] for sock in sockets]


def rpc(port, line):
    with socket.create_connection((HOST, port), timeout=15) as sock:
        sock.sendall((line + "\n").encode())
        with sock.makefile("rb") as reader:
            reply = reader.readline(8193)
            if not reply.endswith(b"\n"):
                raise AssertionError(f"Incomplete response to {line!r}: {reply!r}")
            return reply[:-1].decode()


def check(actual, expected):
    if actual != expected:
        raise AssertionError(f"Expected {expected!r}, got {actual!r}")


class Cluster:
    def __init__(self, binary, root):
        self.binary = binary
        self.root = root
        self.ports = choose_ports()
        self.running = {}
        for i in range(4):
            (root / str(i)).mkdir()

    def start(self, i):
        role = "serve" if i == 0 else "bookie"
        cmd = [str(self.binary), role, str(self.ports[i]), str(self.root / str(i))]
        if i == 0:
            cmd.extend(str(port) for port in self.ports[1:])
        proc = subprocess.Popen(cmd)
        self.running[i] = proc
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise RuntimeError(f"{role} {i} exited with code {proc.returncode}")
            try:
                if rpc(self.ports[i], "PING") == "PONG":
                    return
            except OSError:
                pass
            time.sleep(0.05)
        raise TimeoutError(f"{role} {i} never became ready")

    def stop(self, i):
        proc = self.running.pop(i)
        if proc.poll() is None:
            proc.kill()
        proc.wait(timeout=5)

    def restart(self):
        for i in list(self.running):
            self.stop(i)
        for i in (1, 2, 3, 0):
            self.start(i)

    def expect(self, line, expected, node=0):
        answer = rpc(self.ports[node], line)
        print(f"  {line[:80]}  ->  {answer[:80]}", flush=True)
        check(answer, expected)

    def close(self):
        for i in list(self.running):
            self.stop(i)


def demo(c):
    c.expect("CREATE 7 42", "OK 7")
    c.expect("ADD 7 42 0 first record", "OK 0")
    print("Stop bookie 3. Two copies still suffice.")
    c.stop(3)
    c.expect("ADD 7 42 1 second record", "OK 1")
    print("Stop bookie 2. An unconfirmed attempt stays invisible.")
    c.stop(2)
    c.expect("ADD 7 42 2 discarded", "ERR NO_QUORUM")
    c.expect("INFO 7", "OPEN 2")
    c.expect("READ 7 2", "ERR NO_ENTRY")
    c.expect("GET 7 2 3", "VALUE discarded", node=1)
    print("Restart the coordinator. Retry entry 2 with different text.")
    c.stop(0)
    c.start(0)
    c.start(2)
    c.expect("ADD 7 42 2 replacement", "OK 2")
    c.start(3)
    c.expect("GET 7 2 4", "ERR MISSING", node=3)
    c.expect("READ 7 2", "VALUE replacement")
    c.expect("GET 7 2 4", "VALUE replacement", node=3)
    c.expect("READ 7 1", "VALUE second record")
    c.expect("CLOSE 7 42", "CLOSED 3")
    print("Restart every process and check the sealed ledger.")
    c.restart()
    c.expect("ADD 7 42 3 too late", "ERR CLOSED")
    c.expect("READ 7 0", "VALUE first record")
    c.expect("READ 7 1", "VALUE second record")
    c.expect("READ 7 2", "VALUE replacement")


def more_checks(c):
    c.expect("READ 9 0", "ERR NO_LEDGER")
    c.expect("CREATE 9 10", "OK 9")
    c.expect("CREATE 9 11", "ERR EXISTS")
    c.expect("CLOSE 9 11", "ERR WRONG_WRITER")
    c.expect("ADD 9 11 0 other", "ERR WRONG_WRITER")
    c.expect("ADD 9 10 1 gap", "ERR BAD_INDEX")
    c.expect("ADD 9 10 0", "ERR BAD_REQUEST")
    c.expect("ADD 9 10 0 " + "x" * 4097, "ERR BAD_REQUEST")
    c.expect("ADD 9 10 0 café   au lait ", "OK 0")
    c.expect("READ 9 0", "VALUE café   au lait ")
    c.expect("ADD 9 10 0 again", "ERR BAD_INDEX")
    c.expect("READ ../9 0", "ERR BAD_REQUEST")
    c.expect("INFO 9 unexpected", "ERR BAD_REQUEST")
    c.expect("PUT 9 0 1 café   au lait ", "STORED", node=1)
    c.expect("PUT 9 0 1 changed", "ERR CONFLICT", node=1)

    # Both requests use the same expected index. Exactly one can win.
    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(lambda v: rpc(c.ports[0], "ADD 9 10 1 " + v), ["A", "B"]))
    check(sorted(replies), ["ERR BAD_INDEX", "OK 1"])
    winner = ["A", "B"][replies.index("OK 1")]
    c.expect("READ 9 1", "VALUE " + winner)
    c.expect("RECOVER 9", "CLOSED 2")
    c.expect("RECOVER 9", "CLOSED 2")
    c.expect("ADD 9 10 2 late", "ERR CLOSED")
    c.expect("INFO 7", "CLOSED 3")
    c.stop(1)
    c.stop(2)
    c.expect("READ 9 1", "VALUE " + winner)
    c.stop(3)
    c.expect("READ 9 1", "ERR UNAVAILABLE")
    c.restart()
    c.expect("INFO 9", "CLOSED 2")
    c.expect("READ 9 1", "VALUE " + winner)

    # The client should exit nonzero on a protocol error.
    for command, code, reply in [
        ("INFO 9", 0, "CLOSED 2"), ("READ 9 2", 1, "ERR NO_ENTRY")
    ]:
        result = subprocess.run(
            [str(c.binary), "call", str(c.ports[0]), command],
            capture_output=True, text=True, timeout=20,
        )
        check((result.returncode, result.stdout.strip()), (code, reply))


def boundary_checks(c):
    c.expect("CREATE 12 1", "OK 12")
    # A client disconnecting before LF must never commit the partial request.
    with socket.create_connection((HOST, c.ports[0]), timeout=5) as sock:
        sock.sendall(b"ADD 12 1 0 truncated")
        sock.shutdown(socket.SHUT_WR)
        check(sock.recv(1), b"")
    c.expect("INFO 12", "OPEN 0")

    # Payload limits count UTF-8 bytes, even when the line spans several reads.
    limit = "é" * 2048
    c.expect("ADD 12 1 0 " + limit + "x", "ERR BAD_REQUEST")
    c.expect("ADD 12 1 0 " + limit, "OK 0")
    c.expect("READ 12 0", "VALUE " + limit)

    # Seed snapshots offline to exercise the final ticket and a corrupt prefix.
    c.stop(0)
    meta = c.root / "0"
    (meta / "13.meta").write_text(f"OPEN 1 {2**64 - 2}")
    (meta / "14.meta").write_text("OPEN 1 2 2 1")
    c.start(0)
    c.expect("ADD 13 1 0 final", "OK 0")
    c.expect("ADD 13 1 1 overflow", "ERR FULL")
    c.expect("READ 13 0", "VALUE final")
    c.expect("INFO 14", "ERR CORRUPT")


def stress(c):
    # A second process must not share an active data directory, even on a new port.
    for index in (0, 1):
        result = subprocess.run(
            [str(c.binary), "bookie", str(choose_ports()[0]), str(c.root / str(index))],
            capture_output=True, text=True, timeout=5,
        )
        if result.returncode == 0 or "cannot lock data directory" not in result.stderr:
            raise AssertionError(f"Unexpected lock check result: {result!r}")
    print("Coordinator and bookie directories reject a second process.", flush=True)

    def call(command, expected):
        result = subprocess.run(
            [str(c.binary), "call", str(c.ports[0]), command],
            capture_output=True, text=True, timeout=20, check=True,
        )
        check(result.stdout.rstrip("\n"), expected)

    call("CREATE 10 9", "OK 10")
    for batch in range(4):
        if batch:
            c.restart()
        offline = 1 + batch % 3
        c.stop(offline)
        print(f"Appending 25 entries with bookie {offline} offline.", flush=True)
        for i in range(batch * 25, (batch + 1) * 25):
            call(f"ADD 10 9 {i} entry {i}", f"OK {i}")
    c.restart()
    call("INFO 10", "OPEN 100")
    call("CLOSE 10 9", "CLOSED 100")
    c.restart()
    for i in range(100):
        call(f"READ 10 {i}", f"VALUE entry {i}")
        # Each append succeeded on its first attempt, so ticket i+1 is committed.
        for port in c.ports[1:]:
            check(rpc(port, f"GET 10 {i} {i + 1}"), f"VALUE entry {i}")
    print("Verified 100 entries and all 300 replica values.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["test", "demo", "stress", "serve"], default="test", nargs="?")
    parser.add_argument("--binary", type=Path, default=ROOT / "bazel-bin" / "ledger")
    args = parser.parse_args()
    if not args.binary.is_file():
        parser.error(f"Build //:ledger first. No executable at {args.binary}")
    with tempfile.TemporaryDirectory(prefix="ledger-test-") as folder:
        cluster = Cluster(args.binary.resolve(), Path(folder))
        try:
            cluster.restart()
            if args.mode == "serve":
                print("Temporary data is removed on Ctrl-C. In another terminal, try", flush=True)
                print(f"  bazel-bin/ledger call {cluster.ports[0]} 'CREATE 7 42'", flush=True)
                while True:
                    time.sleep(1)
                    if any(p.poll() is not None for p in cluster.running.values()):
                        raise RuntimeError("a ledger process exited")
            elif args.mode == "stress":
                stress(cluster)
            else:
                demo(cluster)
                if args.mode == "test":
                    more_checks(cluster)
                    boundary_checks(cluster)
                print("All requested checks passed.")
        except KeyboardInterrupt:
            if args.mode != "serve":
                raise
        finally:
            cluster.close()


if __name__ == "__main__":
    main()
