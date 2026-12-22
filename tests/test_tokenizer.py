"""Tokenizer tests:  pytest tests/test_tokenizer.py -v"""
from minillm.tokenizer import SPECIAL_TOKENS, BPETokenizer

TEXT = ["the cat sat on the mat. the cat ate the rat."] * 20 + ["Smart contracts run on Ethereum. 🚀 ünïcödé"]


def test_roundtrip_any_text():
    tok = BPETokenizer.train(TEXT, vocab_size=300)
    for s in TEXT + ["never seen before: zxqv 12345 ✨", ""]:
        assert tok.decode(tok.encode(s)) == s  # byte-level => lossless for ANY input


def test_merges_compress_text():
    tok = BPETokenizer.train(TEXT, vocab_size=320)
    raw_bytes = len("the cat sat on the mat".encode())
    assert len(tok.encode("the cat sat on the mat")) < raw_bytes
    assert tok.vocab_size == len(SPECIAL_TOKENS) + 256 + len(tok.merges)


def test_special_tokens_are_single_ids():
    tok = BPETokenizer.train(TEXT, vocab_size=300)
    ids = tok.encode("<|user|>hi<|end|>")
    assert ids[0] == tok.special_id("<|user|>") and ids[-1] == tok.end_id
    # with allow_special=False the same string is just characters
    assert tok.special_id("<|user|>") not in tok.encode("<|user|>", allow_special=False)


def test_save_load(tmp_path):
    tok = BPETokenizer.train(TEXT, vocab_size=310)
    tok.save(tmp_path / "t.json")
    tok2 = BPETokenizer.load(tmp_path / "t.json")
    assert tok2.encode(TEXT[0]) == tok.encode(TEXT[0])
