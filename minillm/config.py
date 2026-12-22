"""
Central configuration for the Mini LLM project.

Every "knob" of the project lives here as a dataclass with a sensible default.
`config/default.json` mirrors these defaults so students can experiment
without touching Python code:

    cfg = load_config()                                  # defaults + config/default.json
    cfg = load_config("config/tiny.json")                # another file
    cfg = load_config(overrides={"train": {"max_steps": 200}})

Sections
--------
model      -> shape of the Transformer (layers, heads, embedding size, ...)
tokenizer  -> size of the BPE vocabulary
data       -> which files to train on and how to split them
synthetic  -> how many generated training examples to create
train      -> optimisation hyper-parameters (learning rate, batch size, ...)
paths      -> where artifacts (tokenizer, datasets, checkpoints) are stored
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field, fields, is_dataclass
from pathlib import Path
from typing import Any, get_args, get_origin, get_type_hints

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG_PATH = PROJECT_ROOT / "config" / "default.json"


@dataclass
class ModelConfig:
    """Shape of the decoder-only Transformer."""

    vocab_size: int = 4096  # replaced by the real tokenizer size at training time
    block_size: int = 256  # context length: max tokens the model can "see" at once
    n_layer: int = 4  # number of stacked Transformer blocks
    n_head: int = 4  # attention heads per block
    n_embd: int = 256  # width of every token vector (embedding dimension)
    ffn_mult: int = 4  # feed-forward hidden size = ffn_mult * n_embd
    dropout: float = 0.1  # randomly zero activations during training (regularisation)
    bias: bool = True  # use bias terms in Linear / LayerNorm layers
    tie_weights: bool = False  # share token-embedding and output-head matrices

    def validate(self) -> None:
        if self.n_embd % self.n_head != 0:
            raise ValueError(
                f"n_embd ({self.n_embd}) must be divisible by n_head ({self.n_head}) "
                "so every head gets an equal slice of the embedding."
            )
        for name in ("vocab_size", "block_size", "n_layer", "n_head", "n_embd", "ffn_mult"):
            if getattr(self, name) <= 0:
                raise ValueError(f"model.{name} must be positive")
        if not 0.0 <= self.dropout < 1.0:
            raise ValueError("model.dropout must be in [0, 1)")


@dataclass
class TokenizerConfig:
    vocab_size: int = 4096  # target size; training stops early if merges run out
    min_frequency: int = 2  # never merge a pair that appears fewer times than this


@dataclass
class DataSource:
    path: str
    format: str = "auto"  # auto | text | jsonl
    weight: int = 1  # repeat the source N times (simple up-sampling)


@dataclass
class DataConfig:
    sources: list[DataSource] = field(
        default_factory=lambda: [
            DataSource("data/raw/blockchain_corpus.txt", "text", 3),
            DataSource("data/raw/blockchain_qa.jsonl", "jsonl", 2),
            DataSource("data/raw/conversations.jsonl", "jsonl", 4),
            DataSource("data/generated/qa_augmented.jsonl", "jsonl", 1),
            DataSource("data/generated/tool_calls.jsonl", "jsonl", 1),
        ]
    )
    val_fraction: float = 0.1  # share of documents held out for validation
    seed: int = 1337
    # If True, user/tool tokens of conversations are NOT used as prediction
    # targets: the model is only graded on what the assistant says.
    mask_prompt_tokens: bool = True


@dataclass
class SyntheticConfig:
    """Counts for the programmatically generated training conversations."""

    seed: int = 7
    price_examples: int = 2500
    info_examples: int = 1500
    course_examples: int = 400
    chain_examples: int = 600
    unknown_topic_examples: int = 150
    qa_paraphrases: int = 12  # paraphrased variants per hand-written QA pair
    smalltalk_repeats: int = 15


@dataclass
class TrainConfig:
    max_steps: int = 2000
    batch_size: int = 32
    learning_rate: float = 1e-3  # peak learning rate (after warmup)
    min_lr: float = 1e-4  # final learning rate of the cosine schedule
    warmup_steps: int = 100
    weight_decay: float = 0.1
    beta1: float = 0.9
    beta2: float = 0.95
    grad_clip: float = 1.0  # max global gradient norm (0 disables clipping)
    eval_interval: int = 100  # run validation every N steps
    eval_batches: int = 20  # batches averaged per validation run
    log_interval: int = 10
    seed: int = 1337
    device: str = "auto"  # auto | mps | cuda | cpu


@dataclass
class PathsConfig:
    tokenizer_path: str = "artifacts/tokenizer.json"
    generated_dir: str = "data/generated"
    processed_dir: str = "data/processed"
    checkpoint_dir: str = "checkpoints"

    def resolve(self, name: str) -> Path:
        """Turn a project-relative path into an absolute path."""
        p = Path(getattr(self, name))
        return p if p.is_absolute() else PROJECT_ROOT / p


@dataclass
class ProjectConfig:
    model: ModelConfig = field(default_factory=ModelConfig)
    tokenizer: TokenizerConfig = field(default_factory=TokenizerConfig)
    data: DataConfig = field(default_factory=DataConfig)
    synthetic: SyntheticConfig = field(default_factory=SyntheticConfig)
    train: TrainConfig = field(default_factory=TrainConfig)
    paths: PathsConfig = field(default_factory=PathsConfig)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# --------------------------------------------------------------------------
# Loading helpers
# --------------------------------------------------------------------------
def _build(cls: type, data: dict[str, Any], base: Any = None) -> Any:
    """Recursively build dataclass `cls` from a (partial) dict, starting from `base`."""
    obj = base if base is not None else cls()
    hints = get_type_hints(cls)
    valid = {f.name for f in fields(cls)}
    for key, value in data.items():
        if key not in valid:
            raise KeyError(f"Unknown config key '{key}' for {cls.__name__}. Valid: {sorted(valid)}")
        hint = hints[key]
        current = getattr(obj, key)
        if is_dataclass(current) and isinstance(value, dict):
            setattr(obj, key, _build(type(current), value, current))
        elif get_origin(hint) is list and value is not None:
            (item_type,) = get_args(hint)
            if is_dataclass(item_type):
                value = [_build(item_type, v) if isinstance(v, dict) else v for v in value]
            setattr(obj, key, value)
        else:
            setattr(obj, key, value)
    return obj


def _deep_merge(a: dict, b: dict) -> dict:
    out = dict(a)
    for k, v in b.items():
        out[k] = _deep_merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


def load_config(path: str | Path | None = None, overrides: dict[str, Any] | None = None) -> ProjectConfig:
    """Defaults <- JSON file (if present) <- overrides dict."""
    data: dict[str, Any] = {}
    cfg_path = Path(path) if path else DEFAULT_CONFIG_PATH
    if cfg_path.exists():
        data = json.loads(cfg_path.read_text())
    elif path:
        raise FileNotFoundError(cfg_path)
    if overrides:
        data = _deep_merge(data, overrides)
    # DataSource entries are rebuilt because _build cannot construct them from a
    # dataclass "base" (they have a required field).
    if "data" in data and "sources" in data["data"]:
        data["data"]["sources"] = [DataSource(**s) if isinstance(s, dict) else s for s in data["data"]["sources"]]
    cfg = _build(ProjectConfig, data)
    cfg.model.validate()
    return cfg
