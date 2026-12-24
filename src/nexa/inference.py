"""Adaptadores de conversación por HTTP de bucle local."""
import json
from typing import Protocol
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Redirección del motor local rechazada")


class Engine(Protocol):
    def reply(self, messages: list[dict]) -> str: ...


class Local:
    def __init__(self, model=None, llama=False):
        self.model = model
        self.llama = llama
        self.base = "http://127.0.0.1:" + ("8080" if llama else "11434")
        self.http = build_opener(ProxyHandler({}), NoRedirect())

    def request(self, path, data=None):
        body = json.dumps(data).encode() if data else None
        req = Request(self.base + path, body, {"Content-Type": "application/json"})
        with self.http.open(req, timeout=90) as response:
            return json.load(response)

    def select_model(self, names):
        if not names:
            raise ValueError(
                f"Ollama responde en {self.base}, pero no tiene modelos. "
                "Ejecuta ollama pull qwen3.5:2b y luego vuelve a iniciar NEXA.")
        choice = self.model or next(
            (n for n in ("qwen3.5:2b", "granite4.1:3b", "qwen3.5:4b") if n in names), None)
        if choice not in names or "cloud" in choice.lower():
            raise ValueError(f"Elige --model con una etiqueta local de {names}")
        self.model = choice

    def reply(self, messages):
        if self.llama:
            result = self.request("/v1/chat/completions", dict(
                messages=messages, model=self.model or "local", stream=False, max_tokens=256))
            return result["choices"][0]["message"]["content"]
        if not self.model:
            names = [m["name"] for m in self.request("/api/tags")["models"]]
            self.select_model(names)
        if "cloud" in self.model.lower():
            raise ValueError("Usa un modelo local")
        result = self.request("/api/chat", dict(
            messages=messages, model=self.model, stream=False, keep_alive=0,
            options={"num_ctx": 2048, "num_predict": 256}, think=False))
        return result["message"]["content"]
