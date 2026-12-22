"""
A byte-level Byte-Pair-Encoding (BPE) tokenizer, written from scratch.

Why do we need a tokenizer?
---------------------------
Neural networks work with numbers, not text. A tokenizer converts text into
a list of integers ("token IDs") and back again:

    "Hello world"  --encode-->  [612, 1033]  --decode-->  "Hello world"

How byte-level BPE works
------------------------
1. Start with the 256 possible byte values. Any text (any language, emoji,
   code) is a sequence of UTF-8 bytes, so nothing is ever "unknown".
2. Count how often every *adjacent pair* of tokens appears in the corpus.
3. Merge the most frequent pair into a brand new token, e.g. ("t","h") -> "th".
4. Repeat until the vocabulary reaches the target size.

Frequent words end up as a single token ("blockchain"), rare words are
split into pieces ("re", "entr", "ancy"), and anything never seen falls
back to raw bytes.

Token ID layout of this tokenizer
---------------------------------
    0 .. S-1          special tokens (<|pad|>, <|bos|>, <|user|>, ...)
    S .. S+255        the 256 raw bytes
    S+256 ..          learned merges, in the order they were learned

Special tokens
--------------
Special tokens are never produced by splitting normal text; they are
inserted by our own code to mark structure: beginning/end of a document,
who is speaking in a chat, where a tool call starts, etc.
"""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Iterable

SPECIAL_TOKENS: list[str] = [
    "<|pad|>",  # padding (never predicted)
    "<|bos|>",  # beginning of sequence
    "<|eos|>",  # end of sequence / document separator
    "<|system|>",  # start of a system message
    "<|user|>",  # start of a user message
    "<|assistant|>",  # start of an assistant message
    "<|tool_call|>",  # assistant is emitting a structured tool call (JSON follows)
    "<|tool|>",  # start of a tool result injected by the application
    "<|end|>",  # end of the current message
]

# Pre-tokenisation: before BPE, text is cut into "chunks" with this regex and
# merges never cross chunk borders. This keeps words, numbers and punctuation
# apart (we never learn a token like "e." or "s the").
#   - contractions:            's 't 're ...
#   - words with leading space: " blockchain"
#   - single digits:            "2" "5" "0" (helps the model copy numbers)
#   - punctuation runs:         '":' or ' {'
#   - whitespace
PRETOKENIZE_PATTERN = r"""'(?:s|t|re|ve|m|ll|d)| ?[A-Za-z]+| ?[0-9]| ?[^\sA-Za-z0-9]+|\s+(?!\S)|\s+"""


class BPETokenizer:
    def __init__(
        self,
        merges: list[tuple[int, int]] | None = None,
        special_tokens: list[str] | None = None,
        pattern: str = PRETOKENIZE_PATTERN,
    ) -> None:
        self.special_tokens = list(special_tokens or SPECIAL_TOKENS)
        self.special_to_id = {tok: i for i, tok in enumerate(self.special_tokens)}
        self.byte_offset = len(self.special_tokens)
        self.pattern = pattern
        self._compiled = re.compile(pattern)
        self._special_re = re.compile("(" + "|".join(re.escape(t) for t in self.special_tokens) + ")")
        self.merges: list[tuple[int, int]] = [tuple(m) for m in (merges or [])]  # type: ignore[misc]
        self._rebuild()

    # ------------------------------------------------------------------ setup
    def _rebuild(self) -> None:
        """Build the vocabulary (id -> bytes) and merge ranks from the merge list."""
        self.vocab: dict[int, bytes] = {i: t.encode() for i, t in enumerate(self.special_tokens)}
        for b in range(256):
            self.vocab[self.byte_offset + b] = bytes([b])
        self.merge_ranks: dict[tuple[int, int], int] = {}
        first_merge_id = self.byte_offset + 256
        for rank, (a, b) in enumerate(self.merges):
            new_id = first_merge_id + rank
            self.vocab[new_id] = self.vocab[a] + self.vocab[b]
            self.merge_ranks[(a, b)] = rank
        self._cache: dict[str, list[int]] = {}

    @property
    def vocab_size(self) -> int:
        return self.byte_offset + 256 + len(self.merges)

    def special_id(self, token: str) -> int:
        return self.special_to_id[token]

    @property
    def pad_id(self) -> int:
        return self.special_to_id["<|pad|>"]

    @property
    def bos_id(self) -> int:
        return self.special_to_id["<|bos|>"]

    @property
    def eos_id(self) -> int:
        return self.special_to_id["<|eos|>"]

    @property
    def end_id(self) -> int:
        return self.special_to_id["<|end|>"]

    @property
    def tool_call_id(self) -> int:
        return self.special_to_id["<|tool_call|>"]

    def is_special(self, token_id: int) -> bool:
        return 0 <= token_id < self.byte_offset

    # --------------------------------------------------------------- training
    @classmethod
    def train(
        cls,
        texts: Iterable[str],
        vocab_size: int = 4096,
        min_frequency: int = 2,
        verbose: bool = False,
        special_tokens: list[str] | None = None,
    ) -> "BPETokenizer":
        """
        Learn merges from raw text.

        Efficiency trick: we only count *unique* chunks (with their frequency)
        and keep an index pair -> chunks containing it, so each merge only
        touches the chunks that actually contain the merged pair.
        """
        tok = cls(special_tokens=special_tokens)
        num_merges = vocab_size - tok.byte_offset - 256
        if num_merges < 0:
            raise ValueError(f"vocab_size must be >= {tok.byte_offset + 256}")

        # 1) Count chunk frequencies. Special-token strings are removed so the
        #    tokenizer never learns them from data.
        chunk_counts: Counter[str] = Counter()
        for text in texts:
            for part in tok._special_re.split(text):
                if part and part not in tok.special_to_id:
                    chunk_counts.update(tok._compiled.findall(part))

        words: list[list[int]] = [[tok.byte_offset + b for b in c.encode("utf-8")] for c in chunk_counts]
        freqs: list[int] = list(chunk_counts.values())

        # 2) Count all adjacent pairs.
        pair_counts: dict[tuple[int, int], int] = defaultdict(int)
        where: dict[tuple[int, int], set[int]] = defaultdict(set)
        for wi, w in enumerate(words):
            for pair in zip(w, w[1:]):
                pair_counts[pair] += freqs[wi]
                where[pair].add(wi)

        merges: list[tuple[int, int]] = []
        for i in range(num_merges):
            if not pair_counts:
                break
            best, count = max(pair_counts.items(), key=lambda kv: kv[1])
            if count < min_frequency:
                break
            new_id = tok.byte_offset + 256 + i
            merges.append(best)

            # 3) Replace the pair in every chunk that contains it and update counts.
            touched: set[tuple[int, int]] = set()
            for wi in where.pop(best, set()):
                w = words[wi]
                if not any(p == best for p in zip(w, w[1:])):
                    continue  # stale index entry
                f = freqs[wi]
                for pair in zip(w, w[1:]):
                    pair_counts[pair] -= f
                    touched.add(pair)
                new_w = _merge(w, best, new_id)
                words[wi] = new_w
                for pair in zip(new_w, new_w[1:]):
                    pair_counts[pair] += f
                    where[pair].add(wi)
                    touched.add(pair)
            for pair in touched:
                if pair_counts.get(pair, 0) <= 0:
                    pair_counts.pop(pair, None)
            pair_counts.pop(best, None)

            if verbose and (i + 1) % 500 == 0:
                tok_str = (tok.vocab.get(best[0], b"?") + tok.vocab.get(best[1], b"?")).decode("utf-8", "replace")
                print(f"  merge {i + 1:5d}/{num_merges}: {tok_str!r} (count={count})")
            # keep vocab growing so verbose printing can show learned strings
            tok.vocab[new_id] = tok.vocab[best[0]] + tok.vocab[best[1]]

        tok.merges = merges
        tok._rebuild()
        return tok

    # --------------------------------------------------------------- encoding
    def _encode_chunk(self, chunk: str) -> list[int]:
        cached = self._cache.get(chunk)
        if cached is not None:
            return cached
        ids = [self.byte_offset + b for b in chunk.encode("utf-8")]
        while len(ids) >= 2:
            # find the adjacent pair that was learned EARLIEST (lowest rank)
            ranked = [(self.merge_ranks.get(p, 1 << 30), idx) for idx, p in enumerate(zip(ids, ids[1:]))]
            rank, _ = min(ranked)
            if rank == 1 << 30:
                break  # no more merges apply
            pair = self.merges[rank]
            ids = _merge(ids, pair, self.byte_offset + 256 + rank)
        if len(self._cache) < 200_000:
            self._cache[chunk] = ids
        return ids

    def encode_ordinary(self, text: str) -> list[int]:
        """Encode text, treating special-token strings as normal characters."""
        out: list[int] = []
        for chunk in self._compiled.findall(text):
            out.extend(self._encode_chunk(chunk))
        return out

    def encode(self, text: str, allow_special: bool = True) -> list[int]:
        """Encode text. With allow_special, strings like '<|user|>' become their special ID."""
        if not allow_special:
            return self.encode_ordinary(text)
        out: list[int] = []
        for part in self._special_re.split(text):
            if not part:
                continue
            if part in self.special_to_id:
                out.append(self.special_to_id[part])
            else:
                out.extend(self.encode_ordinary(part))
        return out

    # --------------------------------------------------------------- decoding
    def decode(self, ids: Iterable[int], skip_special: bool = False) -> str:
        parts: list[bytes] = []
        for i in ids:
            i = int(i)
            if skip_special and self.is_special(i):
                continue
            parts.append(self.vocab.get(i, b"\xef\xbf\xbd"))  # U+FFFD for unknown ids
        return b"".join(parts).decode("utf-8", errors="replace")

    def token_to_str(self, token_id: int) -> str:
        """Human-readable string for a single token (useful for visualisation)."""
        return self.vocab.get(int(token_id), b"?").decode("utf-8", errors="replace")

    # ------------------------------------------------------------ persistence
    def save(self, path: str | Path) -> None:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        data = {
            "type": "byte-level-bpe",
            "version": 1,
            "pattern": self.pattern,
            "special_tokens": self.special_tokens,
            "merges": [list(m) for m in self.merges],
        }
        path.write_text(json.dumps(data))

    @classmethod
    def load(cls, path: str | Path) -> "BPETokenizer":
        data = json.loads(Path(path).read_text())
        return cls(
            merges=[tuple(m) for m in data["merges"]],
            special_tokens=data["special_tokens"],
            pattern=data["pattern"],
        )


def _merge(ids: list[int], pair: tuple[int, int], new_id: int) -> list[int]:
    """Replace every non-overlapping occurrence of `pair` in `ids` with `new_id`."""
    out: list[int] = []
    i = 0
    n = len(ids)
    while i < n:
        if i < n - 1 and ids[i] == pair[0] and ids[i + 1] == pair[1]:
            out.append(new_id)
            i += 2
        else:
            out.append(ids[i])
            i += 1
    return out
