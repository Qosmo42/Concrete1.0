"""
Raw text completion (no chat template) - shows the model as a pure next-token predictor.

    python -m scripts.complete "A smart contract is" --temperature 0.8
"""
import argparse

from minillm.inference import GenerationSettings, InferenceEngine


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("prompt")
    ap.add_argument("--checkpoint", default=None)
    ap.add_argument("--temperature", type=float, default=0.8)
    ap.add_argument("--top-k", type=int, default=40)
    ap.add_argument("--max-new-tokens", type=int, default=80)
    ap.add_argument("--seed", type=int, default=None)
    a = ap.parse_args()
    engine = InferenceEngine.from_checkpoint(a.checkpoint)
    s = GenerationSettings(a.max_new_tokens, a.temperature, a.top_k, a.seed)
    print(engine.complete(a.prompt, s))


if __name__ == "__main__":
    main()
