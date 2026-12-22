# Markov Text Generator

A dependency-free word-level Markov language model that learns local token transitions from a text corpus and generates reproducible text with seeded sampling.

## What it does

- Tokenizes words and punctuation into a compact vocabulary.
- Learns an order-`n` transition table from observed token sequences.
- Selects a next token from the learned conditional distribution.
- Supports deterministic generation through an explicit random seed.
- Emits generated text and model statistics as JSON.
- Uses only the Python standard library.

This is an interpretable generative AI baseline: every generated token comes from a visible transition learned in the corpus. It is deliberately not a neural language model and does not understand semantics.

## Quick start

```bash
python -m venv .venv
. .venv/bin/activate       # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
python -m markov_generator.cli \
  --corpus examples/corpus.txt \
  --order 2 \
  --length 40 \
  --seed 7 \
  --output report.json
```

## Methodology

For an order-2 model, the state `token_a|token_b` stores all tokens that followed that pair in the corpus. Generation starts from a learned sentence-start state, then repeatedly samples from the corresponding transition list. A larger order preserves more local context but needs a larger corpus.

Punctuation is tokenized separately and detokenized without an extra space before punctuation, making the example output readable while keeping the model simple.

## CLI options

| Option | Description |
|---|---|
| `--corpus` | Plain-text training corpus. |
| `--order` | Number of previous tokens used as state (default: `2`). |
| `--length` | Number of tokens to generate (default: `30`). |
| `--seed` | Reproducibility seed (default: `7`). |
| `--start` | Optional exact starting state. |
| `--output` | Optional JSON report path; output is also printed. |

## Development

```bash
python -m unittest discover -s tests -v
python -m markov_generator.cli --corpus examples/corpus.txt --order 2 --length 30
```

## Limitations

- The model has no semantic understanding or long-range memory.
- Generated quality depends heavily on corpus size and order.
- Rare states may force a restart at a learned sentence-start state.
- This educational implementation does not train neural embeddings or use external libraries.

## License

MIT. See [LICENSE](LICENSE).
