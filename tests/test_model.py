"""Model tests:  pytest tests/test_model.py -v"""
import math

import torch

from minillm.config import ModelConfig
from minillm.model import MiniGPT

CFG = ModelConfig(vocab_size=100, block_size=32, n_layer=2, n_head=2, n_embd=32, dropout=0.0)


def test_shapes_and_initial_loss():
    torch.manual_seed(0)
    m = MiniGPT(CFG)
    x = torch.randint(0, 100, (4, 32))
    logits, loss = m(x, x)
    assert logits.shape == (4, 32, 100)
    # random weights => roughly uniform prediction => loss ~ ln(vocab)
    assert abs(loss.item() - math.log(100)) < 0.3


def test_causal_mask_blocks_the_future():
    torch.manual_seed(0)
    m = MiniGPT(CFG).eval()
    a = torch.randint(0, 100, (1, 10))
    b = a.clone()
    b[0, 7:] = (b[0, 7:] + 1) % 100  # change only the future (positions 7..9)
    la, _ = m(a)
    lb, _ = m(b)
    assert torch.allclose(la[0, :7], lb[0, :7], atol=1e-5)  # past predictions unchanged
    assert not torch.allclose(la[0, 7:], lb[0, 7:])


def test_can_overfit_a_tiny_batch():
    torch.manual_seed(0)
    m = MiniGPT(CFG)
    opt = m.configure_optimizer(3e-3, 0.0, (0.9, 0.95), torch.device("cpu"))
    x = torch.randint(0, 100, (2, 33))
    first = None
    for _ in range(150):
        _, loss = m(x[:, :-1], x[:, 1:])
        first = first or loss.item()
        opt.zero_grad()
        loss.backward()
        opt.step()
    assert loss.item() < 0.2 * first  # backprop + AdamW really learn


def test_attention_rows_sum_to_one():
    m = MiniGPT(CFG).eval()
    maps = m.attention_maps(torch.randint(0, 100, (1, 12)))
    assert len(maps) == CFG.n_layer
    assert torch.allclose(maps[0].sum(-1), torch.ones(1, CFG.n_head, 12), atol=1e-5)
    assert torch.all(maps[0][0, 0].triu(1) == 0)  # no weight on future tokens
