"""Dataset tests:  pytest tests/test_dataset.py -v"""
import json

import torch

from minillm.chat_format import encode_segments, render_conversation
from minillm.data import IGNORE_INDEX, TokenStream, load_source
from minillm.tokenizer import BPETokenizer

TOK = BPETokenizer.train(["hello world, what is 2 + 2? It is 4."] * 10, vocab_size=300)


def test_loss_mask_only_assistant():
    msgs = [{"role": "user", "content": "what is 2 + 2?"}, {"role": "assistant", "content": "It is 4."}]
    ids, mask = encode_segments(TOK, render_conversation(msgs))
    trained = TOK.decode([i for i, m in zip(ids, mask) if m])
    assert trained == "It is 4.<|end|>"  # user text is never a target


def test_batches_shift_by_one():
    ids = torch.arange(100)
    s = TokenStream(ids)
    x, y = s.get_batch(4, 16, torch.device("cpu"), torch.Generator().manual_seed(0))
    assert x.shape == y.shape == (4, 16)
    assert torch.equal(x[:, 1:], y[:, :-1])  # y is x shifted left by one token


def test_masked_targets_are_ignored():
    ids = torch.arange(50)
    mask = torch.zeros(50, dtype=torch.bool)
    s = TokenStream(ids, mask)
    _, y = s.get_batch(2, 8, torch.device("cpu"))
    assert (y == IGNORE_INDEX).all()


def test_formats(tmp_path):
    (tmp_path / "a.txt").write_text("para one\n\npara two")
    (tmp_path / "b.jsonl").write_text(
        json.dumps({"question": "q?", "answer": "a."}) + "\n" + json.dumps({"text": "plain"}) + "\n"
    )
    assert [d["kind"] for d in load_source(tmp_path / "a.txt")] == ["text", "text"]
    assert [d["kind"] for d in load_source(tmp_path / "b.jsonl")] == ["chat", "text"]
