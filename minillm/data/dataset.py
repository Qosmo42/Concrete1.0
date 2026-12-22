"""
Turning a long token stream into training batches.

Next-token prediction in one picture
------------------------------------
Take a window of block_size + 1 tokens from the stream:

    tokens:  [ The, cat, sat, on, the, mat ]
    x (in):  [ The, cat, sat, on, the ]
    y (out): [ cat, sat, on,  the, mat ]

At every position t the model sees x[0..t] and must predict y[t] = x[t+1].
One window therefore gives block_size training examples at once.

Positions whose target is not trainable (user text, tool results) get the
label -100, which PyTorch's cross_entropy ignores.
"""

from __future__ import annotations

from pathlib import Path

import torch

IGNORE_INDEX = -100


class TokenStream:
    def __init__(self, ids: torch.Tensor, mask: torch.Tensor | None = None) -> None:
        self.ids = ids.long()
        self.mask = mask.bool() if mask is not None else torch.ones_like(self.ids, dtype=torch.bool)
        if len(self.ids) != len(self.mask):
            raise ValueError("ids and mask must have the same length")

    @classmethod
    def load(cls, path: str | Path) -> "TokenStream":
        data = torch.load(path, map_location="cpu", weights_only=True)
        return cls(data["ids"], data["mask"])

    def __len__(self) -> int:
        return len(self.ids)

    def get_batch(
        self, batch_size: int, block_size: int, device: torch.device, generator: torch.Generator | None = None
    ) -> tuple[torch.Tensor, torch.Tensor]:
        if len(self.ids) <= block_size + 1:
            raise ValueError(
                f"Dataset has only {len(self.ids)} tokens; need more than block_size+1={block_size + 1}. "
                "Add more data or reduce model.block_size."
            )
        starts = torch.randint(0, len(self.ids) - block_size - 1, (batch_size,), generator=generator)
        offsets = torch.arange(block_size + 1)
        idx = starts[:, None] + offsets[None, :]  # (B, T+1)
        window = self.ids[idx]
        wmask = self.mask[idx]
        x = window[:, :-1]
        y = window[:, 1:].clone()
        y[~wmask[:, 1:]] = IGNORE_INDEX  # untrainable targets are ignored by the loss
        return x.to(device), y.to(device)
