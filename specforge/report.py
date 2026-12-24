"""Human-readable run report."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Dict


def _ppl(x):
    return f"{math.exp(x):.2f}" if x is not None else "—"


def _f(x):
    return f"{x:.4f}" if x is not None else "—"


def write_report(meta: Dict[str, Any], path: Path) -> None:
    v = meta.get("verdict")
    headline = {
        "improved": "✅ The tuned model fits your data better than the base model. Use the adapter.",
        "no-gain": "⚠️ Tuning did not measurably beat the base model. Keep the base model "
                   "(optionally with a system prompt), or add more / cleaner data and retry.",
        "no-eval": "ℹ️ No held-out set, so improvement could not be measured.",
    }.get(v, "")

    p = meta["plan"]
    lines = [
        "# SpecForge run report",
        "",
        headline,
        "",
        "## Summary",
        "",
        "| | |",
        "|---|---|",
        f"| Base model | `{meta['base_model']}` |",
        f"| Dataset | `{meta['data_path']}` |",
        f"| Train / eval examples | {meta['n_train']} / {meta['n_eval']} |",
        f"| Method | {p['method'].upper()} (r={p['lora_r']}, alpha={p['lora_alpha']}) |",
        f"| Epochs / LR / max tokens | {p['epochs']} / {p['learning_rate']} / {p['max_seq_len']} |",
        f"| Hardware | {meta['hardware']['device']} — {meta['hardware']['name']} |",
        f"| Base eval loss (ppl) | {_f(meta.get('base_eval_loss'))} ({_ppl(meta.get('base_eval_loss'))}) |",
        f"| Tuned eval loss (ppl) | {_f(meta.get('tuned_eval_loss'))} ({_ppl(meta.get('tuned_eval_loss'))}) |",
        f"| Training time | {meta.get('train_runtime_s', 0)} s |",
        "",
        "## Data checks",
        "",
        "```",
        f"format: {meta['data_report']['schema']}",
        f"records: {meta['data_report']['total_raw']}, usable: {meta['data_report']['kept']}",
        f"dropped empty/invalid/duplicate/no-answer: {meta['data_report']['dropped_empty']}/"
        f"{meta['data_report']['dropped_invalid']}/{meta['data_report']['dropped_duplicates']}/"
        f"{meta['data_report']['dropped_no_assistant']}",
        "```",
    ]
    for w in meta["data_report"].get("warnings", []):
        lines.append(f"- ⚠️ {w}")

    if meta.get("samples"):
        lines += ["", "## Before / after on held-out examples", ""]
        for i, s in enumerate(meta["samples"], 1):
            lines += [
                f"### Example {i}",
                "",
                f"**Prompt:** {s['prompt']}",
                "",
                f"**Reference:** {s['reference']}",
                "",
                f"**Base model:** {s.get('base', '')}",
                "",
                f"**Tuned model:** {s.get('tuned', '')}",
                "",
            ]

    lines += [
        "## Next steps",
        "",
        f"- Chat with it: `specforge chat {Path(meta['adapter_dir']).parent}`",
        f"- Merge into a standalone model: `specforge merge {Path(meta['adapter_dir']).parent}`",
        f"- Export for Ollama / llama.cpp: `specforge export {Path(meta['adapter_dir']).parent} --llama-cpp /path/to/llama.cpp`",
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")
