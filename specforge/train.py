"""The specialization pipeline: data -> plan -> baseline -> LoRA/QLoRA -> eval -> decision -> report."""

from __future__ import annotations

import inspect
import json
import math
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from . import data as D
from . import encoding as E
from . import hardware as H
from .report import write_report


def log(msg: str) -> None:
    print(f"[specforge] {msg}", flush=True)


class ListDataset:
    def __init__(self, items: List[Dict[str, List[int]]]):
        self.items = items

    def __len__(self) -> int:
        return len(self.items)

    def __getitem__(self, i: int) -> Dict[str, List[int]]:
        return self.items[i]


def _training_args(**kw):
    from transformers import TrainingArguments

    params = inspect.signature(TrainingArguments.__init__).parameters
    if "eval_strategy" not in params and "eval_strategy" in kw:  # transformers < 4.41
        kw["evaluation_strategy"] = kw.pop("eval_strategy")
    kw = {k: v for k, v in kw.items() if k in params or k == "evaluation_strategy"}
    return TrainingArguments(**kw)


def load_model(model_id: str, plan: Dict[str, Any], hw: H.Hardware, trust_remote_code: bool = False):
    import torch
    from transformers import AutoModelForCausalLM

    dtype = getattr(torch, plan["dtype"])
    kw: Dict[str, Any] = {H.dtype_kwarg(): dtype, "trust_remote_code": trust_remote_code, "low_cpu_mem_usage": True}
    if plan["method"] == "qlora":
        from transformers import BitsAndBytesConfig

        kw["quantization_config"] = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_use_double_quant=True,
            bnb_4bit_compute_dtype=dtype,
        )
    if hw.device == "cuda":
        kw["device_map"] = "auto" if hw.n_gpus > 1 else {"": 0}

    model = AutoModelForCausalLM.from_pretrained(model_id, **kw)
    if hw.device == "mps":
        model = model.to("mps")
    return model


def attach_lora(model, plan: Dict[str, Any]):
    from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training

    if plan["method"] == "qlora":
        model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=plan["gradient_checkpointing"])
    elif plan["gradient_checkpointing"]:
        model.gradient_checkpointing_enable()
        model.enable_input_require_grads()

    cfg = LoraConfig(
        r=plan["lora_r"],
        lora_alpha=plan["lora_alpha"],
        lora_dropout=plan["lora_dropout"],
        target_modules=plan.get("target_modules") or "all-linear",
        bias="none",
        task_type="CAUSAL_LM",
    )
    model = get_peft_model(model, cfg)
    return model


def generate(model, tokenizer, messages: List[Dict[str, str]], max_new_tokens: int = 256) -> str:
    import torch

    prompt_ids = tokenizer.apply_chat_template(messages, add_generation_prompt=True, return_tensors="pt")
    if not isinstance(prompt_ids, torch.Tensor):  # newer transformers may return a BatchEncoding
        prompt_ids = prompt_ids["input_ids"]
    prompt_ids = prompt_ids.to(model.device)
    with torch.no_grad():
        out = model.generate(
            input_ids=prompt_ids,
            attention_mask=torch.ones_like(prompt_ids),
            max_new_tokens=max_new_tokens,
            do_sample=False,
            pad_token_id=tokenizer.pad_token_id,
        )
    return tokenizer.decode(out[0, prompt_ids.shape[1]:], skip_special_tokens=True).strip()


def run(
    model_id: str,
    data_path: str,
    output_dir: str = "runs/specialized",
    system_prompt: Optional[str] = None,
    prompt_col: Optional[str] = None,
    response_col: Optional[str] = None,
    eval_ratio: float = 0.1,
    eval_path: Optional[str] = None,
    overrides: Optional[Dict[str, Any]] = None,
    n_samples: int = 3,
    max_new_tokens: int = 256,
    min_improvement: float = 0.01,
    merge: bool = False,
    seed: int = 42,
    trust_remote_code: bool = False,
    dry_run: bool = False,
) -> Dict[str, Any]:
    t0 = time.time()
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    overrides = overrides or {}

    # 1. Data --------------------------------------------------------------
    log(f"Reading dataset {data_path}")
    examples, drep = D.prepare_dataset(data_path, system_prompt, prompt_col, response_col)
    print(drep.pretty())
    if eval_path:
        eval_set, erep = D.prepare_dataset(eval_path, system_prompt, prompt_col, response_col)
        train_set = examples
    else:
        train_set, eval_set = D.train_eval_split(examples, eval_ratio, seed)
    log(f"Split: {len(train_set)} train / {len(eval_set)} eval")

    # 2. Hardware + plan ---------------------------------------------------
    import torch
    from transformers import AutoTokenizer, set_seed

    set_seed(seed)
    hw = H.detect()
    log(f"Hardware: {hw.pretty()}")
    params_b = H.estimate_params_b(model_id)
    if params_b:
        log(f"Model: {model_id} (~{params_b:.2f}B params)")
    plan = H.make_plan(hw, params_b, len(train_set), overrides)

    tokenizer = AutoTokenizer.from_pretrained(model_id, trust_remote_code=trust_remote_code)
    if E.ensure_chat_template(tokenizer):
        log("Model has no chat template — using ChatML.")
    E.ensure_pad_token(tokenizer)
    tokenizer.padding_side = "right"

    p95 = E.token_length_p95(tokenizer, train_set)
    model_max = getattr(tokenizer, "model_max_length", 10**6) or 10**6
    if overrides.get("max_seq_len") is None:
        plan["max_seq_len"] = int(min(max(256, 2 ** math.ceil(math.log2(max(p95, 1) * 1.1))), 4096, model_max))
    log("Plan: " + ", ".join(f"{k}={v}" for k, v in plan.items()))

    train_enc = E.encode_all(tokenizer, train_set, plan["max_seq_len"])
    eval_enc = E.encode_all(tokenizer, eval_set, plan["max_seq_len"])
    if not train_enc:
        raise D.DataError("All training examples were empty after tokenization/truncation.")
    truncated = sum(1 for e in train_enc if len(e["input_ids"]) >= plan["max_seq_len"])
    if truncated:
        log(f"Note: {truncated} examples were truncated to {plan['max_seq_len']} tokens.")

    meta = {
        "specforge_version": __import__("specforge").__version__,
        "base_model": model_id,
        "data_path": data_path,
        "system_prompt": system_prompt,
        "hardware": hw.__dict__,
        "params_b": round(params_b, 3),
        "plan": plan,
        "data_report": drep.to_dict(),
        "n_train": len(train_enc),
        "n_eval": len(eval_enc),
    }
    if dry_run:
        (out / "plan.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False))
        log(f"Dry run: plan written to {out / 'plan.json'}")
        return meta

    # 3. Model + LoRA ------------------------------------------------------
    log("Loading base model…")
    model = load_model(model_id, plan, hw, trust_remote_code)
    model.config.use_cache = False
    model = attach_lora(model, plan)
    trainable, total = model.get_nb_trainable_parameters()
    log(f"Trainable params: {trainable:,} / {total:,} ({100 * trainable / total:.2f}%)")

    from transformers import EarlyStoppingCallback, Trainer

    steps_per_epoch = max(1, math.ceil(len(train_enc) / (plan["batch_size"] * plan["grad_accum"] * max(1, hw.n_gpus))))
    total_steps = steps_per_epoch * plan["epochs"]
    eval_steps = max(1, total_steps // 8)
    has_eval = len(eval_enc) > 0

    args = _training_args(
        output_dir=str(out / "checkpoints"),
        per_device_train_batch_size=plan["batch_size"],
        per_device_eval_batch_size=plan["batch_size"],
        gradient_accumulation_steps=plan["grad_accum"],
        num_train_epochs=plan["epochs"],
        learning_rate=plan["learning_rate"],
        lr_scheduler_type="cosine",
        warmup_ratio=0.05,
        weight_decay=0.0,
        logging_steps=max(1, min(10, eval_steps)),
        eval_strategy="steps" if has_eval else "no",
        eval_steps=eval_steps,
        save_strategy="steps" if has_eval else "epoch",
        save_steps=eval_steps,
        save_total_limit=2,
        load_best_model_at_end=has_eval,
        metric_for_best_model="eval_loss",
        greater_is_better=False,
        bf16=plan["dtype"] == "bfloat16",
        fp16=plan["dtype"] == "float16" and hw.device == "cuda",
        optim="paged_adamw_8bit" if plan["method"] == "qlora" else "adamw_torch",
        report_to="none",
        remove_unused_columns=False,
        dataloader_pin_memory=hw.device == "cuda",
        seed=seed,
        use_cpu=hw.device == "cpu",
    )
    trainer = Trainer(
        model=model,
        args=args,
        train_dataset=ListDataset(train_enc),
        eval_dataset=ListDataset(eval_enc) if has_eval else None,
        data_collator=E.Collator(tokenizer.pad_token_id),
        callbacks=[EarlyStoppingCallback(early_stopping_patience=3)] if has_eval else [],
    )

    # 4. Baseline (LoRA starts as a no-op, so this IS the base model) ------
    base_loss = None
    if has_eval:
        log("Evaluating base model on held-out set…")
        base_loss = trainer.evaluate()["eval_loss"]
        log(f"Base eval loss {base_loss:.4f} (ppl {math.exp(base_loss):.2f})")

    samples: List[Dict[str, str]] = []
    sample_src = [e for e in eval_set if "messages" in e][:n_samples]
    if sample_src:
        log(f"Generating {len(sample_src)} base-model answers for comparison…")
        model.eval()
        with model.disable_adapter():
            for ex in sample_src:
                msgs = ex["messages"]
                last_a = max(i for i, m in enumerate(msgs) if m["role"] == "assistant")
                prompt = msgs[:last_a]
                if not E._supports_system(tokenizer):
                    prompt = E._fold_system(prompt)
                samples.append({
                    "prompt": prompt[-1]["content"],
                    "reference": msgs[last_a]["content"],
                    "base": generate(model, tokenizer, prompt, max_new_tokens),
                    "_prompt_msgs": prompt,
                })

    # 5. Train -------------------------------------------------------------
    log(f"Training: {plan['epochs']} epoch(s), ~{total_steps} optimizer steps")
    model.train()
    train_result = trainer.train()

    final_loss = None
    if has_eval:
        final_loss = trainer.evaluate()["eval_loss"]
        log(f"Tuned eval loss {final_loss:.4f} (ppl {math.exp(final_loss):.2f})")

    if samples:
        log("Generating tuned-model answers…")
        model.eval()
        for s in samples:
            s["tuned"] = generate(model, tokenizer, s.pop("_prompt_msgs"), max_new_tokens)

    # 6. Decision ----------------------------------------------------------
    if base_loss is None:
        verdict, improved = "no-eval", None
    else:
        rel = (base_loss - final_loss) / base_loss
        improved = rel >= min_improvement
        verdict = "improved" if improved else "no-gain"
        log(f"Relative eval-loss change: {100 * rel:+.1f}% → {verdict}")

    # 7. Save --------------------------------------------------------------
    adapter_dir = out / "adapter"
    model.save_pretrained(str(adapter_dir))
    tokenizer.save_pretrained(str(adapter_dir))
    log(f"Adapter saved to {adapter_dir}")

    meta.update({
        "base_eval_loss": base_loss,
        "tuned_eval_loss": final_loss,
        "verdict": verdict,
        "improved": improved,
        "train_runtime_s": round(train_result.metrics.get("train_runtime", 0), 1),
        "total_runtime_s": round(time.time() - t0, 1),
        "log_history": trainer.state.log_history,
        "samples": samples,
        "adapter_dir": str(adapter_dir),
    })

    if merge:
        del trainer, model
        if hw.device == "cuda":
            torch.cuda.empty_cache()
        from .export import merge_adapter

        meta["merged_dir"] = str(merge_adapter(str(adapter_dir), str(out / "merged"), trust_remote_code=trust_remote_code))

    (out / "specforge_run.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False, default=str))
    write_report(meta, out / "report.md")
    log(f"Report: {out / 'report.md'}")
    return meta
