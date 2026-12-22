#!/usr/bin/env python3
"""One Memory, Two Assistants — ContextCon demo.

Two agents (different agent_id) share one Meko datapack. Agent A learns a
fact once; Agent B recalls it without being told again.

Modes:
  mock  (default)  local in-memory store with the same interface, so the
                   demo and tests run with no key and no quota spend.
  meko             set MEKO_API_KEY and MEKO_DATAPACK_ID; calls the hosted
                   Meko MCP endpoint (https://mcp.mekodata.ai/mcp) with
                   memory_add / context_search. The key is read from the
                   environment only and is never logged or returned.

Stdlib only. Run:  python3 app.py [--port 8765]
"""
import argparse
import json
import os
import re
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MEKO_MCP_URL = "https://mcp.mekodata.ai/mcp"
USER_AGENT = "one-memory-two-assistants/0.1"

STOP = set("the a an is are was were what who when where why how do does did "
           "my your his her its our their i you he she it we they me him them "
           "please tell about of to in on for and or 的 了 是 我 你 他 她 它 我们 你们 "
           "什么 谁 哪 吗 呢 请 告诉 关于".split())


def tokens(text):
    words = re.findall(r"[a-z0-9]+|[\u4e00-\u9fff]", text.lower())
    return [w for w in words if w not in STOP and len(w) > 1 or
            ("\u4e00" <= w <= "\u9fff")]


def overlap(query, text):
    q, t = set(tokens(query)), set(tokens(text))
    if not q or not t:
        return 0.0
    return len(q & t) / len(q)


class MockStore:
    """Same shape as the Meko store; keyword-overlap recall."""

    name = "mock"

    def __init__(self):
        self.memories = []  # {text, agent_id, ts}

    def add(self, text, agent_id):
        if any(m["text"] == text for m in self.memories):
            return {"stored": False, "reason": "duplicate"}
        self.memories.append({"text": text, "agent_id": agent_id,
                              "ts": time.time()})
        return {"stored": True}

    def search(self, query, agent_id, limit=5):
        scored = [(overlap(query, m["text"]), m) for m in self.memories]
        hits = [{"text": m["text"], "agent_id": m["agent_id"],
                 "score": round(s, 3)}
                for s, m in sorted(scored, key=lambda x: -x[0]) if s >= 0.34]
        for h in hits:
            h["rank"] = overlap(query, h["text"]) + (h["score"] or 0)
        hits.sort(key=lambda h: -h["rank"])
        return hits[:limit]

    def all(self):
        return list(self.memories)

    def reset(self):
        self.memories.clear()


class MekoStore:
    """Hosted Meko over MCP (streamable HTTP, JSON-RPC 2.0).

    Auth per Meko docs: Authorization: Bearer <key> plus a User-Agent
    header; Meko rejects requests without either. Tools used:
    memory_add, context_search, memory_get_all.
    """

    name = "meko"

    def __init__(self, api_key, datapack_id):
        self._key = api_key
        self.datapack_id = datapack_id
        self._session = None
        self._id = 0
        self._initialized = False

    def _post(self, payload):
        body = json.dumps(payload).encode()
        req = urllib.request.Request(MEKO_MCP_URL, data=body, method="POST")
        req.add_header("Authorization", "Bearer " + self._key)
        req.add_header("User-Agent", USER_AGENT)
        req.add_header("Content-Type", "application/json")
        req.add_header("Accept", "application/json, text/event-stream")
        if self._session:
            req.add_header("Mcp-Session-Id", self._session)
        with urllib.request.urlopen(req, timeout=90) as resp:
            sid = resp.headers.get("Mcp-Session-Id")
            if sid:
                self._session = sid
            raw = resp.read().decode("utf-8", "replace")
        return self._parse(raw)

    @staticmethod
    def _parse(raw):
        raw = raw.strip()
        if not raw:
            return {}
        if raw.startswith("{"):
            return json.loads(raw)
        result = {}
        for line in raw.splitlines():  # SSE framing
            if line.startswith("data:"):
                try:
                    result = json.loads(line[5:].strip())
                except json.JSONDecodeError:
                    pass
        return result

    def _ensure_init(self):
        if self._initialized:
            return
        self._id += 1
        self._post({"jsonrpc": "2.0", "id": self._id, "method": "initialize",
                    "params": {"protocolVersion": "2025-03-26",
                               "capabilities": {},
                               "clientInfo": {"name": "one-memory-two-assistants",
                                              "version": "0.1"}}})
        self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        self._initialized = True

    def call_tool(self, name, arguments):
        self._ensure_init()
        self._id += 1
        resp = self._post({"jsonrpc": "2.0", "id": self._id,
                           "method": "tools/call",
                           "params": {"name": name, "arguments": arguments}})
        if "error" in resp:
            raise RuntimeError(f"Meko tool {name} failed: "
                               f"{resp['error'].get('message', 'unknown')}")
        return resp.get("result", {})

    @staticmethod
    def _texts(result):
        out = []

        def walk(node):
            if isinstance(node, dict):
                if node.get("type") == "text" and isinstance(
                        node.get("text"), str):
                    out.append(node["text"])
                for v in node.values():
                    walk(v)
            elif isinstance(node, list):
                for v in node:
                    walk(v)

        walk(result)
        return out

    def add(self, text, agent_id):
        self.call_tool("memory_add", {"text": text, "agent_id": agent_id,
                                      "datapack_id": self.datapack_id,
                                      "conversation_id": __import__("uuid").uuid5(__import__("uuid").NAMESPACE_DNS, agent_id).hex})
        return {"stored": True}

    def search(self, query, agent_id, limit=5):
        result = self.call_tool("context_search",
                                {"query": query, "agent_id": agent_id,
                                 "datapack_id": self.datapack_id,
                                 "conversation_id": __import__("uuid").uuid5(__import__("uuid").NAMESPACE_DNS, agent_id).hex,
                                 "limit": limit})
        hits = []
        for text in self._texts(result):
            try:
                parsed = json.loads(text)
            except json.JSONDecodeError:
                hits.append({"text": text, "agent_id": "meko", "score": None})
                continue
            root = parsed.get("results", parsed) if isinstance(parsed, dict) else {}
            for bucket in ("memory", "knowledge_base", "conversation"):
                items = root.get(bucket) or []
                if isinstance(items, dict):
                    items = items.get("results") or items.get("hits") or []
                for item in items:
                    body = item.get("text") or item.get("content") or item.get("memory") or ""
                    if body:
                        hits.append({"text": body,
                                     "agent_id": item.get("agent_id", "meko"),
                                     "score": item.get("score")})
        for h in hits:
            h["rank"] = overlap(query, h["text"]) + (h["score"] or 0)
        hits.sort(key=lambda h: -h["rank"])
        return hits[:limit]

    def all(self):
        result = self.call_tool("memory_get_all",
                                {"datapack_id": self.datapack_id,
                                 "page": 1, "page_size": 100})
        rows = []
        for text in self._texts(result):
            try:
                parsed = json.loads(text)
            except json.JSONDecodeError:
                continue
            for item in parsed.get("memories", []) if isinstance(
                    parsed, dict) else []:
                rows.append({"text": item.get("text") or item.get("memory", ""),
                             "agent_id": item.get("agent_id", "meko")})
        return rows

    def reset(self):
        raise RuntimeError("reset is mock-only; live datapack is append-only "
                           "from this demo")


FACT_HINTS = (" is ", " are ", " likes ", " prefers ", " uses ", " runs on ",
              "是", "喜欢", "偏好", "用的是", "住在", "工作")


class Assistant:
    """Deterministic demo agent: recall first, learn facts, else ask.

    The point under test is the shared-memory workflow (steps, repeat
    questions, context size), not LLM quality; swap `reply` for a model
    call later without touching the store.
    """

    def __init__(self, agent_id, store, shared=True):
        self.agent_id = agent_id
        self.store = store
        self.shared = shared
        self.own = MockStore()  # baseline: private memory only
        self.metrics = {"turns": 0, "memory_hits": 0,
                        "clarifying_questions": 0, "facts_learned": 0,
                        "est_tokens": 0}

    @property
    def _store(self):
        return self.store if self.shared else self.own

    def reply(self, message):
        self.metrics["turns"] += 1
        hits = self._store.search(message, self.agent_id)
        is_question = message.strip().endswith(("?", "？")) or \
            message.strip().lower().startswith(
                ("what", "who", "when", "where", "how", "which"))
        if hits and (is_question or hits[0]["score"] is None or
                     hits[0]["score"] >= 0.5):
            self.metrics["memory_hits"] += 1
            top = hits[0]
            answer = (f"From shared memory (learned by {top['agent_id']}): "
                      f"{top['text']}")
            kind = "recall"
        elif not is_question and (any(h in message.lower()
                                      for h in FACT_HINTS) or
                                  len(message.split()) >= 3):
            res = self._store.add(message.strip(), self.agent_id)
            if res.get("stored"):
                self.metrics["facts_learned"] += 1
            answer = "Got it — saved to shared memory. The other assistant " \
                     "will know this too." if self.shared else \
                     "Got it — saved to my private notes."
            kind = "learn"
        else:
            self.metrics["clarifying_questions"] += 1
            answer = ("I don't have that in memory yet — could you tell me? "
                      "Once you do, it will be remembered.")
            kind = "clarify"
        # Rough context-size proxy: chars/4 over prompt + recalled text.
        ctx = message + "".join(h["text"] for h in hits) + answer
        self.metrics["est_tokens"] += max(1, len(ctx) // 4)
        return {"agent_id": self.agent_id, "kind": kind, "answer": answer,
                "hits": hits, "metrics": dict(self.metrics)}


def make_store():
    key = os.environ.get("MEKO_API_KEY", "").strip()
    datapack = os.environ.get("MEKO_DATAPACK_ID", "").strip()
    if key and datapack:
        return MekoStore(key, datapack)
    return MockStore()


class Demo:
    def __init__(self, store=None):
        self.store = store or make_store()
        self.agents = {
            "agent-a": Assistant("agent-a", self.store),
            "agent-b": Assistant("agent-b", self.store),
        }

    def state(self):
        try:
            memories = self.store.all()
        except Exception as exc:  # live read failure: show, don't crash
            memories = [{"text": f"(memory list unavailable: {exc})",
                         "agent_id": "-"}]
        return {"mode": self.store.name, "memories": memories,
                "agents": {k: v.metrics for k, v in self.agents.items()}}


DEMO = Demo()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, code, body, ctype="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(
            body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            page = (ROOT / "static" / "index.html").read_bytes()
            self._send(200, page, "text/html; charset=utf-8")
        elif self.path == "/api/state":
            self._send(200, DEMO.state())
        elif self.path == "/api/health":
            self._send(200, {"ok": True, "mode": DEMO.store.name})
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self._send(400, {"error": "bad json"})
        try:
            if self.path == "/api/chat":
                agent = DEMO.agents.get(payload.get("agent", ""))
                message = str(payload.get("message", "")).strip()
                if not agent or not message:
                    return self._send(400, {"error": "agent and message "
                                                     "required"})
                self._send(200, agent.reply(message))
            elif self.path == "/api/reset":
                DEMO.store.reset()
                for a in DEMO.agents.values():
                    a.metrics = {k: 0 for k in a.metrics}
                self._send(200, DEMO.state())
            else:
                self._send(404, {"error": "not found"})
        except Exception as exc:
            self._send(502, {"error": str(exc)})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1")
    args = ap.parse_args()
    print(f"mode={DEMO.store.name} http://{args.host}:{args.port}/")
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()
