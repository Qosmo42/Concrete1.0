"""ClobrLM v1.0 Mid-Thought <clir> Token Interceptor: Inline Deterministic VM Execution, 1-Turn Fuzzy Self-Repair & ClobrSeal SFT Minting."""
from __future__ import annotations

import difflib
import hashlib
import json
import math
from pathlib import Path
import re
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

from .clir import ClobrVM

OPEN_TAG = "<clir>"
CLOSE_TAG = "</clir>"

KNOWN_CLIR_OPS = (
    "?assert", "!emit", "dup", "drop", "swap", "over", "dot", "norm2", "cos_sim",
    "sqrt", "abs", "exp", "ln", "sin", "cos", "round", "sum", "mean", "vadd", "vsub", "vscale", "softmax",
)


def attempt_one_turn_clir_repair(raw_code: str) -> str:
    """Deterministic 1-turn compiler self-repair for malformed `<clir>` spans."""
    code = raw_code.strip()
    code = re.sub(r"^`+|`+$", "", code).strip()
    code = re.sub(r"\s*=>.*$", "", code).strip()
    code = re.sub(r"[=;]+$", "", code).strip()

    m_infix = re.match(r"^\s*(-?\d+(?:\.\d+)?)\s*([+\-*/^])\s*(-?\d+(?:\.\d+)?)\s*$", code)
    if m_infix:
        a, op, b = m_infix.groups()
        return f"{a} {b} {op} !emit"

    code = re.sub(r"={3,}", "==", code)
    code = re.sub(r"(?<!\?)\bassert\b", "?assert", code)
    code = re.sub(r"(?<!!)\bemit\b", "!emit", code)

    fixed_toks: List[str] = []
    for tok in code.split():
        if tok.startswith(("?", "!")) and tok not in ("?assert", "!emit", "!="):
            m = difflib.get_close_matches(tok, ["?assert", "!emit"], n=1, cutoff=0.6)
            tok = m[0] if m else tok
        elif tok.isalpha() and tok not in KNOWN_CLIR_OPS and tok not in ("true", "false", "min", "max", "mod"):
            m = difflib.get_close_matches(tok, KNOWN_CLIR_OPS, n=1, cutoff=0.75)
            tok = m[0] if m else tok
        fixed_toks.append(tok)

    code = " ".join(fixed_toks)
    code = re.sub(r"(?<!\bdup\s)(-?\d+(?:\.\d+)?\s+==\s+\?assert)", r"dup \1", code)
    if "!emit" not in code:
        code = f"{code} !emit"
    return code


def format_clir_value(val: Any) -> str:
    """Format verified ClobrVM output cleanly for inline token-stream injection (`⊨ value`)."""
    if isinstance(val, bool):
        return "true" if val else "false"
    if isinstance(val, int):
        return str(val)
    if isinstance(val, float):
        if math.isfinite(val) and abs(val - round(val)) < 1e-9:
            return str(int(round(val)))
        return f"{val:.6g}"
    if isinstance(val, list):
        inner = ", ".join(format_clir_value(v) for v in val[:16])
        return f"[{inner}]"
    return str(val)


class ClobrMidThoughtInterceptor:
    """Monitors live autoregressive token decoding, executes <clir>...</clir> inline via ClobrVM, and injects ` ⊨ value`."""

    def __init__(
        self,
        prompt: str,
        corpus_path: Optional[Path] = None,
        parent_seal: str = "0" * 32,
        repair_fn: Optional[Callable[[str, str], Optional[str]]] = None,
        max_interceptions: int = 6,
    ) -> None:
        self.prompt = prompt
        self.corpus_path = Path(corpus_path) if corpus_path else None
        self.head_seal = parent_seal
        self.repair_fn = repair_fn
        self.max_interceptions = max_interceptions
        self.cursor = 0
        self.events: List[Dict[str, Any]] = []

    def inspect_and_intercept(self, decoded_text: str) -> Optional[Tuple[str, Dict[str, Any]]]:
        if len(self.events) >= self.max_interceptions:
            return None
        start = decoded_text.find(OPEN_TAG, self.cursor)
        if start < 0:
            self.cursor = max(self.cursor, max(0, len(decoded_text) - len(OPEN_TAG)))
            return None
        end = decoded_text.find(CLOSE_TAG, start + len(OPEN_TAG))
        if end < 0:
            return None

        close_end = end + len(CLOSE_TAG)
        raw_code = decoded_text[start + len(OPEN_TAG) : end].strip()
        self.cursor = close_end

        t0 = time.perf_counter()
        vm = ClobrVM()
        repaired = False
        active_code = raw_code
        err_msg = ""

        try:
            val, meta = vm.eval(active_code)
            verified = True
        except Exception as exc:
            err_msg = str(exc)
            verified = False
            val = None
            meta = {"tokens": 0, "fuel": vm.fuel, "assertions_passed": 0}

            # Stage 1: Fast deterministic 1-turn compiler self-repair
            det_cand = attempt_one_turn_clir_repair(raw_code)
            try:
                val, meta = ClobrVM().eval(det_cand)
                active_code = det_cand
                verified = True
                repaired = True
                err_msg = ""
            except Exception as exc_det:
                err_msg = str(exc_det)
                # Stage 2: Optional external repair callback
                if self.repair_fn is not None:
                    cand = self.repair_fn(raw_code, err_msg)
                    if cand:
                        m = re.search(r"<clir>(.*?)</clir>", cand, flags=re.DOTALL)
                        clean_cand = (m.group(1) if m else cand).strip()
                        try:
                            val, meta = ClobrVM().eval(clean_cand)
                            active_code = clean_cand
                            verified = True
                            repaired = True
                            err_msg = ""
                        except Exception as exc2:
                            err_msg = str(exc2)

        vm_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        if verified:
            val_str = format_clir_value(val)
            injected_text = f" \u22a8 {val_str}"
        else:
            val_str = f"ERR({err_msg[:48]})"
            injected_text = f" \u22ad {val_str}"

        self.cursor = close_end + len(injected_text)

        seal_payload = json.dumps(
            {
                "parent": self.head_seal,
                "prompt_sha": hashlib.sha256(self.prompt.encode("utf-8")).hexdigest()[:16],
                "clir": active_code,
                "result": val_str,
                "verified": verified,
                "assertions": meta.get("assertions_passed", 0),
            },
            sort_keys=True,
        ).encode("utf-8")
        seal = hashlib.blake2b(seal_payload, digest_size=16).hexdigest()
        if verified:
            self.head_seal = seal

        event = {
            "index": len(self.events) + 1,
            "verified": verified,
            "self_repaired": repaired,
            "raw_clir": raw_code,
            "clir": active_code,
            "value": val,
            "formatted_value": val_str,
            "injected_span": injected_text,
            "tokens": meta.get("tokens", 0),
            "fuel": meta.get("fuel", 0),
            "assertions_passed": meta.get("assertions_passed", 0),
            "vm_ms": vm_ms,
            "seal": seal,
            "error": err_msg,
        }
        self.events.append(event)
        return injected_text, event

    def finalize_sft_trajectories(self, full_generated_text: str) -> int:
        if self.corpus_path is None:
            return 0
        self.corpus_path.parent.mkdir(parents=True, exist_ok=True)
        minted = 0
        with self.corpus_path.open("a", encoding="utf-8") as fh:
            for ev in self.events:
                if not ev.get("verified"):
                    continue
                row = {
                    "ts": round(time.time(), 3),
                    "engine": "clobrlm-v1.0.0-midthought",
                    "prompt": self.prompt,
                    "clir": ev["clir"],
                    "vm_result": ev["value"],
                    "injected_span": ev["injected_span"].strip(),
                    "assertions_passed": ev["assertions_passed"],
                    "fuel": ev["fuel"],
                    "self_repaired": ev["self_repaired"],
                    "completion": full_generated_text,
                    "seal": ev["seal"],
                }
                fh.write(json.dumps(row, ensure_ascii=False) + "\n")
                minted += 1
        return minted
