"""Command-line interface.

    specforge inspect data.jsonl
    specforge train  --model Qwen/Qwen2.5-1.5B-Instruct --data data.jsonl
    specforge chat   runs/specialized
    specforge merge  runs/specialized
    specforge export runs/specialized --llama-cpp ~/llama.cpp --quant q4_k_m
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import __version__


def _load_config(path: str) -> dict:
    import yaml

    with open(path, encoding="utf-8") as fh:
        cfg = yaml.safe_load(fh) or {}
    return {k.replace("-", "_"): v for k, v in cfg.items()}


def cmd_inspect(a) -> int:
    from .data import DataError, prepare_dataset, train_eval_split

    try:
        ex, rep = prepare_dataset(a.data, a.system, a.prompt_col, a.response_col)
    except DataError as e:
        print(f"✗ {e}", file=sys.stderr)
        return 1
    print(f"Dataset: {a.data}")
    print(rep.pretty())
    tr, ev = train_eval_split(ex)
    print(f"  default split       : {len(tr)} train / {len(ev)} eval")
    print("\nFirst normalized example:")
    print(json.dumps(ex[0], ensure_ascii=False, indent=2)[:2000])
    return 0


def cmd_train(a) -> int:
    from .train import run

    cfg = _load_config(a.config) if a.config else {}

    def pick(name, default=None):
        v = getattr(a, name, None)
        return v if v is not None else cfg.get(name, default)

    model, data = pick("model"), pick("data")
    if not model or not data:
        print("✗ --model and --data are required (or set them in --config)", file=sys.stderr)
        return 2

    quant = cfg.get("quantize")
    if a.qlora:
        quant = True
    if a.no_quant:
        quant = False

    overrides = {
        "epochs": pick("epochs"),
        "learning_rate": pick("lr"),
        "lora_r": pick("lora_r"),
        "lora_alpha": pick("lora_alpha"),
        "batch_size": pick("batch_size"),
        "grad_accum": pick("grad_accum"),
        "max_seq_len": pick("max_seq_len"),
        "quantize": quant,
    }
    run(
        model_id=model,
        data_path=data,
        output_dir=pick("output", "runs/specialized"),
        system_prompt=pick("system"),
        prompt_col=pick("prompt_col"),
        response_col=pick("response_col"),
        eval_ratio=pick("eval_ratio", 0.1),
        eval_path=pick("eval_data"),
        overrides=overrides,
        n_samples=pick("samples", 3),
        merge=bool(a.merge or cfg.get("merge")),
        seed=pick("seed", 42),
        trust_remote_code=bool(a.trust_remote_code or cfg.get("trust_remote_code")),
        dry_run=a.dry_run,
    )
    return 0


def cmd_chat(a) -> int:
    from .chat import repl

    repl(a.path, system=a.system, base=a.base, max_new_tokens=a.max_new_tokens,
         temperature=a.temperature, trust_remote_code=a.trust_remote_code)
    return 0


def cmd_merge(a) -> int:
    from .export import merge_adapter

    out = merge_adapter(a.path, a.output, base=a.base, dtype=a.dtype, trust_remote_code=a.trust_remote_code)
    print(f"Merged model: {out}")
    return 0


def cmd_export(a) -> int:
    from .export import export_gguf, merge_adapter, resolve_run, write_modelfile

    target, meta = resolve_run(a.path)
    if (target / "adapter_config.json").exists():
        merged = target.parent / "merged"
        if not (merged / "config.json").exists():
            merged = merge_adapter(str(target), str(merged), trust_remote_code=a.trust_remote_code)
        target = merged
    gguf = export_gguf(str(target), a.llama_cpp, a.quant)
    mf = write_modelfile(gguf, a.system or meta.get("system_prompt"))
    name = a.name or Path(a.path).resolve().name
    print(f"\nOllama:  cd {gguf.parent} && ollama create {name} -f {mf.name} && ollama run {name}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="specforge", description="Feed a dataset, get a specialized open-source LLM.")
    p.add_argument("--version", action="version", version=f"specforge {__version__}")
    sub = p.add_subparsers(dest="cmd", required=True)

    def data_cols(sp):
        sp.add_argument("--system", help="System prompt / task description added to every example")
        sp.add_argument("--prompt-col", help="Column with the input (if auto-detection fails)")
        sp.add_argument("--response-col", help="Column with the desired output")

    s = sub.add_parser("inspect", help="Validate a dataset and show how it will be used")
    s.add_argument("data")
    data_cols(s)
    s.set_defaults(fn=cmd_inspect)

    s = sub.add_parser("train", help="Specialize a model on a dataset")
    s.add_argument("-c", "--config", help="YAML config (CLI flags override it)")
    s.add_argument("-m", "--model", help="HF model id or local path, e.g. Qwen/Qwen2.5-1.5B-Instruct")
    s.add_argument("-d", "--data", help="Dataset file/dir (.jsonl .json .csv .tsv .parquet .txt) or hf:<name>")
    s.add_argument("-o", "--output", help="Run directory (default runs/specialized)")
    data_cols(s)
    s.add_argument("--eval-data", help="Separate evaluation file (otherwise 10%% is held out)")
    s.add_argument("--eval-ratio", type=float)
    s.add_argument("--epochs", type=float)
    s.add_argument("--lr", type=float)
    s.add_argument("--lora-r", type=int)
    s.add_argument("--lora-alpha", type=int)
    s.add_argument("--batch-size", type=int)
    s.add_argument("--grad-accum", type=int)
    s.add_argument("--max-seq-len", type=int)
    s.add_argument("--qlora", action="store_true", help="Force 4-bit QLoRA (NVIDIA + bitsandbytes)")
    s.add_argument("--no-quant", action="store_true", help="Never use 4-bit")
    s.add_argument("--samples", type=int, help="Held-out examples to show before/after (default 3)")
    s.add_argument("--merge", action="store_true", help="Also write a merged standalone model")
    s.add_argument("--seed", type=int)
    s.add_argument("--trust-remote-code", action="store_true")
    s.add_argument("--dry-run", action="store_true", help="Check data + hardware and print the plan, no training")
    s.set_defaults(fn=cmd_train)

    s = sub.add_parser("chat", help="Chat with a run, adapter or model")
    s.add_argument("path", help="Run dir, adapter dir, merged dir or HF model id")
    s.add_argument("--system")
    s.add_argument("--base", help="Override base model for an adapter")
    s.add_argument("--max-new-tokens", type=int, default=512)
    s.add_argument("--temperature", type=float, default=0.3)
    s.add_argument("--trust-remote-code", action="store_true")
    s.set_defaults(fn=cmd_chat)

    s = sub.add_parser("merge", help="Merge the LoRA adapter into a standalone model")
    s.add_argument("path")
    s.add_argument("-o", "--output")
    s.add_argument("--base")
    s.add_argument("--dtype", default="float16", choices=["float16", "bfloat16", "float32"])
    s.add_argument("--trust-remote-code", action="store_true")
    s.set_defaults(fn=cmd_merge)

    s = sub.add_parser("export", help="Export to GGUF (+ Ollama Modelfile) via llama.cpp")
    s.add_argument("path")
    s.add_argument("--llama-cpp", required=True, help="Path to a llama.cpp checkout")
    s.add_argument("--quant", default="q8_0", help="f16 | q8_0 | q4_k_m | q5_k_m …")
    s.add_argument("--name", help="Ollama model name")
    s.add_argument("--system")
    s.add_argument("--trust-remote-code", action="store_true")
    s.set_defaults(fn=cmd_export)
    return p


def main(argv=None) -> int:
    a = build_parser().parse_args(argv)
    return a.fn(a) or 0


if __name__ == "__main__":
    sys.exit(main())
