"""Lint all OCCI knowledge packs for self-consistency, schema integrity, and release readiness."""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass, field
from pathlib import Path

from pydantic import ValidationError

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.intelligence.output_schema import (  # noqa: E402
    find_banned_phrases,
    find_unverified_issues,
)
from occi.packs.loader import (  # noqa: E402
    KnowledgeCard,
    PackManifest,
    is_placeholder_fact,
    load_pack_claims,
)


@dataclass
class PackLintResult:
    """Aggregated diagnostics across all discovered knowledge packs."""

    pack_count: int = 0
    card_count: int = 0
    draft_cards: list[str] = field(default_factory=list)
    flagged_replies: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    placeholder_cards: list[str] = field(default_factory=list)


def lint_packs(packs_dir: Path) -> PackLintResult:
    """Validate every pack and card under ``packs_dir``."""
    res = PackLintResult()
    if not packs_dir.is_dir():
        res.errors.append(f"Packs directory not found: {packs_dir}")
        return res

    global_ids: dict[str, str] = {}
    for pack_dir in sorted(packs_dir.iterdir()):
        if not pack_dir.is_dir() or pack_dir.name.startswith("."):
            continue
        manifest_path = pack_dir / "pack.json"
        if not manifest_path.is_file():
            res.errors.append(f"Missing pack.json in {pack_dir}")
            continue
        try:
            manifest = PackManifest.model_validate(
                json.loads(manifest_path.read_text(encoding="utf-8"))
            )
        except (OSError, json.JSONDecodeError, ValidationError, ValueError) as exc:
            res.errors.append(f"Invalid pack manifest '{manifest_path}': {exc}")
            continue

        res.pack_count += 1
        claims_map, claim_warnings = load_pack_claims(pack_dir)
        res.errors.extend(claim_warnings)
        if not (pack_dir / "claims.yaml").is_file():
            res.errors.append(f"Missing claims.yaml in pack '{manifest.id}'")
        cards_dir = pack_dir / "cards"
        if not cards_dir.is_dir():
            res.errors.append(f"Missing cards/ directory in '{manifest.id}'")
            continue

        for card_path in sorted(cards_dir.glob("*.json")):
            try:
                card = KnowledgeCard.model_validate(
                    json.loads(card_path.read_text(encoding="utf-8"))
                )
            except (OSError, json.JSONDecodeError, ValidationError, ValueError) as exc:
                res.errors.append(f"Invalid card '{card_path}': {exc}")
                continue

            res.card_count += 1
            card_ref = f"{manifest.id}/{card.id}"
            if card.id in global_ids:
                res.errors.append(
                    f"Duplicate card id '{card.id}' in '{card_path}' (already in '{global_ids[card.id]}')"
                )
            else:
                global_ids[card.id] = str(card_path)

            cleaned_facts = [f.strip() for f in card.facts if f.strip()]
            if not cleaned_facts:
                res.errors.append(f"Empty facts in card '{card_ref}'")

            has_placeholder = any(is_placeholder_fact(f) for f in card.facts)
            if has_placeholder:
                res.placeholder_cards.append(card_ref)
                if card.status != "draft":
                    res.errors.append(
                        f"Card '{card_ref}' has placeholder fact(s) without status='draft'"
                    )

            if card.status == "draft":
                res.draft_cards.append(card_ref)
                if manifest.release:
                    res.errors.append(
                        f"Release pack '{manifest.id}' contains draft card '{card.id}'"
                    )

            if manifest.release and has_placeholder:
                res.errors.append(
                    f"Release pack '{manifest.id}' contains placeholder fact in '{card.id}'"
                )

            if manifest.release and (
                not card.approved_by.strip()
                or not (card.approved_at.strip() or card.last_reviewed.strip())
            ):
                res.errors.append(
                    f"Release pack '{manifest.id}' card '{card.id}' lacks approved_by or review/approval date"
                )

            for field_name, reply in (
                ("approved_reply_en", card.approved_reply_en),
                ("approved_reply_hi", card.approved_reply_hi),
            ):
                unverified = find_unverified_issues(
                    reply, [card], pack_claims=claims_map
                )
                if unverified:
                    res.flagged_replies.append(
                        f"{card_ref}.{field_name}: unverified={unverified}"
                    )
                banned = find_banned_phrases(reply, [card])
                if banned:
                    res.flagged_replies.append(
                        f"{card_ref}.{field_name}: banned={banned}"
                    )

    return res


def main() -> int:
    """CLI entry point for ``python tools/lint_packs.py``."""
    packs_dir = APP_DIR / "packs"
    res = lint_packs(packs_dir)
    print(
        f"Linted {res.card_count} card(s) across {res.pack_count} pack(s): "
        f"{len(res.flagged_replies)} approved reply issue(s), "
        f"{len(res.errors)} structural error(s), "
        f"{len(res.draft_cards)} draft card(s) ({len(res.placeholder_cards)} with placeholder facts)."
    )
    for item in res.errors:
        print(f"ERROR: {item}")
    for item in res.flagged_replies:
        print(f"FLAGGED_REPLY: {item}")
    return 1 if (res.errors or res.flagged_replies) else 0


if __name__ == "__main__":
    raise SystemExit(main())
