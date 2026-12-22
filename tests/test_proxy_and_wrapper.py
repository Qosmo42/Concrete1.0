#!/usr/bin/env python3
"""Unit tests for unix-tcp-proxy.py, remote-http-proxy.py, wrapper, container-start.sh & setup."""

from __future__ import annotations

import http.client
import json
import os
import shutil
import signal
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
PROXY_SCRIPT = REPO_ROOT / "scripts" / "unix-tcp-proxy.py"
REMOTE_PROXY_SCRIPT = REPO_ROOT / "scripts" / "remote-http-proxy.py"
WRAPPER_SCRIPT = REPO_ROOT / "scripts" / "llama-server-wrapper.sh"
CONTAINER_START_SCRIPT = REPO_ROOT / "scripts" / "container-start.sh"


class MockHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            if getattr(self.server, "health_status", 200) != 200:
                self.send_response(self.server.health_status)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            body = json.dumps({"status": "ok", "path": self.path}).encode("utf-8")
        elif self.path in ("/props", "/slots"):
            if getattr(self.server, "hide_llamacpp_endpoints", False):
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            body = json.dumps({"status": "ok", "path": self.path}).encode("utf-8")
        else:
            body = json.dumps({"object": "list", "data": [{"id": "remote-flagship"}], "path": self.path}).encode("utf-8")

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        payload = json.loads(raw)
        auth = self.headers.get("Authorization", "")

        if hasattr(self.server, "captured_posts"):
            self.server.captured_posts.append({"path": self.path, "auth": auth, "payload": payload})

        if payload.get("stream"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for tok in ("52", " ok"):
                ev = {
                    "id": "chatcmpl-1",
                    "object": "chat.completion.chunk",
                    "choices": [{"index": 0, "delta": {"content": tok}}],
                }
                self.wfile.write(f"data: {json.dumps(ev)}\n\n".encode("utf-8"))
                self.wfile.flush()
                time.sleep(0.02)
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()
            return

        body = json.dumps({"echo": payload, "auth": auth, "path": self.path}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        return


class UnixHTTPConnection(http.client.HTTPConnection):
    def __init__(self, unix_socket_path: str) -> None:
        super().__init__("localhost", timeout=10)
        self.unix_socket_path = unix_socket_path

    def connect(self) -> None:
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        sock.connect(self.unix_socket_path)
        self.sock = sock


def wait_for_socket(sock_path: Path, timeout: float = 5.0) -> None:
    deadline = time.time() + timeout
    while not sock_path.exists() and time.time() < deadline:
        time.sleep(0.05)
    if not sock_path.exists():
        raise AssertionError(f"Unix socket {sock_path} was not created within {timeout}s")


class TestProxyAndWrapper(unittest.TestCase):
    def test_unix_tcp_proxy_http_and_cleanup(self) -> None:
        server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        with tempfile.TemporaryDirectory() as tmp:
            sock_path = Path(tmp) / "gw-test.sock"
            proc = subprocess.Popen(
                [
                    "python3",
                    str(PROXY_SCRIPT),
                    "--unix-socket",
                    str(sock_path),
                    "--tcp-host",
                    "127.0.0.1",
                    "--tcp-port",
                    str(port),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            try:
                wait_for_socket(sock_path)
                conn = UnixHTTPConnection(str(sock_path))
                conn.request("GET", "/health")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                data = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(data["status"], "ok")
                conn.close()

                conn2 = UnixHTTPConnection(str(sock_path))
                payload = json.dumps({"model": "test", "messages": []})
                conn2.request(
                    "POST",
                    "/v1/chat/completions",
                    body=payload,
                    headers={"Content-Type": "application/json"},
                )
                resp2 = conn2.getresponse()
                self.assertEqual(resp2.status, 200)
                data2 = json.loads(resp2.read().decode("utf-8"))
                self.assertEqual(data2["path"], "/v1/chat/completions")
                self.assertEqual(data2["echo"]["model"], "test")
                conn2.close()
            finally:
                proc.send_signal(signal.SIGTERM)
                proc.wait(timeout=5)
                server.shutdown()
                server.server_close()

            self.assertFalse(sock_path.exists(), "Socket was not unlinked on SIGTERM")

    def test_remote_http_proxy_emulation_rewrite_streaming_and_cleanup(self) -> None:
        server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
        server.health_status = 404  # force /health fallback to /v1/models
        server.hide_llamacpp_endpoints = True  # force /props and /slots stubs
        server.captured_posts = []
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        with tempfile.TemporaryDirectory() as tmp:
            sock_path = Path(tmp) / "gw-remote.sock"
            env = {**os.environ, "REMOTE_API_KEY": "secret-test-token"}
            proc = subprocess.Popen(
                [
                    "python3",
                    str(REMOTE_PROXY_SCRIPT),
                    "--unix-socket",
                    str(sock_path),
                    "--remote-base-url",
                    f"http://127.0.0.1:{port}/v1",  # verify /v1 suffix normalization
                    "--remote-model-id",
                    "remote-flagship",
                    "--served-alias",
                    "Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF",
                    "--context-length",
                    "65536",
                    "--slots",
                    "7",
                ],
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            try:
                wait_for_socket(sock_path)

                # 1. /health fallback to /v1/models
                conn = UnixHTTPConnection(str(sock_path))
                conn.request("GET", "/health")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                self.assertEqual(json.loads(resp.read())["status"], "ok")
                conn.close()

                # 2. /v1/models exposes UGOS alias
                conn = UnixHTTPConnection(str(sock_path))
                conn.request("GET", "/v1/models")
                resp = conn.getresponse()
                models_data = json.loads(resp.read())
                self.assertEqual(models_data["data"][0]["id"], "Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF")
                conn.close()

                # 3. /props & /slots stubs
                conn = UnixHTTPConnection(str(sock_path))
                conn.request("GET", "/props")
                props_data = json.loads(conn.getresponse().read())
                self.assertEqual(props_data["total_slots"], 7)
                self.assertEqual(props_data["default_generation_settings"]["n_ctx"], 65536)
                conn.close()

                conn = UnixHTTPConnection(str(sock_path))
                conn.request("GET", "/slots")
                slots_data = json.loads(conn.getresponse().read())
                self.assertEqual(len(slots_data), 7)
                conn.close()

                # 4. Non-streaming POST rewrites model, strips llama.cpp fields, injects Bearer auth
                conn = UnixHTTPConnection(str(sock_path))
                req_payload = json.dumps(
                    {
                        "model": "Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF",
                        "id_slot": 0,
                        "cache_prompt": True,
                        "n_predict": 64,
                        "messages": [{"role": "user", "content": "hi"}],
                    }
                )
                conn.request("POST", "/v1/chat/completions", body=req_payload, headers={"Content-Type": "application/json"})
                post_resp = conn.getresponse()
                self.assertEqual(post_resp.status, 200)
                body = json.loads(post_resp.read())
                self.assertEqual(body["path"], "/v1/chat/completions")
                self.assertEqual(body["auth"], "Bearer secret-test-token")
                self.assertEqual(body["echo"]["model"], "remote-flagship")
                self.assertNotIn("id_slot", body["echo"])
                self.assertNotIn("cache_prompt", body["echo"])
                self.assertNotIn("n_predict", body["echo"])
                conn.close()

                # 5. SSE Streaming POST passes live chunks through
                conn = UnixHTTPConnection(str(sock_path))
                stream_payload = json.dumps({"model": "ugos", "stream": True, "messages": [{"role": "user", "content": "hi"}]})
                conn.request("POST", "/v1/chat/completions", body=stream_payload, headers={"Content-Type": "application/json"})
                sresp = conn.getresponse()
                self.assertEqual(sresp.status, 200)
                self.assertIn("text/event-stream", sresp.getheader("Content-Type", ""))
                raw_sse = sresp.read().decode("utf-8")
                self.assertIn('"content": "52"', raw_sse)
                self.assertIn('"content": " ok"', raw_sse)
                self.assertIn("data: [DONE]", raw_sse)
                conn.close()
            finally:
                proc.send_signal(signal.SIGTERM)
                proc.wait(timeout=5)
                server.shutdown()
                server.server_close()

            self.assertFalse(sock_path.exists(), "Remote proxy socket was not unlinked on SIGTERM")

    def test_wrapper_passthrough_for_other_models(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            wrapper = tmp_path / "llama-server"
            orig = tmp_path / ".llama-server"
            shutil.copy2(WRAPPER_SCRIPT, wrapper)
            os.chmod(wrapper, 0o755)

            orig.write_text(
                "#!/usr/bin/env bash\n"
                "echo \"PASSTHROUGH:$*\"\n"
                "echo \"LD=$LD_LIBRARY_PATH\"\n",
                encoding="utf-8",
            )
            os.chmod(orig, 0o755)

            env = {
                **os.environ,
                "UGOS_CUSTOM_LLM_ENV": str(tmp_path / "nonexistent.env"),
                "INTERCEPT_MODEL_MATCH": "Qwen3.5-35B-A3B-GGUF",
            }
            out = subprocess.check_output(
                [
                    str(wrapper),
                    "-m",
                    "/opt/ugreen/ai/models/qwen35_2b/qwen35_2b.gguf",
                    "--host",
                    "/run/ugreen/llama-gw-socks/gw-1.sock",
                ],
                env=env,
                text=True,
            )
            self.assertIn("PASSTHROUGH:-m /opt/ugreen/ai/models/qwen35_2b/qwen35_2b.gguf", out)
            self.assertIn(f"LD={tmp_path}", out)

    def test_wrapper_intercepts_target_model_warm_mode(self) -> None:
        server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            wrapper = tmp_path / "llama-server"
            orig = tmp_path / ".llama-server"
            sock_path = tmp_path / "gw-intercept.sock"
            cfg = tmp_path / "config.env"

            shutil.copy2(WRAPPER_SCRIPT, wrapper)
            os.chmod(wrapper, 0o755)
            orig.write_text("#!/usr/bin/env bash\nexit 99\n", encoding="utf-8")
            os.chmod(orig, 0o755)
            cfg.write_text(
                f"UGOS_CUSTOM_MODE=warm\n"
                f"INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF\n"
                f"WARM_BIND_PORT={port}\n"
                f"PROXY_SCRIPT={PROXY_SCRIPT}\n",
                encoding="utf-8",
            )

            env = {**os.environ, "UGOS_CUSTOM_LLM_ENV": str(cfg)}
            proc = subprocess.Popen(
                [
                    str(wrapper),
                    "-m",
                    "/opt/ugreen/ai/models/Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF.gguf",
                    "--host",
                    str(sock_path),
                    "--fixed-system-auto-capture",
                ],
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            try:
                wait_for_socket(sock_path)
                conn = UnixHTTPConnection(str(sock_path))
                conn.request("GET", "/v1/models")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                resp.read()
                conn.close()
            finally:
                proc.send_signal(signal.SIGTERM)
                proc.wait(timeout=5)
                server.shutdown()
                server.server_close()

    def test_wrapper_remote_mode_keeps_api_key_out_of_cli(self) -> None:
        server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            wrapper = tmp_path / "llama-server"
            orig = tmp_path / ".llama-server"
            sock_path = tmp_path / "gw-remote-wrap.sock"
            cfg = tmp_path / "config.env"
            capture = tmp_path / "cli_check.txt"
            fake_proxy = tmp_path / "fake-remote-proxy.py"

            shutil.copy2(WRAPPER_SCRIPT, wrapper)
            os.chmod(wrapper, 0o755)
            orig.write_text("#!/usr/bin/env bash\nexit 99\n", encoding="utf-8")
            os.chmod(orig, 0o755)

            fake_proxy.write_text(
                "#!/usr/bin/env python3\n"
                "import os, sys, runpy\n"
                f"open({str(capture)!r}, 'w').write('ARGV=' + ' '.join(sys.argv) + '\\nENV_KEY=' + os.environ.get('REMOTE_API_KEY', '') + '\\n')\n"
                f"sys.argv[0] = {str(REMOTE_PROXY_SCRIPT)!r}\n"
                f"runpy.run_path({str(REMOTE_PROXY_SCRIPT)!r}, run_name='__main__')\n",
                encoding="utf-8",
            )
            os.chmod(fake_proxy, 0o755)

            cfg.write_text(
                f"UGOS_CUSTOM_MODE=remote\n"
                f"INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF\n"
                f"REMOTE_BASE_URL=http://127.0.0.1:{port}\n"
                f"REMOTE_MODEL_ID=qwen3.8\n"
                f"REMOTE_API_KEY=super-secret-key\n"
                f"REMOTE_PROXY_SCRIPT={fake_proxy}\n",
                encoding="utf-8",
            )

            env = {**os.environ, "UGOS_CUSTOM_LLM_ENV": str(cfg)}
            proc = subprocess.Popen(
                [
                    str(wrapper),
                    "-m",
                    "/opt/ugreen/ai/models/Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF.gguf",
                    "--host",
                    str(sock_path),
                ],
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            try:
                wait_for_socket(sock_path)
                recorded = capture.read_text(encoding="utf-8")
                self.assertNotIn("super-secret-key", recorded.splitlines()[0])
                self.assertIn("ENV_KEY=super-secret-key", recorded)

                conn = UnixHTTPConnection(str(sock_path))
                conn.request("GET", "/v1/models")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                conn.close()
            finally:
                proc.send_signal(signal.SIGTERM)
                proc.wait(timeout=5)
                server.shutdown()
                server.server_close()

    def test_wrapper_ondemand_mode_with_and_without_ple(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            wrapper = tmp_path / "llama-server"
            orig = tmp_path / ".llama-server"
            bin_dir = tmp_path / "bin"
            bin_dir.mkdir()
            mock_docker = bin_dir / "docker"
            args_file = tmp_path / "docker_args.txt"
            sock_path = tmp_path / "gw-ondemand.sock"
            cfg = tmp_path / "config.env"

            shutil.copy2(WRAPPER_SCRIPT, wrapper)
            os.chmod(wrapper, 0o755)
            orig.write_text("#!/usr/bin/env bash\nexit 99\n", encoding="utf-8")
            os.chmod(orig, 0o755)
            mock_docker.write_text(
                "#!/usr/bin/env bash\n"
                f"printf '%s\\n' \"$*\" >> {args_file}\n",
                encoding="utf-8",
            )
            os.chmod(mock_docker, 0o755)

            # Case A: Qwen4 with PLE_FILE set
            cfg.write_text(
                f"UGOS_CUSTOM_MODE=ondemand\n"
                f"INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF\n"
                f"MODEL_STORAGE_DIR={tmp_path}/models\n"
                f"PLE_FILE=engram/Qwen4-35B-A3B-engram-Q8_0.gguf_file\n"
                f"UGOS_SOCK_DIR={tmp_path}\n"
                f"SERVED_MODEL_ALIAS=Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF\n",
                encoding="utf-8",
            )
            env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "UGOS_CUSTOM_LLM_ENV": str(cfg)}
            rc = subprocess.call(
                [str(wrapper), "-m", "/opt/ugreen/ai/models/Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF.gguf", "--host", str(sock_path)],
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            self.assertEqual(rc, 0)
            recorded_q4 = args_file.read_text(encoding="utf-8")
            self.assertIn("--ple /models/engram/", recorded_q4)
            self.assertIn("--mmproj /models/mmproj-F16.gguf", recorded_q4)
            self.assertIn("UR_L0_ENABLE_RELAXED_ALLOCATION_LIMITS=1", recorded_q4)
            self.assertIn("--kv-unified", recorded_q4)
            self.assertIn("--ctx-checkpoints 32", recorded_q4)
            self.assertIn("--cache-ram 8192", recorded_q4)
            self.assertIn("--threads-batch 12", recorded_q4)
            self.assertIn("--temp 0.7", recorded_q4)

            # Case B: Qwen3.6 with PLE_FILE empty
            args_file.unlink()
            cfg.write_text(
                f"UGOS_CUSTOM_MODE=ondemand\n"
                f"INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF\n"
                f"MODEL_STORAGE_DIR={tmp_path}/models\n"
                f"MODEL_FILE=Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf\n"
                f"PLE_FILE=\n"
                f"UGOS_SOCK_DIR={tmp_path}\n",
                encoding="utf-8",
            )
            rc2 = subprocess.call(
                [str(wrapper), "-m", "/opt/ugreen/ai/models/Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF.gguf", "--host", str(sock_path)],
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            self.assertEqual(rc2, 0)
            recorded_q36 = args_file.read_text(encoding="utf-8")
            self.assertIn("--model /models/Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf", recorded_q36)
            self.assertNotIn("--ple", recorded_q36)
            self.assertNotIn("per_layer_token_embd=CPU", recorded_q36)

    def test_remote_proxy_health_always_ok(self) -> None:
        # Bind and immediately close an ephemeral TCP port so upstream is unreachable
        probe_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        probe_sock.bind(("127.0.0.1", 0))
        unused_port = probe_sock.getsockname()[1]
        probe_sock.close()

        with tempfile.TemporaryDirectory() as tmp:
            sock_path = Path(tmp) / "gw-always-ok.sock"
            proc = subprocess.Popen(
                [
                    "python3",
                    str(REMOTE_PROXY_SCRIPT),
                    "--unix-socket",
                    str(sock_path),
                    "--remote-base-url",
                    f"http://127.0.0.1:{unused_port}",
                    "--probe-timeout",
                    "1",
                    "--health-always-ok",
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            try:
                wait_for_socket(sock_path)
                conn = UnixHTTPConnection(str(sock_path))
                conn.request("GET", "/health")
                resp = conn.getresponse()
                self.assertEqual(resp.status, 200)
                self.assertEqual(json.loads(resp.read())["status"], "ok")
                conn.close()
            finally:
                proc.send_signal(signal.SIGTERM)
                proc.wait(timeout=5)

    def test_container_start_print_cmd_with_and_without_ple(self) -> None:
        env_q36 = {
            **os.environ,
            "LLAMA_SERVER_BIN": "/app/llama-server",
            "MODEL_FILE": "Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf",
            "PLE_FILE": "",
            "REASONING_BUDGET": "0",
        }
        out_q36 = subprocess.check_output(["sh", str(CONTAINER_START_SCRIPT), "--print-cmd"], env=env_q36, text=True)
        self.assertIn("/models/Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf", out_q36)
        self.assertNotIn("--ple", out_q36)
        self.assertNotIn("per_layer_token_embd=CPU", out_q36)
        self.assertIn("--reasoning-budget\n0", out_q36)

        env_q4 = {
            **os.environ,
            "LLAMA_SERVER_BIN": "/app/llama-server",
            "MODEL_FILE": "UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf",
            "PLE_FILE": "engram/Qwen4-35B-A3B-engram-Q8_0.gguf_file",
            "REASONING_BUDGET": "",
        }
        out_q4 = subprocess.check_output(["sh", str(CONTAINER_START_SCRIPT), "--print-cmd"], env=env_q4, text=True)
        self.assertIn("--ple", out_q4)
        self.assertIn("/models/engram/Qwen4-35B-A3B-engram-Q8_0.gguf_file", out_q4)
        self.assertIn("per_layer_token_embd=CPU", out_q4)
        self.assertNotIn("--reasoning-budget", out_q4)

    def test_wrapper_native_mode_rewrites_model_mmproj_slot_and_fallback(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            wrapper = tmp_path / "llama-server"
            orig = tmp_path / ".llama-server"
            model_dir = tmp_path / "models"
            model_dir.mkdir()
            slot_root = tmp_path / "slots"
            cfg = tmp_path / "config.env"

            target_model = model_dir / "Qwen3.6-35B-A3B-UD-Q4_K_M.gguf"
            target_mmproj = model_dir / "mmproj-F16.gguf"
            target_model.write_bytes(b"gguf-stub")
            target_mmproj.write_bytes(b"mmproj-stub")

            ugos_model_dir = tmp_path / "ugos_model" / "Qwen3.5-35B-A3B-GGUF"
            ugos_model_dir.mkdir(parents=True)
            ugos_model = ugos_model_dir / "Qwen3.5-35B-A3B-GGUF.gguf"
            ugos_tpl = ugos_model_dir / "chat_template.jinja"
            ugos_model.write_bytes(b"ugos-stub")
            ugos_tpl.write_text("{{ messages }}", encoding="utf-8")

            shutil.copy2(WRAPPER_SCRIPT, wrapper)
            os.chmod(wrapper, 0o755)
            orig.write_text(
                "#!/usr/bin/env bash\n"
                "echo \"ARGV=$*\"\n"
                "echo \"LD=$LD_LIBRARY_PATH\"\n"
                "echo \"SEL=${ONEAPI_DEVICE_SELECTOR:-}\"\n",
                encoding="utf-8",
            )
            os.chmod(orig, 0o755)

            # Case A: files exist -> rewrites -m, --mmproj, isolates --slot-save-path, auto-adds sibling chat_template.jinja
            cfg.write_text(
                f"UGOS_CUSTOM_MODE=native\n"
                f"INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF\n"
                f"MODEL_STORAGE_DIR={model_dir}\n"
                f"MODEL_FILE=Qwen3.6-35B-A3B-UD-Q4_K_M.gguf\n"
                f"MMPROJ_FILE=mmproj-F16.gguf\n"
                f"NATIVE_CHAT_TEMPLATE_FILE=auto\n"
                f"REASONING_BUDGET=0\n",
                encoding="utf-8",
            )
            env = {k: v for k, v in os.environ.items() if k != "ONEAPI_DEVICE_SELECTOR"}
            env["UGOS_CUSTOM_LLM_ENV"] = str(cfg)
            out = subprocess.check_output(
                [
                    str(wrapper),
                    "-m",
                    str(ugos_model),
                    "--host",
                    "/tmp/gw-native.sock",
                    "--mmproj",
                    str(ugos_model_dir / "mmproj-BF16.gguf"),
                    "--slot-save-path",
                    str(slot_root),
                    "--fixed-system-checkpoint-slots",
                    "1,2,3,4,5,6",
                    "--fixed-system-auto-capture",
                ],
                env=env,
                text=True,
            )
            self.assertIn(f"-m {target_model}", out)
            self.assertIn(f"--mmproj {target_mmproj}", out)
            self.assertIn(f"--slot-save-path {slot_root / 'ugos-custom-llm'}", out)
            self.assertTrue((slot_root / "ugos-custom-llm").is_dir())
            self.assertIn(f"--chat-template-file {ugos_tpl}", out)
            self.assertIn("--reasoning-budget 0", out)
            self.assertIn("--fixed-system-checkpoint-slots 1,2,3,4,5,6", out)
            self.assertIn("--fixed-system-auto-capture", out)
            self.assertIn(f"LD={tmp_path}", out)
            self.assertIn("SEL=\n", out)

            # Case B: NATIVE_CHAT_TEMPLATE_FILE=none -> omits --chat-template-file
            cfg.write_text(
                f"UGOS_CUSTOM_MODE=native\n"
                f"INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF\n"
                f"MODEL_STORAGE_DIR={model_dir}\n"
                f"MODEL_FILE=Qwen3.6-35B-A3B-UD-Q4_K_M.gguf\n"
                f"MMPROJ_FILE=mmproj-F16.gguf\n"
                f"NATIVE_CHAT_TEMPLATE_FILE=none\n",
                encoding="utf-8",
            )
            out_no_tpl = subprocess.check_output(
                [str(wrapper), "-m", str(ugos_model), "--host", "/tmp/gw-native.sock"],
                env=env,
                text=True,
            )
            self.assertNotIn("--chat-template-file", out_no_tpl)

            # Case C: target model missing -> safely falls back to original -m
            cfg.write_text(
                f"UGOS_CUSTOM_MODE=native\n"
                f"INTERCEPT_MODEL_MATCH=Qwen3.5-35B-A3B-GGUF\n"
                f"MODEL_STORAGE_DIR={model_dir}\n"
                f"MODEL_FILE=missing-model.gguf\n",
                encoding="utf-8",
            )
            out_fb = subprocess.run(
                [
                    str(wrapper),
                    "-m",
                    str(ugos_model),
                    "--host",
                    "/tmp/gw-native.sock",
                ],
                env=env,
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn(f"ARGV=-m {ugos_model}", out_fb.stdout)
            self.assertIn("falling back to original binary", out_fb.stderr)

    def test_cli_help_and_dry_run_flags(self) -> None:
        setup_script = REPO_ROOT / "setup.sh"
        dl_unified = REPO_ROOT / "scripts" / "download-model.sh"
        dl_qwen4 = REPO_ROOT / "scripts" / "download-qwen4-35b.sh"

        setup_help = subprocess.run(["bash", str(setup_script), "--help"], capture_output=True, text=True, check=False)
        self.assertEqual(setup_help.returncode, 0, setup_help.stderr)
        self.assertIn("--dry-run", setup_help.stdout)
        self.assertIn("native", setup_help.stdout.lower())
        self.assertIn("remote", setup_help.stdout.lower())

        dl_help = subprocess.run(["bash", str(dl_unified), "--help"], capture_output=True, text=True, check=False)
        self.assertEqual(dl_help.returncode, 0, dl_help.stderr)
        self.assertIn("qwen36", dl_help.stdout)
        self.assertIn("qwen4", dl_help.stdout)

        dl4_help = subprocess.run(["bash", str(dl_qwen4), "--help"], capture_output=True, text=True, check=False)
        self.assertEqual(dl4_help.returncode, 0, dl4_help.stderr)
        self.assertIn("--quant", dl4_help.stdout)

        setup_dry = subprocess.run(
            ["bash", str(setup_script), "--dry-run"],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(setup_dry.returncode, 0, setup_dry.stderr)
        self.assertIn("[dry-run] Generated .env preview:", setup_dry.stdout)
        self.assertIn("UGOS_CUSTOM_MODE=native", setup_dry.stdout)
        self.assertIn("NATIVE_CHAT_TEMPLATE_FILE=auto", setup_dry.stdout)
        self.assertIn("Qwen3.6-35B-A3B-UD-Q4_K_M.gguf", setup_dry.stdout)


if __name__ == "__main__":
    unittest.main()
