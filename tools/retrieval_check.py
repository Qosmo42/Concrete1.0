"""Scripted conversation check for M4 knowledge packs, trigger policy, and BM25 retrieval.

Runs built-in sample conversations across all four starter packs (or a custom
line via ``--pack`` and ``--text``) and prints matched rules, trigger decision,
and the top-3 retrieved knowledge cards.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.config import load_config, resolve_app_path  # noqa: E402
from occi.events import Utterance  # noqa: E402
from occi.intelligence.retrieval import KnowledgeRetriever  # noqa: E402
from occi.intelligence.rules import match_pack_rules  # noqa: E402
from occi.intelligence.trigger import (  # noqa: E402
    build_pack_vocabulary,
    evaluate_trigger,
)
from occi.packs.loader import load_all_packs  # noqa: E402

SAMPLE_CONVERSATIONS: list[tuple[str, str, str]] = [
    (
        "sales",
        "Customer already has HDFC card",
        "I already have an HDFC credit card, why should I take yours?",
    ),
    (
        "sales",
        "Hindi/Hinglish pricing concern",
        "Is card ki annual fee bahut महंगा lag rahi hai",
    ),
    (
        "support",
        "Double charge billing",
        "My card was charged twice for the same order yesterday, please fix it.",
    ),
    (
        "software",
        "Monolith vs microservices",
        "Should we split our backend into microservices right now or keep a monolith?",
    ),
    (
        "business",
        "Scope change request",
        "Can you add these three extra analytics modules before Friday without changing cost?",
    ),
]


def main() -> int:
    """Run scripted retrieval checks across packs."""
    parser = argparse.ArgumentParser(description="OCCI M4 Retrieval Check")
    parser.add_argument("--pack", type=str, default=None, help="Pack ID (e.g. sales)")
    parser.add_argument("--text", type=str, default=None, help="Utterance from Other")
    args = parser.parse_args()

    config = load_config()
    packs_dir = resolve_app_path(config.packs.directory, app_dir=APP_DIR)
    load_res = load_all_packs(packs_dir)
    if load_res.warnings:
        print("Pack warnings:", load_res.warnings)

    retriever = KnowledgeRetriever()
    total_cards = retriever.index_packs(load_res.packs)
    print(f"Loaded {len(load_res.packs)} pack(s), {total_cards} total cards.\n")

    cases = (
        [(args.pack, "Custom query", args.text)]
        if args.pack and args.text
        else SAMPLE_CONVERSATIONS
    )

    try:
        for pack_id, label, text in cases:
            pack = load_res.packs.get(pack_id)
            if pack is None:
                print(f"Pack '{pack_id}' not found.")
                return 1
            utt = Utterance(
                id="demo-1",
                session_id="demo-sess",
                speaker="other",
                start_time=0.0,
                end_time=2.0,
                text=text,
                normalized_text=text,
                language="english",
                is_final=True,
            )
            matches = match_pack_rules(text, pack.manifest)
            cards = retriever.retrieve(pack=pack, recent_utterances=[utt], top_k=3)
            trig = evaluate_trigger(
                utt,
                matches,
                min_words=config.trigger.min_words,
                retrieval_score=cards[0].score if cards else 0.0,
                retrieval_threshold=config.trigger.retrieval_threshold,
                pack_vocabulary=build_pack_vocabulary(pack),
                score_threshold=config.trigger.score_threshold,
            )

            print(f"=== [{pack_id}] {label} ===")
            print(f"OTHER: {text}")
            print(
                f"Rules: {[m.intent for m in matches]} | Trigger: {trig.should_trigger} ({trig.reason})"
            )
            for idx, item in enumerate(cards, start=1):
                print(
                    f"  {idx}. {item.card.id} [{item.card.intent}] "
                    f"(score={item.score:.2f}, boosted={item.intent_boosted}): {item.card.title}"
                )
            print()
    finally:
        retriever.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
