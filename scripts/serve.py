# SPDX-License-Identifier: AGPL-3.0-only
"""Start the pinned TabbyAPI instance, local clients only."""

import argparse
import json
import os
import sys
import runpy
import socket
import secrets
from importlib.machinery import EXTENSION_SUFFIXES
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
E = ROOT / ".work"
T = E / "tabby"
BACKEND = (E / "backend").read_text(encoding="ascii").strip() if (E / "backend").exists() else "src"
if BACKEND not in ("src", "release"):
    raise RuntimeError("Unknown backend. Run tools/prepare.py")
EXT = E / BACKEND
PORT = 8099
PROFILES = {"16gb": (262144, 15, 512), "compact": (32768, 7, 256)}


def has_module(folder, name):
    return any((folder / (name + suffix)).is_file() for suffix in EXTENSION_SUFFIXES)


def lock_instance(handle):
    if os.name == "nt":
        import msvcrt

        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
    else:
        import fcntl

        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)


def main():
    p = argparse.ArgumentParser(
        prog="glimmer-exl3-cpp",
        allow_abbrev=False,
        description="Muse Glimmer EXL3 | localhost OpenAI server | Ctrl+C to stop",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    p.add_argument(
        "--version",
        action="version",
        version="glimmer-exl3-cpp 0.1-dev (ExLlamaV3 1.7.5 / "
        + ("PR817" if BACKEND == "src" else "release")
        + ", CPython "
        + sys.version.split()[0]
        + ", CUDA)",
    )
    p.add_argument(
        "-m",
        "--model",
        type=Path,
        default=os.getenv("GLIMMER_MODEL", str(ROOT / "models" / "glimmer")),
        help="Local Muse Glimmer 30B EXL3 model directory",
    )
    p.add_argument(
        "--draft-model",
        type=Path,
        default=os.getenv("GLIMMER_DRAFT", str(ROOT / "drafts" / "assistant")),
        help="Glimmer DFlash2 EXL3 directory",
    )
    p.add_argument(
        "--profile",
        choices=PROFILES,
        default="16gb",
        help="16gb or compact. Explicit options take precedence",
    )
    p.add_argument(
        "--check",
        action="store_true",
        help="Validate model metadata and local build without loading the GPU",
    )
    p.add_argument(
        "-c",
        "--ctx-size",
        "--ctx",
        dest="ctx",
        type=int,
        default=None,
        help="Context length in tokens",
    )
    p.add_argument(
        "-b",
        "--batch-size",
        "--chunk",
        dest="chunk",
        type=int,
        default=None,
        help="Prompt processing chunk in tokens",
    )
    p.add_argument("-t", "--threads", type=int, default=1, help="OMP and MKL threads")
    p.add_argument("--host", choices=["127.0.0.1"], default="127.0.0.1", help="Loopback only")
    p.add_argument("--port", type=int, default=PORT, help="OpenAI API port")
    p.add_argument(
        "--cache-ram",
        "--ram",
        dest="ram",
        type=int,
        default=4096,
        help="Total prompt cache MiB, split evenly between KV and recurrent",
    )
    p.add_argument(
        "--kv",
        type=str.upper,
        choices=["Q4", "Q5", "Q6", "Q8"],
        default="Q6",
        help="Symmetric target K/V quantization",
    )
    p.add_argument("--staging-pages", type=int, default=64, help="Pages staged for KV transfers")
    p.add_argument(
        "--draft-max",
        "--draft",
        dest="draft",
        type=int,
        default=None,
        help="Fixed DFlash proposals per round (1-15, 0 disables drafting)",
    )
    p.add_argument(
        "--vision", default="ram", choices=["gpu", "ram", "off"], help="Vision tower residency"
    )
    p.add_argument(
        "--reasoning-effort",
        "--effort",
        dest="effort",
        default="low",
        choices=["low", "medium", "high", "xhigh"],
        help="Default reasoning effort",
    )
    p.add_argument("--reasoning-budget", type=int, default=4096, help="Reasoning token budget")
    p.add_argument(
        "-s", "--seed", type=int, help="Set a fixed default ExLlama job seed for comparisons"
    )
    p.add_argument(
        "--engine",
        choices=["reference", "native"],
        default="native",
        help="Reference disables native target and verification hooks",
    )
    p.add_argument(
        "--vision-fp32",
        choices=["off", "last", "all"],
        default="last",
        help="Vision MLP FP32 output",
    )
    p.add_argument("--http", choices=["cpp", "tabby"], default="cpp", help="Loopback HTTP listener")
    a = p.parse_args()
    os.environ["GLIMMER_HTTP"] = "1" if a.http == "cpp" else "0"
    m = a.model.resolve()
    d = a.draft_model.resolve()
    ctx, draft, chunk = PROFILES[a.profile]
    if a.ctx is None:
        a.ctx = ctx
    if a.draft is None:
        a.draft = draft
    if a.chunk is None:
        a.chunk = chunk
    if a.profile == "compact":
        print(
            "Compact preset. For 12 GB try a smaller quant and --draft 0. Fit is unverified.",
            flush=True,
        )
    if not 1 <= a.port <= 65535:
        p.error("port must be in 1..65535")
    if not 0 <= a.draft <= 15:
        p.error("draft-max must be in 0..15")
    if not 256 <= a.chunk <= 2048 or a.chunk % 256:
        p.error("batch-size must be a multiple of 256 between 256 and 2048")
    if not max(2048, a.chunk) <= a.ctx <= 262144 or a.ctx % 256:
        p.error("ctx-size must be a multiple of 256 between 2048 and 262144")
    if a.ram < 0 or a.ram % 2:
        p.error("cache-ram must be nonnegative and even")
    if a.staging_pages < 1 or a.threads < 1 or a.reasoning_budget < 1:
        p.error("threads, staging-pages and reasoning-budget must be positive")
    if not (m / "config.json").is_file() or not (m / "generation_config.json").is_file():
        p.error("expected a local EXL3 directory with generation_config.json")
    eos = json.loads((m / "generation_config.json").read_text(encoding="utf8")).get("eos_token_id")
    if not isinstance(eos, list) or not {200001, 200008} <= set(eos):
        p.error("Glimmer end-of-turn tokens are missing")
    config = json.loads((m / "config.json").read_text(encoding="utf8"))
    text = config.get("text_config", {})
    if (config.get("model_type"), text.get("hidden_size"), text.get("num_hidden_layers")) != (
        "muse_glimmer",
        6656,
        52,
    ):
        p.error("Expected Muse Glimmer 1.5 30B")
    if config.get("quantization_config", {}).get("quant_method") != "exl3":
        p.error("Expected an EXL3 target")
    if not any(m.glob("*.safetensors")):
        p.error("Missing target weights")
    if a.draft:
        if not (d / "config.json").is_file() or not any(d.glob("*.safetensors")):
            p.error("Missing --draft-model weights. Use --draft 0 for target only")
        dc = json.loads((d / "config.json").read_text(encoding="utf8"))
        if dc.get("quantization_config", {}).get("quant_method") != "exl3":
            p.error("Expected an EXL3 assistant")
        if (
            "DFlash2DraftModel" not in dc.get("architectures", [])
            or dc.get("hidden_size") != 6656
            or a.draft >= dc.get("dflash_config", {}).get("block_size", 0)
        ):
            p.error("Expected a matching Glimmer DFlash2 assistant with sufficient block size")
    if a.vision != "off":
        vc = config.get("vision_config", {})
        if (
            vc.get("video_compression_ratio") != 4
            or not vc.get("use_ij_pos_encoding")
            or not (m / "processor_config.json").is_file()
        ):
            p.error("Expected Glimmer 1.5 video metadata. Use --vision off for text only")
    if not (T / "main.py").exists() or not has_module(EXT, "exllamav3_ext"):
        p.error("Prepare sources and build EXL3 first. See docs/build.md")
    modules = ["glimmer_http"] if a.http == "cpp" else []
    if a.draft and a.engine == "native":
        modules += ["glimmer_round", "glimmer_loop"]
    for name in modules:
        if not has_module(ROOT / "native", name):
            p.error("Missing " + name)
    if a.check:
        print(
            f"OK ctx={a.ctx} chunk={a.chunk} kv={a.kv} draft={a.draft} RAM={a.ram} MiB vision={a.vision}"
        )
        return
    lock = (T / "instance.lock").open("a+b")
    lock_instance(lock)
    with socket.socket() as s:
        s.bind(("127.0.0.1", a.port))
    os.chdir(T)
    for k, v in {
        "HF_HUB_OFFLINE": "1",
        "HF_HUB_DISABLE_TELEMETRY": "1",
        "PYTHONUTF8": "1",
        "TRITON_CACHE_DIR": str(E / "triton"),
        "TOKENIZERS_PARALLELISM": "false",
    }.items():
        os.environ[k] = v
    cfg = dict(
        network=dict(
            host="127.0.0.1",
            port=a.port,
            allowed_origins=[],
            disable_fetch_requests=True,
            web_ui=False,
            enable_metrics=True,
        ),
        logging=dict(
            log_auth_keys=False, log_live_status=False, log_job_text=False, log_prompt=False
        ),
        model=dict(
            model_name=m.name,
            model_dir=str(m.parent),
            max_seq_len=a.ctx,
            cache_size=a.ctx,
            cache_mode=a.kv,
            max_batch_size=1,
            chunk_size=a.chunk,
            vision=a.vision != "off",
            vision_offload=a.vision == "ram",
            use_generation_config=True,
            template_vars_default={"reasoning_effort": a.effort},
            reasoning_budget_tokens=a.reasoning_budget,
            tool_format="muse_glimmer",
            muse_glimmer=True,
        ),
        draft_model=dict(draft_mode="disabled"),
        memory=dict(
            sysmem_multimodal_cache=1024,
            sysmem_kv_cache=a.ram // 2,
            sysmem_recurrent_cache=a.ram // 2,
            cuda_malloc_async=True,
        ),
    )
    if a.draft:
        cfg["draft_model"] = dict(
            draft_mode="model",
            draft_model_dir=str(d.parent),
            draft_model_name=d.name,
            draft_cache_mode="Q8",
            draft_num_tokens=a.draft,
            dynamic_draft=False,
        )
    (T / "config.yml").write_text(json.dumps(cfg, indent=2), encoding="utf8")
    keys = T / "api_tokens.yml"
    if not keys.exists():
        with os.fdopen(os.open(keys, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
            json.dump(dict(api_key=secrets.token_urlsafe(32), admin_key=secrets.token_hex(32)), f)
    print(
        f"{m.name}  |  {a.ctx:,} tokens  |  {a.kv} KV  |  {a.ram} MiB RAM cache  |  vision {a.vision}  |  DFlash {a.draft}  |  reasoning {a.effort}",
        flush=True,
    )
    print(f"{a.engine}  |  http://{a.host}:{a.port}/v1  |  Ctrl+C to stop", flush=True)
    os.environ.update(
        OMP_NUM_THREADS=str(a.threads),
        MKL_NUM_THREADS=str(a.threads),
        PYTORCH_ALLOC_CONF="backend:cudaMallocAsync",
        EXL3_QC_STAGING="1",
        EXL3_QC_STAGING_PAGES=str(a.staging_pages),
    )
    ext = EXT
    sys.path.insert(0, str(ext))
    if BACKEND == "src":
        os.environ.setdefault("EXL3_REG_M16", "1")
    os.environ.setdefault("EXL3_PREFILL_FP16_ACC", "0")
    os.environ.setdefault("EXL3_DECODE_FP16_ACC", "0")
    os.environ.setdefault("EXL3_DFLASH2_TREE", "0")
    os.environ.setdefault("EXL3_ZERO_COPY_EMBED", "0")
    print(
        "Stage configuration",
        {
            k: os.getenv(k)
            for k in (
                "EXL3_REG_M16",
                "EXL3_PREFILL_FP16_ACC",
                "EXL3_DECODE_FP16_ACC",
                "EXL3_DFLASH2_TREE",
                "EXL3_ZERO_COPY_EMBED",
                "GLIMMER_HTTP",
            )
        },
        flush=True,
    )
    from vision_fix import enable as adjust

    adjust(a.vision_fp32)
    import torch
    import exllamav3
    import exllamav3_ext

    print("RUNTIME", exllamav3.__file__, exllamav3_ext.__file__, flush=True)
    if Path(exllamav3_ext.__file__).resolve().parent != EXT:
        raise RuntimeError("Wrong EXL3 module loaded")
    from glimmer_qkv import enable

    if a.engine == "native" and BACKEND == "src":
        enable()
    if a.seed is not None:
        from exllamav3.generator import Job

        init = Job.__init__

        def seeded(self, *args, **kw):
            if len(args) < 6 and kw.get("seed") is None:
                kw["seed"] = a.seed
            return init(self, *args, **kw)

        Job.__init__ = seeded
    if a.engine == "native" and a.draft:
        if (
            BACKEND != "src"
            or torch.cuda.device_count() != 1
            or torch.cuda.get_device_capability() != (12, 0)
        ):
            os.environ["TARGET_CPP"] = "0"
            print("Using EXL3 target dispatch with the native round driver.", flush=True)
        import native_loop

        native_loop.install(a)
    import signal

    def on_break(number, frame):
        # The group-scoped Windows Ctrl+Break test uses the active Ctrl+C handler.
        handler = signal.getsignal(signal.SIGINT)
        if callable(handler):
            handler(signal.SIGINT, frame)

    if hasattr(signal, "SIGBREAK"):
        signal.signal(signal.SIGBREAK, on_break)
    sys.path.insert(0, str(T))
    sys.argv = [str(T / "main.py")]
    runpy.run_path(sys.argv[0], run_name="__main__")


if __name__ == "__main__":
    main()
