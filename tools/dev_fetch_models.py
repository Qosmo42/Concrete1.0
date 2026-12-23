"""Dev-only helper to download OCCI's official offline models into ``models/``.

NEVER bundled into the packaged app and NEVER imported by ``occi/``. Run only
on a connected development machine before building ``models/MANIFEST.json``.
"""

from __future__ import annotations

import argparse
import shutil
import ssl
import tarfile
import urllib.request
import zipfile
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = APP_DIR / "models"

MODEL_SPECS: list[dict[str, str]] = [
    {
        "name": "Silero VAD ONNX v5",
        "url": "https://raw.githubusercontent.com/snakers4/silero-vad/master/src/silero_vad/data/silero_vad.onnx",
        "target": "models/silero_vad.onnx",
        "kind": "file",
    },
    {
        "name": "Vosk Small Indian English (0.4)",
        "url": "https://alphacephei.com/vosk/models/vosk-model-small-en-in-0.4.zip",
        "target": "models/vosk-model-small-en-in-0.4",
        "kind": "zip_dir",
    },
    {
        "name": "Vosk Small Hindi (0.22)",
        "url": "https://alphacephei.com/vosk/models/vosk-model-small-hi-0.22.zip",
        "target": "models/vosk-model-small-hi-0.22",
        "kind": "zip_dir",
    },
    {
        "name": "Qwen3-1.7B Q4_K_M GGUF (Normal mode)",
        "url": "https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf",
        "target": "models/llm/Qwen3-1.7B-Q4_K_M.gguf",
        "kind": "file",
    },
    {
        "name": "Qwen3-0.6B Q4_K_M GGUF (Low-memory mode)",
        "url": "https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q4_K_M.gguf",
        "target": "models/llm/Qwen3-0.6B-Q4_K_M.gguf",
        "kind": "file",
    },
]

ASR_CANDIDATE_SPECS: list[dict[str, str]] = [
    {
        "name": "Indian English Streaming Zipformer int8 (encoder)",
        "url": "https://huggingface.co/Akshatkasera007/STT-streaming-zipformer-indian-en/resolve/main/encoder-epoch-10-avg-5-chunk-64-left-256.int8.onnx",
        "target": "models/asr/sherpa-indian-en-zipformer-int8/encoder-epoch-10-avg-5-chunk-64-left-256.int8.onnx",
        "kind": "file",
    },
    {
        "name": "Indian English Streaming Zipformer int8 (decoder)",
        "url": "https://huggingface.co/Akshatkasera007/STT-streaming-zipformer-indian-en/resolve/main/decoder-epoch-10-avg-5-chunk-64-left-256.int8.onnx",
        "target": "models/asr/sherpa-indian-en-zipformer-int8/decoder-epoch-10-avg-5-chunk-64-left-256.int8.onnx",
        "kind": "file",
    },
    {
        "name": "Indian English Streaming Zipformer int8 (joiner)",
        "url": "https://huggingface.co/Akshatkasera007/STT-streaming-zipformer-indian-en/resolve/main/joiner-epoch-10-avg-5-chunk-64-left-256.int8.onnx",
        "target": "models/asr/sherpa-indian-en-zipformer-int8/joiner-epoch-10-avg-5-chunk-64-left-256.int8.onnx",
        "kind": "file",
    },
    {
        "name": "Indian English Streaming Zipformer int8 (tokens)",
        "url": "https://huggingface.co/Akshatkasera007/STT-streaming-zipformer-indian-en/resolve/main/tokens.txt",
        "target": "models/asr/sherpa-indian-en-zipformer-int8/tokens.txt",
        "kind": "file",
    },
    {
        "name": "Indian English Streaming Zipformer int8 (bpe.model)",
        "url": "https://huggingface.co/Akshatkasera007/STT-streaming-zipformer-indian-en/resolve/main/bpe.model",
        "target": "models/asr/sherpa-indian-en-zipformer-int8/bpe.model",
        "kind": "file",
    },
    {
        "name": "Sherpa Official Streaming Zipformer EN 20M (Apache-2.0)",
        "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2",
        "target": "models/asr/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17",
        "kind": "tar_bz2_dir",
    },
    {
        "name": "Sherpa Moonshine Base EN int8 (MIT/Apache-2.0)",
        "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-moonshine-base-en-int8.tar.bz2",
        "target": "models/asr/sherpa-onnx-moonshine-base-en-int8",
        "kind": "tar_bz2_dir",
    },
]


def _make_ssl_context() -> ssl.SSLContext:
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def _download_with_progress(url: str, dest: Path, label: str) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "OCCI-DevFetcher/1.0"})
    ctx = _make_ssl_context()
    with (
        urllib.request.urlopen(req, context=ctx, timeout=60) as resp,
        tmp_path.open("wb") as out,
    ):
        total_hdr = resp.headers.get("Content-Length")
        total = int(total_hdr) if total_hdr and total_hdr.isdigit() else 0
        downloaded = 0
        last_pct = -5
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
            downloaded += len(chunk)
            if total > 0:
                pct = int(downloaded * 100 / total)
                if pct >= last_pct + 10 or pct == 100:
                    mb_done = downloaded / (1024 * 1024)
                    mb_tot = total / (1024 * 1024)
                    print(
                        f"  {label}: {pct:3d}% ({mb_done:.1f} / {mb_tot:.1f} MB)",
                        flush=True,
                    )
                    last_pct = pct
    tmp_path.replace(dest)


def _ensure_bpe_vocab_from_tokens(model_dir: Path) -> None:
    """Create ``bpe.vocab`` from ``tokens.txt`` when missing (for transducer hotwords)."""
    tokens_path = model_dir / "tokens.txt"
    bpe_vocab_path = model_dir / "bpe.vocab"
    if not tokens_path.is_file() or bpe_vocab_path.is_file():
        return
    toks = [
        line.split()[0]
        for line in tokens_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    vocab_lines = [
        f"{tok}\t{-0.1 * idx:.2f}"
        for idx, tok in enumerate(toks)
        if tok not in {"<blk>", "<sos/eos>", "<unk>"}
    ]
    bpe_vocab_path.write_text("\n".join(vocab_lines) + "\n", encoding="utf-8")


def _safe_extract_tar_bz2(archive_path: Path, dest_parent: Path) -> None:
    """Extract a ``.tar.bz2`` archive after checking against path traversal."""
    dest_root = dest_parent.resolve()
    with tarfile.open(archive_path, "r:bz2") as tf:
        for member in tf.getmembers():
            member_path = (dest_parent / member.name).resolve()
            if not str(member_path).startswith(str(dest_root)):
                raise ValueError(f"Unsafe tar member path: {member.name}")
        tf.extractall(dest_parent)


def fetch_models(
    app_dir: Path = APP_DIR,
    *,
    include_asr_candidates: bool = False,
    asr_only: bool = False,
) -> None:
    """Download and unpack any missing official OCCI model files."""
    specs = (
        [s for s in MODEL_SPECS if not s["target"].startswith("models/llm/")]
        if asr_only
        else list(MODEL_SPECS)
    )
    if include_asr_candidates:
        specs.extend(ASR_CANDIDATE_SPECS)
    for spec in specs:
        target = app_dir / spec["target"]
        if spec["kind"] == "file":
            if target.is_file() and target.stat().st_size > 0:
                print(f"[SKIP] Already present: {spec['target']}")
                continue
            print(f"[GET]  {spec['name']} -> {spec['target']}")
            _download_with_progress(spec["url"], target, spec["name"])
        elif spec["kind"] == "tar_bz2_dir":
            if target.is_dir() and any(target.iterdir()):
                print(f"[SKIP] Already extracted: {spec['target']}")
                _ensure_bpe_vocab_from_tokens(target)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            tbz_path = target.parent / (target.name + ".tar.bz2")
            print(f"[GET]  {spec['name']} -> {tbz_path.name}")
            _download_with_progress(spec["url"], tbz_path, spec["name"])
            print(f"[UNTAR] Extracting {tbz_path.name}...")
            _safe_extract_tar_bz2(tbz_path, target.parent)
            tbz_path.unlink(missing_ok=True)
            _ensure_bpe_vocab_from_tokens(target)
        elif spec["kind"] == "zip_dir":
            if target.is_dir() and any(target.iterdir()):
                print(f"[SKIP] Already extracted: {spec['target']}")
                continue
            zip_path = app_dir / "models" / (target.name + ".zip")
            print(f"[GET]  {spec['name']} -> {zip_path.name}")
            _download_with_progress(spec["url"], zip_path, spec["name"])
            print(f"[UNZIP] Extracting {zip_path.name}...")
            with zipfile.ZipFile(zip_path, "r") as zf:
                zf.extractall(app_dir / "models")
            zip_path.unlink(missing_ok=True)
            # Flatten if archive contained an extra nesting level with same name.
            nested = target / target.name
            if nested.is_dir():
                for child in nested.iterdir():
                    shutil.move(str(child), str(target / child.name))
                nested.rmdir()


def main() -> int:
    """CLI entry point requiring confirmation before downloading models."""
    parser = argparse.ArgumentParser(
        description="Dev-only downloader for OCCI offline models."
    )
    parser.add_argument(
        "--yes",
        action="store_true",
        help="Confirm download without interactive prompt.",
    )
    parser.add_argument(
        "--asr-candidates",
        action="store_true",
        help="Also fetch Apache-2.0 / MIT sherpa-onnx Phase 3 ASR candidate models.",
    )
    parser.add_argument(
        "--asr-only",
        action="store_true",
        help="Skip GGUF LLM downloads (only fetch Silero VAD + Vosk ASR models for CI).",
    )
    args = parser.parse_args()

    active_specs = (
        [s for s in MODEL_SPECS if not s["target"].startswith("models/llm/")]
        if args.asr_only
        else list(MODEL_SPECS)
    ) + (ASR_CANDIDATE_SPECS if args.asr_candidates else [])
    print("This dev-only script will download from official sources into models/:")
    for spec in active_specs:
        print(f"  - {spec['name']}: {spec['url']} -> {spec['target']}")

    if not args.yes:
        reply = input("\nProceed with download? [y/N]: ").strip().lower()
        if reply not in {"y", "yes"}:
            print("Cancelled.")
            return 1

    fetch_models(
        APP_DIR,
        include_asr_candidates=bool(args.asr_candidates),
        asr_only=bool(args.asr_only),
    )
    for cand in (
        APP_DIR / "models" / "asr" / "sherpa-indian-en-zipformer-int8",
        APP_DIR
        / "models"
        / "asr"
        / "sherpa-onnx-streaming-zipformer-en-20M-2023-02-17",
    ):
        if cand.is_dir():
            _ensure_bpe_vocab_from_tokens(cand)
    print(
        "\nAll required models are downloaded. Now run: python tools\\build_manifest.py"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
