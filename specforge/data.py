"""Dataset loading, schema auto-detection, validation and normalization.

Every supported input is normalized to a list of chat conversations:
    {"messages": [{"role": "system"|"user"|"assistant", "content": str}, ...]}
or, for raw-text corpora:
    {"text": str}

Pure Python on purpose: this module must work without torch so that
`specforge inspect` is instant and testable anywhere.
"""

from __future__ import annotations

import csv
import hashlib
import json
import random
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# Column aliases, checked in order. First pair that matches wins.
PAIR_ALIASES: List[Tuple[str, str]] = [
    ("instruction", "output"),
    ("instruction", "response"),
    ("prompt", "completion"),
    ("prompt", "response"),
    ("question", "answer"),
    ("input", "output"),
    ("input", "target"),
    ("query", "response"),
    ("source", "target"),
    ("text", "label"),
    ("user", "assistant"),
]
CONTEXT_KEYS = ("input", "context")
SYSTEM_KEYS = ("system", "system_prompt")
ROLE_MAP = {
    "human": "user", "user": "user", "prompter": "user",
    "gpt": "assistant", "assistant": "assistant", "bot": "assistant", "model": "assistant",
    "system": "system",
}


class DataError(ValueError):
    pass


# --------------------------------------------------------------------------- loading

def load_records(path: str) -> List[Dict[str, Any]]:
    """Load raw records from .jsonl / .json / .csv / .tsv / .parquet / a directory / hf:<name>."""
    if path.startswith("hf:"):
        return _load_hf(path[3:])

    p = Path(path).expanduser()
    if not p.exists():
        raise DataError(f"Dataset not found: {p}")
    if p.is_dir():
        records: List[Dict[str, Any]] = []
        files = sorted(f for f in p.rglob("*") if f.suffix.lower() in {".jsonl", ".json", ".csv", ".tsv", ".parquet", ".txt"})
        if not files:
            raise DataError(f"No supported data files in directory {p}")
        for f in files:
            records.extend(load_records(str(f)))
        return records

    suffix = p.suffix.lower()
    if suffix == ".jsonl":
        out = []
        with p.open(encoding="utf-8") as fh:
            for i, line in enumerate(fh, 1):
                line = line.strip()
                if not line:
                    continue
                try:
                    out.append(json.loads(line))
                except json.JSONDecodeError as e:
                    raise DataError(f"{p}:{i}: invalid JSON ({e.msg})") from e
        return out
    if suffix == ".json":
        with p.open(encoding="utf-8") as fh:
            obj = json.load(fh)
        if isinstance(obj, dict):
            # {"data": [...]} or {"train": [...]} style
            for key in ("data", "train", "examples", "records"):
                if isinstance(obj.get(key), list):
                    return obj[key]
            raise DataError(f"{p}: top-level JSON object has no list under data/train/examples/records")
        return obj
    if suffix in (".csv", ".tsv"):
        delim = "\t" if suffix == ".tsv" else ","
        with p.open(encoding="utf-8", newline="") as fh:
            return [dict(r) for r in csv.DictReader(fh, delimiter=delim)]
    if suffix == ".parquet":
        try:
            import pandas as pd
        except ImportError as e:
            raise DataError("Reading parquet needs pandas + pyarrow: pip install 'specforge[data]'") from e
        return pd.read_parquet(p).to_dict(orient="records")
    if suffix == ".txt":
        text = p.read_text(encoding="utf-8")
        # Blank-line separated chunks become raw-text training docs.
        chunks = [c.strip() for c in text.split("\n\n") if c.strip()]
        return [{"text": c} for c in chunks]
    raise DataError(f"Unsupported file type: {suffix}")


def _load_hf(name: str) -> List[Dict[str, Any]]:
    try:
        from datasets import load_dataset
    except ImportError as e:
        raise DataError("Loading hf: datasets needs `pip install 'specforge[data]'`") from e
    split = "train"
    if ":" in name:
        name, split = name.split(":", 1)
    return [dict(r) for r in load_dataset(name, split=split)]


# --------------------------------------------------------------------------- schema

def detect_schema(rec: Dict[str, Any]) -> str:
    """Return a schema id for a single record."""
    keys = {k.lower(): k for k in rec.keys()}
    if "messages" in keys and isinstance(rec[keys["messages"]], list):
        return "messages"
    if "conversations" in keys and isinstance(rec[keys["conversations"]], list):
        return "sharegpt"
    for a, b in PAIR_ALIASES:
        if a in keys and b in keys:
            return f"pair:{a}/{b}"
    if "text" in keys:
        return "text"
    raise DataError(
        f"Could not recognize record format. Keys: {sorted(rec.keys())}. "
        "Expected one of: messages, conversations, instruction/output, prompt/completion, "
        "question/answer, input/output, text. Or pass --prompt-col/--response-col."
    )


def _s(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v != v:  # NaN from pandas
        return ""
    return v if isinstance(v, str) else json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else str(v)


def normalize_record(
    rec: Dict[str, Any],
    system_prompt: Optional[str] = None,
    prompt_col: Optional[str] = None,
    response_col: Optional[str] = None,
) -> Dict[str, Any]:
    """Convert one raw record into {"messages": [...]} or {"text": ...}."""
    keys = {k.lower(): k for k in rec.keys()}

    if prompt_col and response_col:
        if prompt_col not in rec or response_col not in rec:
            raise DataError(f"Columns {prompt_col!r}/{response_col!r} not in record keys {sorted(rec)}")
        msgs = [{"role": "user", "content": _s(rec[prompt_col])},
                {"role": "assistant", "content": _s(rec[response_col])}]
        return _with_system({"messages": msgs}, system_prompt)

    schema = detect_schema(rec)

    if schema == "messages":
        msgs = []
        for m in rec[keys["messages"]]:
            role = ROLE_MAP.get(str(m.get("role", "")).lower())
            if role is None:
                raise DataError(f"Unknown role {m.get('role')!r} in messages")
            msgs.append({"role": role, "content": _s(m.get("content"))})
        return _with_system({"messages": msgs}, system_prompt)

    if schema == "sharegpt":
        msgs = []
        for m in rec[keys["conversations"]]:
            role = ROLE_MAP.get(str(m.get("from", m.get("role", ""))).lower())
            if role is None:
                raise DataError(f"Unknown speaker {m.get('from')!r} in conversations")
            msgs.append({"role": role, "content": _s(m.get("value", m.get("content")))})
        return _with_system({"messages": msgs}, system_prompt)

    if schema.startswith("pair:"):
        a, b = schema[5:].split("/")
        prompt = _s(rec[keys[a]])
        # Alpaca style: instruction + optional input/context
        if a == "instruction":
            for ck in CONTEXT_KEYS:
                if ck in keys and _s(rec[keys[ck]]).strip():
                    prompt = f"{prompt}\n\n{_s(rec[keys[ck]])}"
                    break
        msgs = [{"role": "user", "content": prompt},
                {"role": "assistant", "content": _s(rec[keys[b]])}]
        sys_in_rec = next((_s(rec[keys[k]]) for k in SYSTEM_KEYS if k in keys and _s(rec[keys[k]]).strip()), None)
        return _with_system({"messages": msgs}, system_prompt or sys_in_rec)

    return {"text": _s(rec[keys["text"]])}


def _with_system(ex: Dict[str, Any], system_prompt: Optional[str]) -> Dict[str, Any]:
    if system_prompt and not any(m["role"] == "system" for m in ex["messages"]):
        ex["messages"].insert(0, {"role": "system", "content": system_prompt})
    return ex


# --------------------------------------------------------------------------- validation

@dataclass
class DataReport:
    total_raw: int = 0
    kept: int = 0
    schema: str = ""
    dropped_empty: int = 0
    dropped_invalid: int = 0
    dropped_duplicates: int = 0
    dropped_no_assistant: int = 0
    char_len_p50: int = 0
    char_len_p95: int = 0
    char_len_max: int = 0
    warnings: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return self.__dict__.copy()

    def pretty(self) -> str:
        lines = [
            f"  format detected     : {self.schema}",
            f"  records in file     : {self.total_raw}",
            f"  usable examples     : {self.kept}",
            f"  dropped (empty)     : {self.dropped_empty}",
            f"  dropped (invalid)   : {self.dropped_invalid}",
            f"  dropped (duplicate) : {self.dropped_duplicates}",
            f"  dropped (no answer) : {self.dropped_no_assistant}",
            f"  length chars p50/p95/max : {self.char_len_p50} / {self.char_len_p95} / {self.char_len_max}",
        ]
        for w in self.warnings:
            lines.append(f"  ! {w}")
        return "\n".join(lines)


def example_text(ex: Dict[str, Any]) -> str:
    if "text" in ex:
        return ex["text"]
    return "\n".join(m["content"] for m in ex["messages"])


def prepare_dataset(
    path: str,
    system_prompt: Optional[str] = None,
    prompt_col: Optional[str] = None,
    response_col: Optional[str] = None,
    dedupe: bool = True,
) -> Tuple[List[Dict[str, Any]], DataReport]:
    """Load + normalize + clean. Returns (examples, report)."""
    raw = load_records(path)
    rep = DataReport(total_raw=len(raw))
    if not raw:
        raise DataError("Dataset is empty")

    schemas = {}
    examples: List[Dict[str, Any]] = []
    seen = set()
    for rec in raw:
        if not isinstance(rec, dict):
            rep.dropped_invalid += 1
            continue
        try:
            ex = normalize_record(rec, system_prompt, prompt_col, response_col)
        except DataError:
            rep.dropped_invalid += 1
            continue
        sch = "text" if "text" in ex else (detect_schema(rec) if not (prompt_col and response_col) else f"pair:{prompt_col}/{response_col}")
        schemas[sch] = schemas.get(sch, 0) + 1

        if "text" in ex:
            if not ex["text"].strip():
                rep.dropped_empty += 1
                continue
        else:
            if any(not m["content"].strip() for m in ex["messages"] if m["role"] != "system"):
                rep.dropped_empty += 1
                continue
            if not any(m["role"] == "assistant" for m in ex["messages"]):
                rep.dropped_no_assistant += 1
                continue

        if dedupe:
            h = hashlib.sha1(json.dumps(ex, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
            if h in seen:
                rep.dropped_duplicates += 1
                continue
            seen.add(h)
        examples.append(ex)

    rep.kept = len(examples)
    rep.schema = ", ".join(f"{k} ({v})" for k, v in sorted(schemas.items(), key=lambda kv: -kv[1])) or "unknown"
    if examples:
        lens = sorted(len(example_text(e)) for e in examples)
        rep.char_len_p50 = lens[len(lens) // 2]
        rep.char_len_p95 = lens[min(len(lens) - 1, int(len(lens) * 0.95))]
        rep.char_len_max = lens[-1]

    if rep.kept == 0:
        raise DataError("No usable examples after cleaning.\n" + rep.pretty())
    if rep.kept < 50:
        rep.warnings.append(f"Only {rep.kept} examples — expect limited gains; 200+ is a sensible minimum, 1000+ is better.")
    if rep.dropped_duplicates > 0.2 * rep.total_raw:
        rep.warnings.append("More than 20% duplicates — check how the dataset was exported.")
    if len(schemas) > 1:
        rep.warnings.append("Mixed record formats detected; all were normalized to chat messages.")
    return examples, rep


def train_eval_split(
    examples: List[Dict[str, Any]], eval_ratio: float = 0.1, seed: int = 42, max_eval: int = 500
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Shuffle and hold out an evaluation set (at least 1 example when possible)."""
    items = list(examples)
    random.Random(seed).shuffle(items)
    if len(items) < 2:
        return items, []
    n_eval = max(1, min(max_eval, int(round(len(items) * eval_ratio))))
    n_eval = min(n_eval, len(items) - 1)
    return items[n_eval:], items[:n_eval]
