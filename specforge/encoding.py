"""Turn normalized examples into token ids + labels.

Loss is computed only on assistant replies (prompts and system text are masked),
which is what you want for instruction tuning. Raw-text examples train on all tokens.
"""

from __future__ import annotations

from typing import Any, Dict, List

IGNORE = -100

# Used for base models that ship without a chat template.
DEFAULT_CHAT_TEMPLATE = (
    "{% for message in messages %}"
    "{{ '<|im_start|>' + message['role'] + '\n' + message['content'] + '<|im_end|>' + '\n' }}"
    "{% endfor %}"
    "{% if add_generation_prompt %}{{ '<|im_start|>assistant\n' }}{% endif %}"
)


def ensure_chat_template(tokenizer) -> bool:
    """Give the tokenizer a chat template if it has none. Returns True if one was added."""
    if getattr(tokenizer, "chat_template", None):
        return False
    tokenizer.chat_template = DEFAULT_CHAT_TEMPLATE
    return True


def ensure_pad_token(tokenizer) -> None:
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token or tokenizer.unk_token


def _ids(tokenizer, text: str) -> List[int]:
    return tokenizer(text, add_special_tokens=False)["input_ids"]


def _supports_system(tokenizer) -> bool:
    try:
        tokenizer.apply_chat_template(
            [{"role": "system", "content": "s"}, {"role": "user", "content": "u"}], tokenize=False
        )
        return True
    except Exception:
        return False


def _fold_system(messages: List[Dict[str, str]]) -> List[Dict[str, str]]:
    """For templates that reject a system role (e.g. some Gemma versions): prepend it to the first user turn."""
    if not messages or messages[0]["role"] != "system":
        return messages
    sys, rest = messages[0]["content"], [dict(m) for m in messages[1:]]
    for m in rest:
        if m["role"] == "user":
            m["content"] = f"{sys}\n\n{m['content']}"
            break
    return rest


def encode_example(tokenizer, ex: Dict[str, Any], max_len: int, system_ok: bool = True) -> Dict[str, List[int]]:
    if "text" in ex:
        ids = _ids(tokenizer, ex["text"])
        if tokenizer.eos_token_id is not None:
            ids = ids + [tokenizer.eos_token_id]
        if tokenizer.bos_token_id is not None and (not ids or ids[0] != tokenizer.bos_token_id):
            ids = [tokenizer.bos_token_id] + ids
        ids = ids[:max_len]
        return {"input_ids": ids, "labels": list(ids)}

    msgs = ex["messages"] if system_ok else _fold_system(ex["messages"])
    full = tokenizer.apply_chat_template(msgs, tokenize=False)
    ids = _ids(tokenizer, full)
    labels = [IGNORE] * len(ids)

    for i, m in enumerate(msgs):
        if m["role"] != "assistant":
            continue
        prefix = tokenizer.apply_chat_template(msgs[:i], tokenize=False, add_generation_prompt=True)
        upto = tokenizer.apply_chat_template(msgs[: i + 1], tokenize=False)
        start, end = len(_ids(tokenizer, prefix)), len(_ids(tokenizer, upto))
        for j in range(start, min(end, len(ids))):
            labels[j] = ids[j]

    ids, labels = ids[:max_len], labels[:max_len]
    return {"input_ids": ids, "labels": labels}


def encode_all(tokenizer, examples: List[Dict[str, Any]], max_len: int) -> List[Dict[str, List[int]]]:
    system_ok = _supports_system(tokenizer)
    out = []
    for ex in examples:
        enc = encode_example(tokenizer, ex, max_len, system_ok)
        if any(l != IGNORE for l in enc["labels"]):  # skip examples whose answer got fully truncated
            out.append(enc)
    return out


def token_length_p95(tokenizer, examples: List[Dict[str, Any]], sample: int = 400) -> int:
    system_ok = _supports_system(tokenizer)
    lens = sorted(len(encode_example(tokenizer, e, 10**9, system_ok)["input_ids"]) for e in examples[:sample])
    if not lens:
        return 0
    return lens[min(len(lens) - 1, int(len(lens) * 0.95))]


class Collator:
    """Right-pads a batch; padded label positions are ignored by the loss."""

    def __init__(self, pad_id: int):
        self.pad_id = pad_id

    def __call__(self, batch):
        import torch

        n = max(len(b["input_ids"]) for b in batch)
        ids = torch.full((len(batch), n), self.pad_id, dtype=torch.long)
        lab = torch.full((len(batch), n), IGNORE, dtype=torch.long)
        att = torch.zeros((len(batch), n), dtype=torch.long)
        for i, b in enumerate(batch):
            L = len(b["input_ids"])
            ids[i, :L] = torch.tensor(b["input_ids"])
            lab[i, :L] = torch.tensor(b["labels"])
            att[i, :L] = 1
        return {"input_ids": ids, "labels": lab, "attention_mask": att}
