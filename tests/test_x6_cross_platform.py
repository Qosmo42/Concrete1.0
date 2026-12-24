"""X6: cross-platform completion. Deterministic versions of behaviour that timing tests only showed on some systems."""
from __future__ import annotations

import json
import os
import sqlite3
import sys
import tempfile
import time
import unittest
from pathlib import Path

import requests
from urllib3.exceptions import ReadTimeoutError as Urllib3ReadTimeoutError

from client.floodgate import FloodgateClient
from config import BenchmarkConfig
from storage.db import BenchmarkDB
from tests import test_stage2_streaming_transport as stage2


class StreamingDeadlineNamingTests(unittest.TestCase):
    """The streaming read timeout is clamped to the overall deadline. When a read times out after the deadline has
    passed, the deadline is what ended the attempt and must be named, on every system and whichever timer fired first
    (macOS's loopback timing used to make the read timeout win). The outcome never depends on the name."""

    setUp = stage2.TestStage2StreamingTransport.setUp
    tearDown = stage2.TestStage2StreamingTransport.tearDown
    _reserve = stage2.TestStage2StreamingTransport._reserve

    def _run(self, *, deadline: float, stall: float):
        def chunks():
            yield stage2._sse_data({"id": "d1", "choices": [{"index": 0, "delta": {"content": '{"d":1'},
                                                             "finish_reason": None}]})
            time.sleep(stall)
            raise requests.exceptions.ConnectionError(
                Urllib3ReadTimeoutError(None, "/v1/chat/completions", "Read timed out."))

        resp = stage2.FakeStreamingResponse(status_code=200, chunk_factory=chunks)
        sess = stage2.MagicMock()
        sess.post.return_value = resp
        cfg = BenchmarkConfig(floodgate_api_key="synthetic-x6-deadline-key", default_timeout_seconds=deadline,
                              max_retries=0, use_streaming=True, stream_include_usage=True)
        db = BenchmarkDB(str(Path(self.tmp_dir) / f"x6_deadline_{deadline}.db"))
        res, bound = self._reserve(db, self.sol, self.sc_b1, rep=1, ticket_id=f"t-x6-{deadline}")
        run = FloodgateClient(config=cfg, session=sess, allow_retries=False).generate_response(
            model=self.sol, scenario=self.sc_b1, repetition_index=1, reservation_id=res, db=db,
            worst_case_micro_usd=bound)
        self.assertTrue(resp.closed)
        self.assertEqual(sess.post.call_count, 1)
        self.assertEqual(run.status, "failed_unresolved")
        self.assertIsNone(run.response_text)
        self.assertEqual(run.metrics.retry_count, 0)
        self.assertEqual(db.get_effective_liability_micro_usd(), bound)  # the charge stays unresolved either way
        return run

    def test_a_read_timeout_after_the_deadline_names_the_deadline(self) -> None:
        run = self._run(deadline=0.05, stall=0.12)
        self.assertIn("monotonic overall deadline", run.error_message or "")
        self.assertIn("timeout", (run.error_message or "").lower())

    def test_a_read_timeout_before_the_deadline_stays_a_read_timeout(self) -> None:
        run = self._run(deadline=30.0, stall=0.0)
        self.assertIn("Streaming read timeout error", run.error_message or "")
        self.assertNotIn("overall deadline", run.error_message or "")


class ProviderLatencyTests(unittest.TestCase):
    """The latency reported for a provider request is the provider's: the durable write that marks the reservation as
    dispatched (tens of milliseconds on some disks, e.g. hosted Windows) happens before the request and is not part
    of it. The write itself still happens before anything is sent."""

    setUp = stage2.TestStage2StreamingTransport.setUp
    tearDown = stage2.TestStage2StreamingTransport.tearDown
    _reserve = stage2.TestStage2StreamingTransport._reserve

    def test_a_slow_disk_is_not_reported_as_provider_latency(self) -> None:
        db = BenchmarkDB(str(Path(self.tmp_dir) / "x6_latency.db"))
        res, bound = self._reserve(db, self.sol, self.sc_b1, rep=1, ticket_id="t-x6-latency")
        order = []
        real_mark = db.mark_reservation_dispatched

        def slow_mark(reservation_id):
            time.sleep(0.15)  # a slow durable write
            real_mark(reservation_id)
            order.append("dispatched")

        db.mark_reservation_dispatched = slow_mark
        ok = stage2.MagicMock()
        ok.status_code = 200
        ok.headers = {}
        ok.json.return_value = {"choices": [{"message": {"content": "{\"ok\": true}"}}],
                                "usage": {"prompt_tokens": 5, "completion_tokens": 5, "total_tokens": 10}}
        sess = stage2.MagicMock()

        def post(*a, **k):
            order.append("sent")
            return ok

        sess.post.side_effect = post
        cfg = BenchmarkConfig(floodgate_api_key="synthetic-x6-latency-key", max_retries=0, use_streaming=False)
        run = FloodgateClient(config=cfg, session=sess, allow_retries=False).generate_response(
            model=self.sol, scenario=self.sc_b1, repetition_index=1, reservation_id=res, db=db,
            worst_case_micro_usd=bound)
        self.assertEqual(run.status, "completed", run.error_message)
        self.assertEqual(order, ["dispatched", "sent"])  # still durably marked before the request leaves
        self.assertLess(run.metrics.execution_latency_ms, 100.0)


class KeptWriteAheadLogTests(unittest.TestCase):
    """Deciplain's WAL databases keep their log between connections (no checkpoint on close), so each operation no
    longer rewrites and re-creates it. Every commit must still be durable and visible, read-only readers must work,
    and removing a database must take its log with it."""

    def _store(self, root: Path):
        from integration.project_store import ProjectStateStore
        st = ProjectStateStore(root / "proj" / "orchestrator.db", enable_orchestrator_v2_schema=True)
        st.create_or_load_project(project_id="p", objective="", constraints=[], workspace_path=str(root),
                                  active_luna_model="a", active_sol_model="b")
        return st

    def test_commits_are_visible_from_a_new_connection_and_read_only_readers_work(self) -> None:
        from backend.platform_support import local_db
        with tempfile.TemporaryDirectory() as td:
            st = self._store(Path(td))
            conv = st.create_conversation(project_id="p", title="kept log")
            db = st.db_path
            if local_db._NO_CKPT_ON_CLOSE is not None:  # Python 3.12+: the log outlives the connections
                self.assertTrue(Path(f"{db}-wal").exists())
            raw = sqlite3.connect(db)
            try:
                titles = [r[0] for r in raw.execute("SELECT title FROM conversations")]
            finally:
                raw.close()
            self.assertIn("kept log", titles)
            ro = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
            try:
                self.assertEqual(ro.execute("PRAGMA journal_mode").fetchone()[0], "wal")
                self.assertTrue(ro.execute("SELECT 1 FROM conversations WHERE conversation_id = ?",
                                           (conv["conversation_id"],)).fetchone())
            finally:
                ro.close()
            conn = st._connect()
            try:
                self.assertEqual(conn.execute("PRAGMA synchronous").fetchone()[0], 2)  # FULL: durability unchanged
                self.assertEqual(conn.execute("PRAGMA journal_size_limit").fetchone()[0], local_db.JOURNAL_SIZE_LIMIT)
            finally:
                conn.close()

    def test_removing_a_database_removes_its_log_and_a_new_one_starts_empty(self) -> None:
        from backend.platform_support.local_db import remove_database
        with tempfile.TemporaryDirectory() as td:
            st = self._store(Path(td))
            st.create_conversation(project_id="p", title="old")
            db = st.db_path
            remove_database(db)
            for suffix in ("", "-wal", "-shm", "-journal"):
                self.assertFalse(Path(f"{db}{suffix}").exists(), suffix)
            st2 = self._store(Path(td))
            self.assertEqual(st2.list_conversations(project_id="p"), [])


_SPAWNER = """
import json, subprocess
kids, refused = [], None
for i in range(100):
    try:
        kids.append(subprocess.Popen(["/bin/sleep", "20"]))
    except OSError as e:
        refused = str(e)
        break
for k in kids:
    k.kill()
print(json.dumps({"started": len(kids), "refused": refused}))
"""


@unittest.skipUnless(sys.platform == "darwin", "the macOS sandbox")
class MacSandboxLimitTests(unittest.TestCase):
    def test_a_run_cannot_start_more_processes_than_its_limit(self) -> None:
        from backend.platform_support import sandbox_macos as sm
        if not sm.available():
            self.skipTest("sandbox-exec is not available")
        with tempfile.TemporaryDirectory() as td:
            (Path(td) / "spawn.py").write_text(_SPAWNER, encoding="utf-8")
            res = sm.run([(td, "/work", False)], ["python3", "/work/spawn.py"], timeout=60)
        self.assertEqual(res["returncode"], 0, res["stderr"])
        out = json.loads(res["stdout"].strip().splitlines()[-1])
        self.assertIsNotNone(out["refused"], out)
        # macOS counts the user's processes, not the run's: the limit is the count when the run began plus
        # ACTIVE_PROCESSES, so when other processes of the user end meanwhile (here: earlier tests'), the run may start
        # that many more. Measured once on a hosted Intel Mac: 68. The run is still stopped near the limit.
        self.assertLessEqual(out["started"], sm.ACTIVE_PROCESSES + 32, out)

    def test_a_run_that_uses_too_much_memory_is_ended(self) -> None:
        from unittest import mock
        from backend.platform_support import sandbox_macos as sm
        if not sm.available():
            self.skipTest("sandbox-exec is not available")
        code = "import time\nblock = b'x' * (600 * 1024 * 1024)\nprint('allocated', flush=True)\ntime.sleep(20)\n"
        with tempfile.TemporaryDirectory() as td, mock.patch.object(sm, "MEMORY_LIMIT", 200 * 1024 * 1024):
            (Path(td) / "big.py").write_text(code, encoding="utf-8")
            t0 = time.monotonic()
            res = sm.run([(td, "/work", False)], ["python3", "/work/big.py"], timeout=60)
        self.assertTrue(res["memory_exceeded"], res)
        self.assertNotEqual(res["returncode"], 0)
        self.assertIn("more than the limit of 200 MiB", res["stderr"])
        self.assertLess(time.monotonic() - t0, 15, "the run was not ended when it went over")

    def test_a_normal_run_is_not_ended_for_memory(self) -> None:
        from backend.platform_support import sandbox_macos as sm
        if not sm.available():
            self.skipTest("sandbox-exec is not available")
        with tempfile.TemporaryDirectory() as td:
            (Path(td) / "small.py").write_text("import time\nb = b'x' * (50 * 1024 * 1024)\ntime.sleep(1)\nprint('ok')\n",
                                               encoding="utf-8")
            res = sm.run([(td, "/work", False)], ["python3", "/work/small.py"], timeout=60)
        self.assertEqual(res["returncode"], 0, res["stderr"])
        self.assertFalse(res["memory_exceeded"])

    def test_a_process_that_leaves_the_session_ends_with_the_run(self) -> None:
        from backend.platform_support import sandbox_macos as sm
        if not sm.available():
            self.skipTest("sandbox-exec is not available")
        with tempfile.TemporaryDirectory() as td, tempfile.TemporaryDirectory() as out_dir:
            out_dir = str(Path(out_dir).resolve())
            heartbeat = Path(out_dir) / "hb.txt"
            code = ("import os, sys, time\n"
                    "if os.fork() == 0:\n"
                    "    os.setsid()\n"
                    "    if os.fork() == 0:\n"
                    "        end = time.time() + 60\n"
                    "        while time.time() < end:\n"
                    "            open(sys.argv[1], 'w').write(str(time.time())); time.sleep(0.1)\n"
                    "    os._exit(0)\n"
                    "time.sleep(1)\n")
            (Path(td) / "escape.py").write_text(code, encoding="utf-8")
            res = sm.run([(td, "/work", False), (out_dir, "/out", True)],
                         ["python3", "/work/escape.py", "/out/hb.txt"], timeout=60)
            self.assertEqual(res["returncode"], 0, res["stderr"])
            self.assertTrue(heartbeat.exists(), "the escaping process never started")
            first = heartbeat.read_text()
            time.sleep(1.5)
            self.assertEqual(heartbeat.read_text(), first, "a process of the run outlived it")


class StopEndsBlockedReadsTests(unittest.TestCase):
    """Stop must end a request at once on every platform: shutdown() alone does not wake a blocked read on Windows."""

    def _listener(self, send_headers: bool):
        import socket
        import threading

        srv = socket.socket()
        srv.bind(("127.0.0.1", 0))
        srv.listen(4)
        self.addCleanup(srv.close)
        state = {"requests": 0, "conns": []}
        release = threading.Event()
        self.addCleanup(release.set)

        def serve():
            while True:
                try:
                    c, _ = srv.accept()
                except OSError:
                    return
                state["conns"].append(c)
                try:
                    c.recv(65536)
                    state["requests"] += 1
                    if send_headers:
                        c.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\n"
                                  b"Transfer-Encoding: chunked\r\n\r\n")
                    release.wait(8.0)
                except OSError:
                    pass
                finally:
                    c.close()
        threading.Thread(target=serve, daemon=True).start()
        return srv, state

    def test_closing_a_socket_wakes_a_read_blocked_in_another_thread(self) -> None:
        import socket
        import threading

        from client.floodgate import _close_socket_now

        srv, _state = self._listener(send_headers=False)
        sock = socket.create_connection(srv.getsockname(), timeout=8.0)
        sock.sendall(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
        box = {}

        def read():
            try:
                box["data"] = sock.recv(10)
            except OSError as exc:
                box["error"] = type(exc).__name__
            box["t"] = time.monotonic()
        t = threading.Thread(target=read, daemon=True)
        t.start()
        time.sleep(0.4)
        t0 = time.monotonic()
        self.assertTrue(_close_socket_now(sock))
        t.join(3.0)
        self.assertFalse(t.is_alive(), "the blocked read was not woken")
        self.assertLess(box["t"] - t0, 1.0)
        if os.name == "nt":
            self.assertEqual(sock.fileno(), -1)  # nothing can reach a handle the system has reused
        else:  # still open, so a reader that waits again sees the end at once instead of waiting on -1
            self.assertNotEqual(sock.fileno(), -1)
            self.assertIn(box.get("data", b""), (b"",))
            sock.close()

    def _client(self, url: str):
        from tests.test_chat_first_cancellation_and_ux import _sample_candidate, _sample_scenario

        td = Path(tempfile.mkdtemp(prefix="x6stop_"))
        db_path = str(td / "stop.db")
        db = BenchmarkDB(db_path)
        cfg = BenchmarkConfig(floodgate_api_key="fg-offline-test-key", floodgate_base_url=url, db_path=db_path,
                              use_streaming=True, default_timeout_seconds=10.0, max_retries=2)
        fg = FloodgateClient(config=cfg, allow_retries=True)
        res_id = db.acquire_reservation(ticket_id="tk-stop", session_id="s-stop", model_id="glm-5.4",
                                        scenario_id="conv-stop-001", repetition_index=1, worst_case_micro_usd=5000,
                                        budget_ceiling_micro_usd=0, enforce_budget_ceiling=False, single_flight=False)
        return fg, db, res_id, _sample_candidate("glm-5.4"), _sample_scenario("conv-stop-001")

    def _stop_while_waiting(self, send_headers: bool):
        import os
        import threading

        from unittest import mock

        iso = Path(tempfile.mkdtemp(prefix="x6stopenv_"))
        patcher = mock.patch.dict(os.environ, {"BENCHMARK_ISOLATED_TEST": "1",
                                               "BENCHMARK_DB_PATH": str(iso / "isolated_bench.db")})
        patcher.start()
        self.addCleanup(patcher.stop)
        srv, state = self._listener(send_headers=send_headers)
        url = "http://127.0.0.1:%d" % srv.getsockname()[1]
        fg, db, res_id, model, scenario = self._client(url)
        cancel, hooks, box = threading.Event(), [], {}

        def run():
            box["rec"] = fg.generate_response(model=model, scenario=scenario, repetition_index=1,
                                              reservation_id=res_id, db=db, worst_case_micro_usd=5000,
                                              cancel_event=cancel, register_cancel_hook=hooks.append,
                                              enforce_single_flight_key_lock=False)
        t = threading.Thread(target=run, daemon=True)
        t.start()
        end = time.monotonic() + 5
        while (not hooks or state["requests"] < 1) and time.monotonic() < end:
            time.sleep(0.01)
        time.sleep(0.3)
        self.assertTrue(hooks)
        t0 = time.monotonic()
        cancel.set()
        for h in hooks:
            h()
        hook_ms = (time.monotonic() - t0) * 1000
        t.join(3.0)
        elapsed_ms = (time.monotonic() - t0) * 1000
        self.assertFalse(t.is_alive(), "Stop did not end the request")
        self.assertLess(hook_ms, 250.0, "Stop itself waited")
        self.assertLess(elapsed_ms, 1000.0)
        self.assertEqual(state["requests"], 1, "a stopped request must never be sent again")
        rec = box["rec"]
        self.assertEqual(rec.status, "failed_unresolved")  # sent, so the provider may still charge for it
        self.assertTrue((fg.last_http_diagnostics or {}).get("cancelled_by_owner"))
        row = next(r for r in db.get_spending_reservations(reconcile_orphans=False) if r["reservation_id"] == res_id)
        self.assertEqual(row["status"], "UNRESOLVED_LIABILITY")

    def test_stop_ends_a_request_still_waiting_for_its_response_headers(self) -> None:
        self._stop_while_waiting(send_headers=False)

    def test_stop_ends_a_stream_waiting_for_its_first_token_without_waiting_itself(self) -> None:
        self._stop_while_waiting(send_headers=True)


if __name__ == "__main__":
    unittest.main()
