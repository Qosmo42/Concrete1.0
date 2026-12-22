"""
Loaders for the supported dataset formats.

Every loader returns a list of *documents*. A document is either

    {"kind": "text", "text": "..."}                       plain prose
    {"kind": "chat", "messages": [{"role": ..., ...}]}    a conversation

Supported inputs
----------------
1. Plain text (.txt / .md)
   Paragraphs separated by a blank line become separate documents.

2. JSONL, one JSON object per line, in any of these shapes:
   {"text": "..."}                                       -> text document
   {"messages": [{"role": "user", "content": "..."}, ...]}  -> conversation
   {"question": "...", "answer": "..."}                  -> QA pair
   {"prompt": "...", "response": "..."}                  -> QA pair
   {"instruction": "...", "input": "...", "output": "..."} -> QA pair (Alpaca style)

3. JSON: a list of objects in any of the JSONL shapes above.

To train on your own domain, drop files in data/raw/ and add them to
`data.sources` in config/default.json.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ..chat_format import validate_messages

Document = dict[str, Any]


def _row_to_doc(row: dict[str, Any], where: str) -> Document:
    if "messages" in row:
        validate_messages(row["messages"])
        return {"kind": "chat", "messages": row["messages"]}
    if "question" in row and "answer" in row:
        q, a = row["question"], row["answer"]
    elif "prompt" in row and "response" in row:
        q, a = row["prompt"], row["response"]
    elif "instruction" in row and "output" in row:
        q = row["instruction"] + (("\n" + row["input"]) if row.get("input") else "")
        a = row["output"]
    elif "text" in row:
        return {"kind": "text", "text": str(row["text"])}
    else:
        raise ValueError(f"{where}: unrecognised record keys {sorted(row)}")
    return {"kind": "chat", "messages": [{"role": "user", "content": str(q)}, {"role": "assistant", "content": str(a)}]}


def load_text(path: Path) -> list[Document]:
    paragraphs = [p.strip() for p in path.read_text(encoding="utf-8").split("\n\n")]
    return [{"kind": "text", "text": " ".join(p.split())} for p in paragraphs if p]


def load_jsonl(path: Path) -> list[Document]:
    docs = []
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path}:{n}: invalid JSON ({exc})") from exc
        docs.append(_row_to_doc(row, f"{path}:{n}"))
    return docs


def load_json(path: Path) -> list[Document]:
    rows = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise ValueError(f"{path}: expected a JSON list")
    return [_row_to_doc(r, f"{path}[{i}]") for i, r in enumerate(rows)]


def load_source(path: Path, fmt: str = "auto") -> list[Document]:
    if not path.exists():
        raise FileNotFoundError(f"Data source not found: {path}")
    if fmt == "auto":
        fmt = {".txt": "text", ".md": "text", ".jsonl": "jsonl", ".json": "json"}.get(path.suffix.lower(), "text")
    loader = {"text": load_text, "jsonl": load_jsonl, "json": load_json, "qa": load_jsonl}.get(fmt)
    if loader is None:
        raise ValueError(f"Unknown format '{fmt}' for {path}")
    return loader(path)


def document_texts(doc: Document) -> list[str]:
    """All human-readable strings in a document (for tokenizer training)."""
    if doc["kind"] == "text":
        return [doc["text"]]
    from ..chat_format import conversation_texts

    return conversation_texts(doc["messages"])
