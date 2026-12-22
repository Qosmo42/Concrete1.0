# Chapter 03 — Configuration & Device

**Goal:** understand where every setting lives, how settings are combined, and how we pick the M1 GPU.

```
 Where we are:  [CONFIG + DEVICE] ─► tokenizer ─► data ─► model ─► training ─► inference ─► tools ─► api ─► ui
                 ▲ every other module reads these
```

## 3.1 Files

| file | role |
|---|---|
| [minillm/config.py](../minillm/config.py) | Python dataclasses: the *definition* and *defaults* of every setting |
| [config/default.json](../config/default.json) | the editable values students change |
| [minillm/device.py](../minillm/device.py) | chooses `mps`, `cuda` or `cpu` |

## 3.2 Why a config system at all?

Without it, numbers like `256` or `0.001` would be scattered over many files. Change one, forget another → bugs.

```
   WITHOUT CONFIG                         WITH CONFIG
   transformer.py:  n_embd = 256          config/default.json  "n_embd": 256
   trainer.py:      lr = 0.001                    │
   api/main.py:     block = 256  (oops,           ▼
                    someone wrote 128)     load_config()  ─►  every module reads cfg.model.n_embd
```

## 3.3 The shape of the configuration

```
ProjectConfig
├── model       ModelConfig       vocab_size, block_size, n_layer, n_head, n_embd, ffn_mult, dropout, bias, tie_weights
├── tokenizer   TokenizerConfig   vocab_size (target 4096), min_frequency (2)
├── data        DataConfig        sources[ {path, format, weight} ], val_fraction, seed, mask_prompt_tokens
├── synthetic   SyntheticConfig   how many price / info / course / chain / unknown examples to generate
├── train       TrainConfig       max_steps, batch_size, learning_rate, min_lr, warmup_steps, weight_decay,
│                                 beta1, beta2, grad_clip, eval_interval, eval_batches, log_interval, seed, device
└── paths       PathsConfig       tokenizer_path, generated_dir, processed_dir, checkpoint_dir
```

Each box is a Python `@dataclass`:

```python
@dataclass
class ModelConfig:
    vocab_size: int = 4096   # replaced by the real tokenizer size at training time
    block_size: int = 256    # context length
    n_layer: int = 4
    n_head: int = 4
    n_embd: int = 256
    ...
    def validate(self):
        if self.n_embd % self.n_head != 0:  # 256 / 4 = 64 per head ✔ ; 256 / 3 ✘
            raise ValueError(...)
```

## 3.4 How settings are combined: three layers

```
   ┌──────────────────────────┐
   │ 1. dataclass defaults    │  ModelConfig.n_layer = 4
   └────────────┬─────────────┘
                ▼  overwritten by
   ┌──────────────────────────┐
   │ 2. config/default.json   │  "n_layer": 4          (students edit this)
   └────────────┬─────────────┘
                ▼  overwritten by
   ┌──────────────────────────┐
   │ 3. overrides dict        │  CLI:  --n-layer 6
   │                          │  API:  {"model": {"n_layer": 6}}
   └────────────┬─────────────┘
                ▼
         validate()  ──► ProjectConfig used by the whole program
```

```python
cfg = load_config()                                         # 1 + 2
cfg = load_config(overrides={"train": {"max_steps": 300}})  # 1 + 2 + 3
cfg = load_config("config/tiny.json")                       # another file
```

Inside `load_config` two helpers do the work:
* `_deep_merge(a, b)` merges nested dicts (so overriding `train.max_steps` keeps every other `train` value).
* `_build(cls, data)` walks the dict and fills the dataclasses, **rejecting unknown keys**, so a typo like
  `"n_layers"` fails loudly instead of being silently ignored.

## 3.5 Paths are relative to the project

```python
PROJECT_ROOT = Path(__file__).resolve().parent.parent    # …/large-language-model-from-scratch
cfg.paths.resolve("checkpoint_dir")                      # → PROJECT_ROOT / "checkpoints"
```

So scripts work no matter which folder you run them from.

## 3.6 Device selection

```
             get_device("auto")
                    │
      torch.backends.mps.is_available() ? ── yes ─► "mps"   Apple GPU (Metal Performance Shaders)
                    │ no
      torch.cuda.is_available() ?  ───────── yes ─► "cuda"  NVIDIA GPU
                    │ no
                    └──────────────────────────────► "cpu"   always works
```

If you ask for `mps` on a machine without it, we print a warning and fall back to CPU instead of crashing.

**Important twist (found while building, see Chapter 20):**

```
   TRAINING  (batch 32 × 256 tokens per step)        INFERENCE  (1 token per step)
   lots of parallel math → GPU wins                   tiny math, many small calls → CPU wins
   MPS ≈ 28,000 tokens/s                              CPU ≈ 376 tok/s  vs  MPS ≈ 61 tok/s
   default: train.device = "auto" (→ mps)             default: inference device = "cpu"
```

---

### Try it
```bash
python -c "from minillm.config import load_config; print(load_config().model)"
python -c "from minillm.config import load_config; print(load_config(overrides={'train':{'max_steps':5}}).train.max_steps)"
python -c "from minillm.config import load_config; load_config(overrides={'model':{'n_head':3}})"   # ValueError
python -c "from minillm.device import get_device; print(get_device())"
```

### Check yourself
1. You set `"n_layers": 6` (with an s) in the JSON. What happens? *(KeyError listing the valid keys.)*
2. Which wins: the JSON file or `--max-steps`? *(The command-line override.)*
3. Why is inference on CPU but training on MPS? *(Batch size: the GPU only pays off with lots of parallel work.)*

**Next:** [Chapter 04 — The tokenizer](04-tokenizer.md)
