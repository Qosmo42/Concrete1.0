"""Interactive chat with a base model, a run/adapter, or a merged model."""

from __future__ import annotations

from typing import Optional

from . import encoding as E
from .export import base_of, resolve_run
from .hardware import dtype_kwarg


def load_for_inference(path: str, base: Optional[str] = None, trust_remote_code: bool = False):
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    target, meta = resolve_run(path)
    if torch.cuda.is_available():
        kw = {dtype_kwarg(): torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16, "device_map": {"": 0}}
    else:
        kw = {dtype_kwarg(): torch.float32}
    adapter_base = base or base_of(target)
    tok = AutoTokenizer.from_pretrained(str(target), trust_remote_code=trust_remote_code)
    if adapter_base:
        from peft import PeftModel

        model = AutoModelForCausalLM.from_pretrained(adapter_base, trust_remote_code=trust_remote_code, **kw)
        model = PeftModel.from_pretrained(model, str(target))
    else:
        model = AutoModelForCausalLM.from_pretrained(str(target), trust_remote_code=trust_remote_code, **kw)
    if not torch.cuda.is_available() and torch.backends.mps.is_available():
        model = model.to("mps")
    E.ensure_chat_template(tok)
    E.ensure_pad_token(tok)
    model.eval()
    return model, tok, meta


def repl(path: str, system: Optional[str] = None, base: Optional[str] = None,
         max_new_tokens: int = 512, temperature: float = 0.3, trust_remote_code: bool = False) -> None:
    import torch
    from transformers import TextStreamer

    model, tok, meta = load_for_inference(path, base, trust_remote_code)
    system = system if system is not None else meta.get("system_prompt")
    history = [{"role": "system", "content": system}] if system else []
    if history and not E._supports_system(tok):
        history = []
        print("(this chat template has no system role; system prompt will be prepended to your first message)")
    pending_sys = system if system and not history else None

    streamer = TextStreamer(tok, skip_prompt=True, skip_special_tokens=True)
    print("SpecForge chat — /reset to clear history, /exit to quit.\n")
    while True:
        try:
            user = input("you> ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if not user:
            continue
        if user in ("/exit", "/quit"):
            break
        if user == "/reset":
            history = history[:1] if history and history[0]["role"] == "system" else []
            continue
        if pending_sys and not any(m["role"] == "user" for m in history):
            user = f"{pending_sys}\n\n{user}"
        history.append({"role": "user", "content": user})
        ids = tok.apply_chat_template(history, add_generation_prompt=True, return_tensors="pt")
        if not isinstance(ids, torch.Tensor):
            ids = ids["input_ids"]
        ids = ids.to(model.device)
        print("model> ", end="", flush=True)
        with torch.no_grad():
            out = model.generate(
                input_ids=ids, attention_mask=torch.ones_like(ids), max_new_tokens=max_new_tokens,
                do_sample=temperature > 0, temperature=max(temperature, 1e-5), top_p=0.9,
                streamer=streamer, pad_token_id=tok.pad_token_id,
            )
        reply = tok.decode(out[0, ids.shape[1]:], skip_special_tokens=True).strip()
        history.append({"role": "assistant", "content": reply})
