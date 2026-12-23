"""Prompt assembly, reply language detection, and strict token-budget enforcement.

Builds chat completion messages within ``n_ctx - max_tokens`` by first dropping
oldest conversation turns and then trimming retrieved card details when needed.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass

from occi.conversation.context import ContextState
from occi.conversation.redact import redact_sensitive_text
from occi.events import Utterance
from occi.intelligence.retrieval import RetrievedCard
from occi.packs.loader import KnowledgePack

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_ROMAN_HINDI_MARKERS = {
    "kya",
    "hai",
    "hain",
    "nahi",
    "nhi",
    "haan",
    "aap",
    "mera",
    "meri",
    "hum",
    "hamara",
    "kitna",
    "kitni",
    "kaise",
    "kyun",
    "kyon",
    "kab",
    "kahan",
    "kaun",
    "mein",
    "chahiye",
    "theek",
    "bilkul",
    "bahut",
    "lekin",
    "paisa",
    "paise",
    "mehenga",
    "samajh",
    "batayein",
    "batao",
    "karo",
    "karna",
    "raha",
    "rhi",
    "hoga",
    "wala",
    "wali",
}


def resolve_reply_language(
    setting: str,
    recent_utterances: list[Utterance],
) -> str:
    """Resolve effective reply language from setting and recent ``Other`` speech.

    In ``match_other`` mode, English speech produces ``english`` while Hindi or
    Hinglish speech produces ``hinglish_roman`` for quick reading aloud.
    """
    if setting != "match_other":
        return setting

    other_texts = [
        (u.normalized_text or u.text)
        for u in recent_utterances
        if u.speaker == "other" and u.is_final
    ]
    if not other_texts:
        return "english"

    sample = " ".join(other_texts[-3:])
    if _DEVANAGARI_RE.search(sample):
        return "hinglish_roman"

    tokens = re.findall(r"[a-zA-Z]+", sample.lower())
    if not tokens:
        return "english"
    hindi_hits = sum(1 for tok in tokens if tok in _ROMAN_HINDI_MARKERS)
    if hindi_hits >= 2 or (hindi_hits / len(tokens)) >= 0.2:
        return "hinglish_roman"
    return "english"


def format_reply_language_instruction(resolved_language: str) -> str:
    """Return a clear prompt instruction describing the desired output language."""
    mapping = {
        "english": "English",
        "hinglish_roman": (
            "Hinglish (write Hindi words naturally in Roman script, the way people text)"
        ),
        "hindi_devanagari": "Hindi (Devanagari script)",
    }
    return mapping.get(resolved_language, "English")


def default_token_counter(text: str) -> int:
    """Conservative fallback token counter used when no model tokenizer is loaded."""
    if not text:
        return 0
    # ~3 chars per token conservatively covers English and Devanagari Unicode overhead.
    return max(1, (len(text) + 2) // 3)


def _format_cards_block(
    cards: list[RetrievedCard],
    compact_level: int = 0,
    resolved_language: str = "english",
) -> str:
    """Render retrieved cards; match approved reply language and compact when over budget."""
    if not cards:
        return "(none)"

    use_hi = resolved_language in {"hinglish_roman", "hindi_devanagari"}
    blocks: list[str] = []
    for idx, rc in enumerate(cards):
        card = rc.card
        if idx > 0:
            # Keep only ID, intent, and title for secondary cards so prompts stay <= 500 tokens.
            blocks.append(f"- [{card.id}] ({card.intent}) {card.title}")
            continue
        quotable = card.quotable_facts()
        if compact_level >= 3:
            fact = quotable[0][:100] if quotable else ""
            suffix = f": {fact}" if fact else ""
            blocks.append(f"- [{card.id}] ({card.intent}) {card.title}{suffix}")
            continue

        lines = [f"- ID: {card.id} | Intent: {card.intent} | Title: {card.title}"]
        if quotable:
            facts_limit = 2 if compact_level >= 1 else len(quotable)
            lines.append("  Facts: " + "; ".join(quotable[:facts_limit]))
        elif card.status == "draft":
            lines.append(
                "  Facts: none verified yet (draft card — do not invent figures)"
            )
        if use_hi:
            lines.append(f"  Approved HI: {card.approved_reply_hi}")
        else:
            lines.append(f"  Approved EN: {card.approved_reply_en}")
        if card.do_not_say and compact_level <= 1:
            lines.append("  Do NOT say: " + "; ".join(card.do_not_say))
        blocks.append("\n".join(lines))
    return "\n".join(blocks)


def _format_compact_context(context: ContextState, max_chars: int = 180) -> str:
    """Render one redacted summary line with open issue/topic and key entities."""
    parts: list[str] = []
    active = [i for i in context.open_issues if not i.resolved]
    if active:
        latest = active[-2:]
        issue_bits = [
            f"{issue.type} ({issue.summary[:40]})" if issue.summary else issue.type
            for issue in latest
        ]
        parts.append("open=" + ", ".join(issue_bits))
    elif context.current_topic and context.current_topic != "General inquiry":
        parts.append(f"topic={context.current_topic}")

    entities_line = _format_entities_block(context)
    if entities_line != "none":
        parts.append(entities_line)
    elif not parts and context.summary:
        parts.append(" ".join(context.summary.split())[:100])

    raw = "; ".join(parts) if parts else "New conversation"
    clean = " ".join(redact_sensitive_text(raw).split())
    if len(clean) > max_chars:
        return clean[: max(10, max_chars - 3)].rstrip() + "..."
    return clean


def _format_entities_block(context: ContextState) -> str:
    parts: list[str] = []
    ent = context.entities
    if ent.competitors:
        parts.append("competitors=" + ", ".join(ent.competitors))
    if ent.products:
        parts.append("products=" + ", ".join(ent.products))
    if ent.amounts:
        parts.append("amounts=" + ", ".join(ent.amounts))
    if ent.dates:
        parts.append("dates=" + ", ".join(ent.dates))
    if ent.deadlines:
        parts.append("deadlines=" + ", ".join(ent.deadlines))
    return "; ".join(parts) if parts else "none"


def _format_open_issues_block(context: ContextState) -> str:
    active = [i for i in context.open_issues if not i.resolved]
    if not active:
        return "none"
    return "; ".join(
        f"{issue.type} (turns {issue.first_turn}-{issue.last_turn}: {issue.summary})"
        for issue in active
    )


def _format_turns_block(turns: list[Utterance]) -> str:
    if not turns:
        return "(no turns yet)"
    lines: list[str] = []
    for utt in turns:
        speaker = "YOU" if utt.speaker == "you" else "OTHER"
        text = redact_sensitive_text(utt.normalized_text or utt.text).strip()
        if text:
            lines.append(f"{speaker}: {text}")
    return "\n".join(lines) if lines else "(no turns yet)"


@dataclass(frozen=True)
class BuiltPrompt:
    """Final chat messages and measured token count ready for local LLM inference."""

    messages: list[dict[str, str]]
    estimated_tokens: int
    budget_tokens: int
    resolved_reply_language: str
    turns_included: int


def build_copilot_messages(
    system_prompt: str,
    pack: KnowledgePack,
    context: ContextState,
    recent_utterances: list[Utterance],
    retrieved_cards: list[RetrievedCard],
    shown_replies: list[str],
    reply_language_setting: str,
    n_ctx: int,
    max_tokens: int,
    prompt_suffix: str = "/no_think",
    token_counter: Callable[[str], int] | None = None,
    max_turns: int = 4,
    high_priority_intents: list[str] | None = None,
    max_prompt_tokens: int | None = None,
) -> BuiltPrompt:
    """Build system + user messages guaranteed to stay within ``n_ctx - max_tokens``."""
    counter = token_counter or default_token_counter
    # Reserve space for output generation + chat-template / </think> framing tokens.
    template_overhead = 56
    budget = max(128, n_ctx - max_tokens - template_overhead)
    if max_prompt_tokens is not None:
        budget = min(budget, max(128, max_prompt_tokens))

    finals = [u for u in recent_utterances if u.is_final]
    active_turns = finals[-max_turns:]
    resolved_lang = resolve_reply_language(reply_language_setting, active_turns)
    lang_label = format_reply_language_instruction(resolved_lang)

    safe_context = _format_compact_context(context, max_chars=180)
    safe_shown = [redact_sensitive_text(s) for s in shown_replies[-4:] if s.strip()]
    hint_line = (
        f"PRIORITY RULE HINT: {', '.join(high_priority_intents)}\n\n"
        if high_priority_intents
        else ""
    )

    suffix_part = f" {prompt_suffix.strip()}" if prompt_suffix.strip() else ""
    # Static prefix first so llama.cpp KV prefix cache hits across turns in a session.
    static_prefix = (
        f"INDUSTRY: {pack.manifest.name}\n"
        f"OPERATOR ROLE: {pack.manifest.operator_role}\n"
        f"REPLY LANGUAGE: {lang_label}\n\n"
    )

    def _render_user(
        turns_slice: list[Utterance],
        cards_list: list[RetrievedCard],
        compact_level: int,
        context_line: str,
        shown_list: list[str],
    ) -> str:
        shown_block = (
            "\n".join(f"- {item}" for item in shown_list) if shown_list else "(none)"
        )
        return (
            f"{static_prefix}"
            f"CONTEXT: {context_line}\n\n"
            f"{hint_line}"
            f"LATEST TURNS:\n{_format_turns_block(turns_slice)}\n\n"
            f"KNOWLEDGE CARDS:\n{_format_cards_block(cards_list, compact_level, resolved_lang)}\n\n"
            f"ALREADY SHOWN SUGGESTIONS:\n{shown_block}\n\n"
            f"Return the JSON now.{suffix_part}"
        )

    def _measure(user_msg: str) -> int:
        return counter(system_prompt) + counter(user_msg)

    compact_level = 0
    cards_slice = list(retrieved_cards[:3])
    context_line = safe_context
    shown_slice = list(safe_shown)
    user_msg = _render_user(
        active_turns,
        cards_slice,
        compact_level,
        context_line,
        shown_slice,
    )

    # Step 1: Drop oldest utterances first while keeping the newest turn.
    while _measure(user_msg) > budget and len(active_turns) > 1:
        active_turns = active_turns[1:]
        user_msg = _render_user(
            active_turns,
            cards_slice,
            compact_level,
            context_line,
            shown_slice,
        )

    # Step 2: Progressively compact retrieved card text.
    while _measure(user_msg) > budget and compact_level < 3:
        compact_level += 1
        user_msg = _render_user(
            active_turns,
            cards_slice,
            compact_level,
            context_line,
            shown_slice,
        )

    # Step 3: Drop lower-ranked cards if still over budget.
    while _measure(user_msg) > budget and len(cards_slice) > 1:
        cards_slice = cards_slice[:-1]
        user_msg = _render_user(
            active_turns,
            cards_slice,
            compact_level,
            context_line,
            shown_slice,
        )

    # Step 4: Trim shown history and compact context line if still tight.
    if _measure(user_msg) > budget and shown_slice:
        shown_slice = []
        user_msg = _render_user(
            active_turns,
            cards_slice,
            compact_level,
            context_line,
            shown_slice,
        )

    if _measure(user_msg) > budget and len(context_line) > 48:
        context_line = context_line[:48].rstrip() + "..."
        user_msg = _render_user(
            active_turns,
            cards_slice,
            compact_level,
            context_line,
            shown_slice,
        )

    tokens = _measure(user_msg)
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_msg},
    ]
    return BuiltPrompt(
        messages=messages,
        estimated_tokens=tokens,
        budget_tokens=budget,
        resolved_reply_language=resolved_lang,
        turns_included=len(active_turns),
    )
