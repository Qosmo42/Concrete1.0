"""Real JSON-RPC over stdio, with bounded response waits and subprocess cleanup."""
import json
import queue
import subprocess
import sys
import threading
from .mcp_server import VERSION

class MCPError(RuntimeError):
    pass

class MCPClient:
    def __init__(self, timeout: float = 3, command=None):
        self.timeout = timeout
        self.command = command or [sys.executable, "-m", "agentinfra.mcp_server"]
        self.process = None
        self.replies = queue.Queue()
        self.sequence = 0
        self.calls = 0

    def __enter__(self):
        self.process = subprocess.Popen(self.command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, text=True, encoding="utf-8", bufsize=1)
        def read():
            for line in self.process.stdout:
                self.replies.put(line)
            self.replies.put(None)
        self.reader = threading.Thread(target=read, daemon=True)
        self.reader.start()
        try:
            result = self.request("initialize", {"protocolVersion": VERSION, "capabilities": {},
                              "clientInfo": {"name": "agentinfra", "version": "0.1.0"}})
            if result.get("protocolVersion") != VERSION or "tools" not in result.get("capabilities", {}):
                raise MCPError("Unsupported MCP version/capability")
            self.send({"jsonrpc": "2.0", "method": "notifications/initialized"})
            return self
        except BaseException:
            self.__exit__(None, None, None)
            raise

    def send(self, message):
        try:
            self.process.stdin.write(json.dumps(message) + "\n")
            self.process.stdin.flush()
        except (BrokenPipeError, OSError) as exc:
            raise MCPError("MCP transport failed") from exc

    def request(self, method, params=None):
        self.sequence += 1
        message = {"jsonrpc": "2.0", "id": self.sequence, "method": method}
        if params is not None:
            message["params"] = params
        self.send(message)
        try:
            line = self.replies.get(timeout=self.timeout)
        except queue.Empty as exc:
            raise MCPError("MCP response timeout") from exc
        if line is None:
            raise MCPError("MCP server exited")
        try:
            response = json.loads(line)
        except ValueError as exc:
            raise MCPError("Invalid MCP response") from exc
        if response.get("id") != self.sequence or response.get("jsonrpc") != "2.0":
            raise MCPError("Invalid MCP response identity")
        if "error" in response or "result" not in response:
            raise MCPError("MCP request rejected")
        return response["result"]

    def tools(self):
        return self.request("tools/list")["tools"]

    def call(self, name, arguments):
        self.calls += 1
        result = self.request("tools/call", {"name": name, "arguments": arguments})
        if result.get("isError"):
            raise MCPError("MCP tool returned error")
        return json.loads(result["content"][0]["text"])

    def __exit__(self, *_):
        if self.process:
            try:
                self.process.stdin.close()
                self.process.wait(timeout=.5)
            except (subprocess.TimeoutExpired, OSError):
                self.process.kill()
                self.process.wait()
            self.reader.join(timeout=1)
            self.process.stdout.close()
