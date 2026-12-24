"""Sólides official candidate MCP client (JSON-RPC over HTTP, zero login)."""
from __future__ import annotations

import json
import re
import time
from datetime import UTC, datetime
from typing import Any

import requests

from vagaxcore import __version__
from vagaxcore.core.query_catalog import queries_for_source
from vagaxcore.sources.retry import retry_call

URL = "https://mcp.solides.com.br/ats/candidate"
PROTOCOL = "2025-06-18"
PAGE_SIZE = 50
JOB_TYPES = {
    "clt": "vacancy_type_effective",
    "pj": "vacancy_legal_entity",
    "temporario": "vacancy_type_temporary",
    "temporário": "vacancy_type_temporary",
    "estagio": "vacancy_type_internship",
    "estágio": "vacancy_type_internship",
    "jovem aprendiz": "vacancy_type_apprentice",
    "aprendiz": "vacancy_type_apprentice",
    "freelancer": "vacancy_type_freelancer",
}


class Client:
    """Minimal JSON-RPC client for the Sólides public candidate MCP endpoint."""

    def __init__(self, url: str = URL, post=None):
        self.url = url
        self._post = post or requests.Session().post
        self._id = 0
        self._headers = {
            "Accept": "application/json, text/event-stream",
            "Content-Type": "application/json",
        }
        self._rpc(
            "initialize",
            {
                "protocolVersion": PROTOCOL,
                "capabilities": {},
                "clientInfo": {"name": "vagaxcore", "version": __version__},
            },
        )
        self._headers["MCP-Protocol-Version"] = PROTOCOL
        self._rpc("notifications/initialized", {}, notify=True)

    def _rpc(self, method: str, params: dict[str, Any], notify: bool = False) -> dict[str, Any]:
        self._id += 1
        body: dict[str, Any] = {"jsonrpc": "2.0", "method": method, "params": params}
        if not notify:
            body["id"] = self._id
        response = self._post(self.url, json=body, headers=self._headers, timeout=25)
        response.raise_for_status()
        session = response.headers.get("mcp-session-id")
        if session:
            self._headers["mcp-session-id"] = session
        if notify:
            return {}
        text = response.content.decode("utf-8")
        if "event-stream" in response.headers.get("content-type", ""):
            data_lines = [line[5:] for line in text.splitlines() if line.startswith("data:")]
            text = data_lines[-1] if data_lines else "{}"
        message = json.loads(text)
        if "error" in message:
            raise RuntimeError(str(message["error"])[:200])
        return message["result"]

    def call(self, tool: str, arguments: dict[str, Any]) -> dict[str, Any]:
        result = self._rpc("tools/call", {"name": tool, "arguments": arguments})
        text = result["content"][0]["text"]
        if result.get("isError") or not text.lstrip().startswith("{"):
            raise RuntimeError(text[:200])
        return json.loads(text)


def _description(item: dict[str, Any]) -> str:
    parts = [str(item.get("descricao") or "").strip()]
    for label, key in (("Requisitos e habilidades", "habilidades"), ("Benefícios", "beneficios")):
        if item.get(key):
            parts.append(f"{label}: {item[key]}")
    if "exclusiva" in str(item.get("pcd") or "").lower():
        parts.append("Vaga exclusiva para PcD.")
    return "\n\n".join(part for part in parts if part)


def to_job(item: dict[str, Any]) -> dict[str, Any]:
    """Normalize a Sólides MCP vacancy dict into a VagaXcore job record."""
    contracts = [part.strip().lower() for part in str(item.get("contrato") or "").split(",") if part.strip()]
    pcd = str(item.get("pcd") or "").lower()
    salary = str(item.get("salario") or "")
    raw_id = str(item.get("id") or "").strip()
    url = str(item.get("link_candidatura") or "").split("?", 1)[0]
    posted = str(item.get("publicado_em") or "").strip()
    job: dict[str, Any] = {
        "id": f"solides_{raw_id}",
        "source": "Sólides",
        "title": str(item.get("titulo") or "").strip(),
        "company": str(item.get("empresa") or "").strip(),
        "location": str(item.get("local") or "").replace("/", ", "),
        "modality": str(item.get("modalidade") or ""),
        "description": _description(item),
        "url": url,
        "posted_at": posted,
        "last_checked_at": datetime.now(UTC).isoformat(),
        "check_source": "Sólides MCP: buscar_vagas",
        "pwd": "pcd" in pcd,
        "job_type": JOB_TYPES.get(contracts[0], "") if len(contracts) == 1 else "",
    }
    if salary and salary != "Não informado":
        job["salary"] = salary
    if raw_id:
        job["requisition_id"] = raw_id
        job["requisition_source"] = "Sólides"
    if posted:
        job["publication_evidence"] = {
            "value": posted,
            "basis": "employer_publication",
            "confidence": "medium",
            "source": "Sólides MCP: publicado_em",
            "url": url,
        }
    return job


def fetch(config: dict[str, Any], client: Client | None = None, sleep=time.sleep) -> list[dict[str, Any]]:
    source = config.get("sources", {}).get("solides", {})
    max_pages = int(source.get("max_pages", 0))
    client = client or Client()
    jobs: dict[str, dict[str, Any]] = {}
    for query in queries_for_source(config, "solides"):
        page = 1
        while True:
            try:
                data = retry_call(
                    lambda q=query, p=page: client.call(
                        "buscar_vagas", {"title": q, "page": p, "take": PAGE_SIZE}
                    ),
                    "Solides",
                )
            except Exception as error:
                print(f"  [Solides] erro em '{query}' p{page}: {type(error).__name__}")
                break
            items = data.get("vagas") or []
            for item in items:
                job = to_job(item)
                jobs.setdefault(job["id"], job)
            sleep(source.get("delay_seconds", 0.5))
            total_pages = int(data.get("total_paginas") or 1)
            if not items or page >= total_pages or (max_pages and page >= max_pages):
                break
            page += 1
    return list(jobs.values())


_CLIENT: Client | None = None


def fetch_detail(url: str) -> dict[str, Any] | None:
    """Fetch full posting text from the Sólides MCP endpoint."""
    global _CLIENT
    found = re.search(r"/vaga/(\d+)$", url)
    if not found:
        return None
    _CLIENT = _CLIENT or Client()
    item = _CLIENT.call("detalhar_vaga", {"id": found.group(1)})
    return {"description": _description(item)} if item.get("descricao") else None
