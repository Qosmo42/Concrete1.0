"""Inference + agent tests using a tiny UNTRAINED model:  pytest tests/test_inference.py -v"""
import torch

from minillm.config import ModelConfig
from minillm.inference import GenerationSettings, InferenceEngine
from minillm.model import MiniGPT
from minillm.tokenizer import BPETokenizer
from minillm.tools.agent import AgentSettings, ChatAgent

TOK = BPETokenizer.train(["hello world"] * 10, vocab_size=280)


def make_engine():
    torch.manual_seed(0)
    m = MiniGPT(ModelConfig(vocab_size=TOK.vocab_size, block_size=64, n_layer=1, n_head=2, n_embd=32))
    return InferenceEngine(m, TOK, torch.device("cpu"))


def test_greedy_is_deterministic():
    e = make_engine()
    s = GenerationSettings(max_new_tokens=10, temperature=0)
    a = [t.id for t in e.stream([TOK.bos_id], s)]
    b = [t.id for t in e.stream([TOK.bos_id], s)]
    assert a == b and len(a) <= 10


def test_top_k_one_equals_greedy():
    e = make_engine()
    greedy = [t.id for t in e.stream([TOK.bos_id], GenerationSettings(8, temperature=0))]
    topk1 = [t.id for t in e.stream([TOK.bos_id], GenerationSettings(8, temperature=1.0, top_k=1, seed=3))]
    assert greedy == topk1


def test_long_prompt_is_cropped_to_context():
    e = make_engine()
    out = list(e.stream([TOK.bos_id] * 500, GenerationSettings(3, temperature=0)))
    assert len(out) <= 3


def test_agent_always_finishes():
    agent = ChatAgent(make_engine())
    events = list(agent.run([{"role": "user", "content": "hello"}], AgentSettings(max_new_tokens=20, temperature=1.0)))
    assert events[-1]["type"] == "final"
