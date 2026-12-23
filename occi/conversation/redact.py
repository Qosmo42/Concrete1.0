"""Privacy redaction rules applied before transcript text is shown, stored, or sent to an LLM.

Redacts:
1. Card-like numbers (12-19 digits passing Luhn checksum or near card keywords).
2. Aadhaar (keyword-proximal IDs and standalone Verhoeff-validated 12-digit numbers).
3. PAN cards, IFSC codes, bank account numbers, email addresses, and UPI IDs.
4. OTP/CVV/PIN/verification codes (contextual word-distance & unit allowlist).
5. Indian mobile numbers (10 digits starting 6-9, written or spoken).
6. Anything spoken after ``password`` / ``पासवर्ड``.
"""

from __future__ import annotations

import re

# Matches 12 to 19 digits optionally separated by single spaces or hyphens.
_CARD_CANDIDATE_RE = re.compile(r"(?<!\d)(?:\d[ -]?){11,18}\d(?!\d)")

# Matches everything after the word "password" / "पासवर्ड" in an utterance.
_POST_PASSWORD_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(password|पासवर्ड)(?![A-Za-z0-9_\u0900-\u097F])(?:\s*[:=]\s*|\s+)\S.*$"
)

# Card keywords for proximity-based redaction even when Luhn fails (e.g. 1 misheard ASR digit).
_CARD_KEYWORDS_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])"
    r"(?:credit\s+card|debit\s+card|card\s+number|card|कार्ड|kaard)"
    r"(?![A-Za-z0-9_\u0900-\u097F])"
)

# Address phrases containing "pin"/"code" that identify postal codes, never secrets.
_ADDRESS_CODE_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])"
    r"(?:pin\s*code|pincode|postal\s*code|postal\s*pin|zip\s*code)"
    r"(?![A-Za-z0-9_\u0900-\u097F])"
)

# Numbers immediately followed by money or quantity units are business figures, not secrets.
_MONEY_OR_QUANTITY_AFTER_RE = re.compile(
    r"^\s*(?:₹|%(?![A-Za-z0-9_])|(?:rupees?|rupaye|rs\.?|inr|units?|users?|percent|percentage|"
    r"lakhs?|crores?|thousands?|gb|mb|ms|kb|days?|months?|years?|hrs?|hours?|items?|pieces?)"
    r"(?![A-Za-z0-9_\u0900-\u097F]))",
    re.I,
)

# Keywords indicating an adjacent 4-8 digit number is likely an OTP, PIN, or code.
_SENSITIVE_CODE_KEYWORDS_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])"
    r"(?:otp|o\s+t\s+p|code|pin|p\s+i\s+n|mpin|tpin|cvv|c\s+v\s+v|cvc|c\s+v\s+c|passcode|password|"
    r"verification\s+code|ओटीपी|ओ\s+टी\s+पी|पिन|कोड|पासवर्ड|सीवीवी|सी\s+वी\s+वी)"
    r"(?![A-Za-z0-9_\u0900-\u097F])"
)

# Keywords where even 3-8 digits must be redacted (CVV, CVC, PIN).
_SHORT_CODE_KEYWORDS_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])"
    r"(?:cvv|c\s+v\s+v|cvc|c\s+v\s+c|pin|p\s+i\s+n|mpin|tpin|पिन|सीवीवी|सी\s+वी\s+वी)"
    r"(?![A-Za-z0-9_\u0900-\u097F])"
)

_OTP_NUMBER_RE = re.compile(r"(?<!\d)\d(?: ?\d){3,7}(?!\d)")
_SHORT_CODE_NUMBER_RE = re.compile(r"(?<!\d)\d(?: ?\d){2,7}(?!\d)")

_AADHAAR_KEYWORDS_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:aadhaar|aadhar|आधार|uid)(?![A-Za-z0-9_\u0900-\u097F])"
)
_ACCOUNT_KEYWORDS_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:account\s+number|a/c|khata|खाता|ifsc)(?![A-Za-z0-9_\u0900-\u097F])"
)
_AADHAAR_NUMBER_RE = re.compile(r"(?<!\d)(?:\d(?:,\s*|[ -])?){11}\d(?!\d)")
_ACCOUNT_NUMBER_RE = re.compile(r"(?<!\d)(?:\d[ -]?){8,17}\d(?!\d)")

_PAN_KEYWORDS_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:pan\s+card|pan\s+number|pan|पैन)(?![A-Za-z0-9_\u0900-\u097F])"
)
_PAN_STRICT_RE = re.compile(
    r"(?<![A-Za-z0-9])[A-Z]{5}\s?[0-9]{4}\s?[A-Z](?![A-Za-z0-9])"
)
_PAN_RELAXED_RE = re.compile(
    r"(?i)(?<![A-Za-z0-9])[A-Z]{5}\s?[0-9]{4}\s?[A-Z](?![A-Za-z0-9])"
)
_IFSC_STRICT_RE = re.compile(r"(?<![A-Za-z0-9])[A-Z]{4}0[A-Z0-9]{6}(?![A-Za-z0-9])")
_IFSC_RELAXED_RE = re.compile(
    r"(?i)(?<![A-Za-z0-9])[A-Z]{4}0[A-Z0-9]{6}(?![A-Za-z0-9])"
)
_EMAIL_OR_UPI_RE = re.compile(
    r"(?<![A-Za-z0-9._%+-])([A-Za-z0-9][A-Za-z0-9._%+-]{0,63})@([A-Za-z0-9.-]{2,64})(?![A-Za-z0-9._%+-])"
)
_UPI_KEYWORDS_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:upi|vpa|paytm|gpay|phonepe|bhim|यूपीआई)(?![A-Za-z0-9_\u0900-\u097F])"
)
_COMMON_UPI_HANDLES = frozenset(
    {
        "apl",
        "aubank",
        "axl",
        "axisbank",
        "bandhan",
        "barodampay",
        "boi",
        "cnrb",
        "equitas",
        "fbl",
        "federal",
        "freecharge",
        "hdfcbank",
        "ibl",
        "icici",
        "idfcbank",
        "ikwik",
        "indianbank",
        "indus",
        "jio",
        "jkb",
        "kmbl",
        "kotak",
        "kotakbank",
        "kvb",
        "mahb",
        "okaxis",
        "okbizaxis",
        "okhdfc",
        "okhdfcbank",
        "okicici",
        "oksbi",
        "paytm",
        "pingpay",
        "pnb",
        "postbank",
        "rbl",
        "sbi",
        "sc",
        "sib",
        "sliceaxis",
        "uboi",
        "unionbank",
        "upi",
        "waaxis",
        "wahdfcbank",
        "waicici",
        "wasbi",
        "ybl",
        "yesbank",
    }
)

# 10-digit Indian mobile numbers starting with 6-9 (optional +91 country prefix).
_PHONE_NUMBER_RE = re.compile(r"(?:\+91[\s-]*)?(?<!\d)[6-9](?:[\s-]?\d){9}(?!\d)")

_WORD_TOKEN_RE = re.compile(r"[A-Za-z0-9\u0900-\u097F]+")
_SPOKEN_DIGIT_MAP: dict[str, str] = {
    "0": "0",
    "zero": "0",
    "oh": "0",
    "shunya": "0",
    "sunya": "0",
    "शून्य": "0",
    "ज़ीरो": "0",
    "जीरो": "0",
    "1": "1",
    "one": "1",
    "ek": "1",
    "एक": "1",
    "2": "2",
    "two": "2",
    "do": "2",
    "दो": "2",
    "3": "3",
    "three": "3",
    "teen": "3",
    "तीन": "3",
    "4": "4",
    "four": "4",
    "chaar": "4",
    "char": "4",
    "चार": "4",
    "5": "5",
    "five": "5",
    "paanch": "5",
    "panch": "5",
    "पांच": "5",
    "पाँच": "5",
    "6": "6",
    "six": "6",
    "chhe": "6",
    "chah": "6",
    "छह": "6",
    "छः": "6",
    "छे": "6",
    "7": "7",
    "seven": "7",
    "saat": "7",
    "सात": "7",
    "8": "8",
    "eight": "8",
    "aath": "8",
    "आठ": "8",
    "9": "9",
    "nine": "9",
    "nau": "9",
    "nao": "9",
    "नौ": "9",
}

_AMBIGUOUS_ASR_DIGITS: dict[str, str] = {
    "oh": "0",
    "to": "2",
    "too": "2",
    "for": "4",
    "ate": "8",
}

_SPOKEN_REPEAT_MULTIPLIERS: dict[str, int] = {
    "double": 2,
    "dabal": 2,
    "triple": 3,
}

# Standard Verhoeff multiplication, permutation, and inverse tables for UIDAI Aadhaar checks.
_VERHOEFF_D = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
    (2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
    (3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
    (4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
    (5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
    (6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
    (7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
    (8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
    (9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
)
_VERHOEFF_P = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
    (5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
    (8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
    (9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
    (4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
    (2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
    (7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
)


def luhn_check(digits: str) -> bool:
    """Return True if a digit string passes the Luhn mod-10 checksum."""
    if not digits.isdigit() or not (12 <= len(digits) <= 19):
        return False
    if set(digits) == {"0"}:
        return False

    total = 0
    for index, ch in enumerate(digits[::-1]):
        n = int(ch)
        if index % 2 == 1:
            n *= 2
            if n > 9:
                n -= 9
        total += n
    return total % 10 == 0


def verhoeff_check(digits: str) -> bool:
    """Return True if a 12-digit string is a Verhoeff-valid Aadhaar candidate."""
    if not digits.isdigit() or len(digits) != 12 or digits[0] not in "23456789":
        return False
    if len(set(digits)) == 1:
        return False
    checksum = 0
    for idx, ch in enumerate(digits[::-1]):
        checksum = _VERHOEFF_D[checksum][_VERHOEFF_P[idx % 8][int(ch)]]
    return checksum == 0


def _resolve_spoken_digit(
    word: str, allow_asr_homophones: bool
) -> tuple[str | None, bool]:
    """Return ``(digit_char, is_strict)`` for a lowercase word token."""
    if word in _SPOKEN_DIGIT_MAP:
        return _SPOKEN_DIGIT_MAP[word], True
    if allow_asr_homophones and word in _AMBIGUOUS_ASR_DIGITS:
        return _AMBIGUOUS_ASR_DIGITS[word], False
    return None, False


def _can_start_spoken_run(
    tokens: list[re.Match[str]],
    index: int,
    text: str,
    gap_pattern: str,
    allow_asr_homophones: bool,
) -> bool:
    tok_low = tokens[index].group(0).lower()
    if tok_low in _SPOKEN_REPEAT_MULTIPLIERS:
        if index + 1 >= len(tokens):
            return False
        gap0 = text[tokens[index].end() : tokens[index + 1].start()]
        nxt_val, _ = _resolve_spoken_digit(
            tokens[index + 1].group(0).lower(), allow_asr_homophones
        )
        return bool(re.fullmatch(gap_pattern, gap0) and nxt_val is not None)

    digit_val, is_strict = _resolve_spoken_digit(tok_low, allow_asr_homophones)
    if digit_val is None:
        return False
    if not is_strict and tok_low in {"for", "to", "too", "oh"}:
        look = [
            tokens[k].group(0).lower()
            for k in range(index + 1, min(len(tokens), index + 4))
        ]
        if sum(1 for w in look if w in _SPOKEN_DIGIT_MAP and w != "oh") < 2:
            return False
    return True


def _consume_spoken_run(
    tokens: list[re.Match[str]],
    start_idx: int,
    text: str,
    gap_pattern: str,
    allow_asr_homophones: bool,
) -> tuple[int, str, int, int, bool]:
    """Consume one contiguous spoken-digit run starting at ``start_idx``."""
    j = start_idx
    digits: list[str] = []
    strict_non_oh = 0
    non_do_strict = 0
    has_do = False
    token_digit_counts: list[int] = []
    token_word_flags: list[str] = []

    while j < len(tokens):
        cur = tokens[j]
        if j > start_idx:
            gap = text[tokens[j - 1].end() : cur.start()]
            if not re.fullmatch(gap_pattern, gap):
                break
        cur_low = cur.group(0).lower()
        if cur_low in _SPOKEN_REPEAT_MULTIPLIERS:
            if j + 1 >= len(tokens):
                break
            rep_gap = text[cur.end() : tokens[j + 1].start()]
            rep_word = tokens[j + 1].group(0).lower()
            rep_val, rep_strict = _resolve_spoken_digit(rep_word, allow_asr_homophones)
            if not re.fullmatch(gap_pattern, rep_gap) or rep_val is None:
                break
            count = _SPOKEN_REPEAT_MULTIPLIERS[cur_low]
            digits.extend([rep_val] * count)
            if rep_strict and rep_word != "oh":
                strict_non_oh += count
                if rep_word == "do":
                    has_do = True
                else:
                    non_do_strict += count
            token_digit_counts.extend([0, count])
            token_word_flags.extend([cur_low, rep_word])
            j += 2
            continue

        d_val, is_strict = _resolve_spoken_digit(cur_low, allow_asr_homophones)
        if d_val is None:
            break
        digits.append(d_val)
        if is_strict and cur_low != "oh":
            strict_non_oh += 1
            if cur_low == "do":
                has_do = True
            else:
                non_do_strict += 1
        token_digit_counts.append(1)
        token_word_flags.append(cur_low)
        j += 1

    while (
        j > start_idx
        and token_word_flags
        and token_word_flags[-1] in {"for", "to", "too"}
        and token_digit_counts[-1] == 1
    ):
        j -= 1
        digits.pop()
        token_digit_counts.pop()
        token_word_flags.pop()

    return j, "".join(digits), strict_non_oh, non_do_strict, has_do


def _find_spoken_digit_runs(
    text: str,
    min_len: int,
    max_len: int,
    allow_asr_homophones: bool = False,
    allow_comma_gaps: bool = False,
) -> list[tuple[int, int, str]]:
    """Find contiguous runs of spoken digit words (with double/triple expansion)."""
    gap_pattern = r"(?:\s*,\s*|\s*-\s*|[\s-]+)" if allow_comma_gaps else r"[\s-]+"
    tokens = list(_WORD_TOKEN_RE.finditer(text))
    runs: list[tuple[int, int, str]] = []
    i = 0
    while i < len(tokens):
        if not _can_start_spoken_run(
            tokens, i, text, gap_pattern, allow_asr_homophones
        ):
            i += 1
            continue
        j, digits, strict_non_oh, non_do_strict, has_do = _consume_spoken_run(
            tokens, i, text, gap_pattern, allow_asr_homophones
        )
        length = len(digits)
        # Treat 'do' as a digit only inside a run of at least 3 digit words (with >= 2 non-'do').
        do_valid = (not has_do) or (length >= 3 and non_do_strict >= 2)
        if (
            do_valid
            and min_len <= length <= max_len
            and strict_non_oh >= min(3, length)
        ):
            runs.append((tokens[i].start(), tokens[j - 1].end(), digits))
        i = max(i + 1, j)
    return runs


def _has_unconsumed_card_keyword(
    text: str,
    span_start: int,
    span_end: int,
    keyword_spans: list[tuple[int, int]],
    window_chars: int = 60,
) -> bool:
    """Return True if a card keyword lies within ``window_chars`` without an intervening redacted card."""
    for k_start, k_end in keyword_spans:
        if span_end + window_chars < k_start or span_start - window_chars > k_end:
            continue
        between = (
            text[k_end:span_start] if k_end <= span_start else text[span_end:k_start]
        )
        if "[REDACTED_CARD]" not in between:
            return True
    return False


def _replace_spans(text: str, replacements: list[tuple[int, int, str]]) -> str:
    """Apply non-overlapping ``(start, end, replacement)`` edits to ``text``."""
    if not replacements:
        return text
    ordered = sorted(replacements, key=lambda item: (item[0], -item[1]))
    pieces: list[str] = []
    last_end = 0
    for start, end, token in ordered:
        if start < last_end:
            continue
        pieces.append(text[last_end:start])
        pieces.append(token)
        last_end = end
    pieces.append(text[last_end:])
    return "".join(pieces)


def _redact_luhn_cards(text: str) -> str:
    cleaned = _CARD_CANDIDATE_RE.sub(
        lambda m: (
            "[REDACTED_CARD]"
            if luhn_check(re.sub(r"[ -]", "", m.group(0)))
            else m.group(0)
        ),
        text,
    )
    spoken_luhn = [
        (start, end, "[REDACTED_CARD]")
        for start, end, digits in _find_spoken_digit_runs(
            cleaned,
            min_len=12,
            max_len=19,
            allow_asr_homophones=True,
            allow_comma_gaps=True,
        )
        if luhn_check(digits)
    ]
    cleaned = _replace_spans(cleaned, spoken_luhn)

    # Also redact any 12-19 digit or spoken run within ~60 chars of a card keyword.
    keyword_spans = [m.span() for m in _CARD_KEYWORDS_RE.finditer(cleaned)]
    if not keyword_spans:
        return cleaned

    prox_spans: list[tuple[int, int]] = []
    for match in _CARD_CANDIDATE_RE.finditer(cleaned):
        digits = re.sub(r"[ -]", "", match.group(0))
        if 12 <= len(digits) <= 19 and set(digits) != {"0"}:
            prox_spans.append(match.span())
    for start, end, digits in _find_spoken_digit_runs(
        cleaned,
        min_len=12,
        max_len=19,
        allow_asr_homophones=True,
        allow_comma_gaps=True,
    ):
        if set(digits) != {"0"}:
            prox_spans.append((start, end))

    prox_edits = [
        (s, e, "[REDACTED_CARD]")
        for s, e in sorted(prox_spans)
        if _has_unconsumed_card_keyword(cleaned, s, e, keyword_spans)
    ]
    return _replace_spans(cleaned, prox_edits)


def _redact_verhoeff_aadhaar_standalone(text: str) -> str:
    """Redact standalone 12-digit numbers/spoken runs that pass the UIDAI Verhoeff checksum."""
    card_kw = [m.span() for m in _CARD_KEYWORDS_RE.finditer(text)]
    edits: list[tuple[int, int, str]] = []
    for match in _AADHAAR_NUMBER_RE.finditer(text):
        digits = re.sub(r"[,\s-]", "", match.group(0))
        if not verhoeff_check(digits):
            continue
        if _MONEY_OR_QUANTITY_AFTER_RE.match(text[match.end() :]):
            continue
        if _has_unconsumed_card_keyword(text, match.start(), match.end(), card_kw):
            continue
        edits.append((match.start(), match.end(), "[REDACTED_AADHAAR]"))
    for start, end, digits in _find_spoken_digit_runs(
        text,
        min_len=12,
        max_len=12,
        allow_asr_homophones=True,
        allow_comma_gaps=True,
    ):
        if not verhoeff_check(digits) or _MONEY_OR_QUANTITY_AFTER_RE.match(text[end:]):
            continue
        if _has_unconsumed_card_keyword(text, start, end, card_kw):
            continue
        edits.append((start, end, "[REDACTED_AADHAAR]"))
    return _replace_spans(text, edits)


def _collect_keyword_pattern_edits(
    text: str,
    strict_re: re.Pattern[str],
    relaxed_re: re.Pattern[str],
    keyword_re: re.Pattern[str],
    replacement: str,
    window_chars: int = 40,
) -> list[tuple[int, int, str]]:
    edits = [(m.start(), m.end(), replacement) for m in strict_re.finditer(text)]
    kw_spans = [m.span() for m in keyword_re.finditer(text)]
    if kw_spans:
        for m in relaxed_re.finditer(text):
            if any(
                not (m.end() + window_chars < ks or m.start() - window_chars > ke)
                for ks, ke in kw_spans
            ):
                edits.append((m.start(), m.end(), replacement))
    return edits


def _redact_pan_ifsc_email_upi(text: str) -> str:
    """Redact Indian PAN, bank IFSC codes, email addresses, and UPI handles."""
    cleaned = _replace_spans(
        text,
        _collect_keyword_pattern_edits(
            text, _PAN_STRICT_RE, _PAN_RELAXED_RE, _PAN_KEYWORDS_RE, "[REDACTED_PAN]"
        ),
    )
    cleaned = _replace_spans(
        cleaned,
        _collect_keyword_pattern_edits(
            cleaned,
            _IFSC_STRICT_RE,
            _IFSC_RELAXED_RE,
            _ACCOUNT_KEYWORDS_RE,
            "[REDACTED_ACCOUNT]",
        ),
    )

    upi_kw = [m.span() for m in _UPI_KEYWORDS_RE.finditer(cleaned)]
    addr_edits: list[tuple[int, int, str]] = []
    for m in _EMAIL_OR_UPI_RE.finditer(cleaned):
        domain = m.group(2).lower().rstrip(".")
        if "." in domain:
            addr_edits.append((m.start(), m.end(), "[REDACTED_EMAIL]"))
        elif domain in _COMMON_UPI_HANDLES or any(
            not (m.end() + 50 < ks or m.start() - 50 > ke) for ks, ke in upi_kw
        ):
            addr_edits.append((m.start(), m.end(), "[REDACTED_UPI]"))
    return _replace_spans(cleaned, addr_edits)


def _gap_word_count(text: str, start: int, end: int) -> int:
    """Count word tokens between two non-overlapping offsets."""
    if end <= start:
        return 0
    return len(_WORD_TOKEN_RE.findall(text[start:end]))


def _is_candidate_near_keyword(
    text: str,
    n_start: int,
    n_end: int,
    k_start: int,
    k_end: int,
    kw_text: str = "",
) -> bool:
    """Return True when candidate falls within contextual word/character distance."""
    if kw_text in {"code", "कोड"}:
        if k_end > n_start or (n_start - k_end) > 25:
            return False
        if _gap_word_count(text, k_end, n_start) > 3:
            return False
        return not any(sep in text[k_end:n_start] for sep in (".", ";", "!"))

    if n_end + 55 < k_start or n_start - 55 > k_end:
        return False
    gap_start, gap_end = (k_end, n_start) if k_end <= n_start else (n_end, k_start)
    return _gap_word_count(text, gap_start, gap_end) <= 5


def _collect_otp_candidates(
    text: str,
    include_short: bool,
) -> list[tuple[int, int, bool]]:
    candidates: list[tuple[int, int, bool]] = [
        (m.start(), m.end(), False) for m in _OTP_NUMBER_RE.finditer(text)
    ]
    for start, end, _digits in _find_spoken_digit_runs(
        text,
        min_len=4,
        max_len=8,
        allow_asr_homophones=True,
        allow_comma_gaps=True,
    ):
        candidates.append((start, end, False))

    if include_short:
        candidates.extend(
            (m.start(), m.end(), True) for m in _SHORT_CODE_NUMBER_RE.finditer(text)
        )
        for start, end, _digits in _find_spoken_digit_runs(
            text,
            min_len=3,
            max_len=8,
            allow_asr_homophones=True,
            allow_comma_gaps=True,
        ):
            candidates.append((start, end, True))

    candidates.sort(key=lambda item: (item[0], item[2]))
    return candidates


def _redact_otp_near_keywords(text: str) -> str:
    address_spans = [m.span() for m in _ADDRESS_CODE_RE.finditer(text)]

    def _overlaps_address(span: tuple[int, int]) -> bool:
        return any(
            not (span[1] <= a_start or span[0] >= a_end)
            for a_start, a_end in address_spans
        )

    keyword_matches = [
        (m.start(), m.end(), m.group(0).strip().lower())
        for m in _SENSITIVE_CODE_KEYWORDS_RE.finditer(text)
        if not _overlaps_address(m.span())
    ]
    short_keyword_spans = [
        m.span()
        for m in _SHORT_CODE_KEYWORDS_RE.finditer(text)
        if not _overlaps_address(m.span())
    ]
    if not keyword_matches and not short_keyword_spans:
        return text

    candidates = _collect_otp_candidates(text, bool(short_keyword_spans))
    edits: list[tuple[int, int, str]] = []
    for n_start, n_end, short_only in candidates:
        if _MONEY_OR_QUANTITY_AFTER_RE.match(text[n_end:]):
            continue
        if short_only:
            matched = any(
                _is_candidate_near_keyword(text, n_start, n_end, ks, ke)
                for ks, ke in short_keyword_spans
            )
        else:
            matched = any(
                _is_candidate_near_keyword(text, n_start, n_end, ks, ke, kw)
                for ks, ke, kw in keyword_matches
            )
        if matched:
            edits.append((n_start, n_end, "[REDACTED_OTP]"))
    return _replace_spans(text, edits)


def _redact_phone_numbers(text: str) -> str:
    """Redact 10-digit Indian mobile numbers (starting 6-9), written as digits or spoken."""
    cleaned = _PHONE_NUMBER_RE.sub("[REDACTED_PHONE]", text)
    spoken_edits = [
        (start, end, "[REDACTED_PHONE]")
        for start, end, digits in _find_spoken_digit_runs(
            cleaned,
            min_len=10,
            max_len=10,
            allow_asr_homophones=True,
            allow_comma_gaps=True,
        )
        if len(digits) == 10 and digits[0] in {"6", "7", "8", "9"}
    ]
    return _replace_spans(cleaned, spoken_edits)


def _redact_by_keyword_and_length(
    text: str,
    keyword_re: re.Pattern[str],
    digit_re: re.Pattern[str],
    min_len: int,
    max_len: int,
    replacement: str,
    window_chars: int = 40,
) -> str:
    keyword_spans = [m.span() for m in keyword_re.finditer(text)]
    if not keyword_spans:
        return text

    candidates: list[tuple[int, int]] = []
    for m in digit_re.finditer(text):
        digits = re.sub(r"[ -]", "", m.group(0))
        if min_len <= len(digits) <= max_len and set(digits) != {"0"}:
            candidates.append(m.span())
    for start, end, digits in _find_spoken_digit_runs(
        text,
        min_len=min_len,
        max_len=max_len,
        allow_asr_homophones=True,
        allow_comma_gaps=True,
    ):
        if set(digits) != {"0"}:
            candidates.append((start, end))

    edits = [
        (n_start, n_end, replacement)
        for n_start, n_end in sorted(candidates)
        if not _MONEY_OR_QUANTITY_AFTER_RE.match(text[n_end:])
        and any(
            not (n_end + window_chars < k_start or n_start - window_chars > k_end)
            for k_start, k_end in keyword_spans
        )
    ]
    return _replace_spans(text, edits)


def redact_sensitive_text(
    text: str,
    redact_phone_numbers: bool = True,
) -> str:
    """Redact Aadhaar, PAN, accounts, IFSC, email/UPI, cards, OTP/PIN, phones, passwords."""
    if not text:
        return ""
    cleaned = _redact_pan_ifsc_email_upi(text)
    cleaned = _redact_by_keyword_and_length(
        cleaned,
        keyword_re=_AADHAAR_KEYWORDS_RE,
        digit_re=_AADHAAR_NUMBER_RE,
        min_len=12,
        max_len=12,
        replacement="[REDACTED_ID]",
        window_chars=40,
    )
    cleaned = _redact_by_keyword_and_length(
        cleaned,
        keyword_re=_ACCOUNT_KEYWORDS_RE,
        digit_re=_ACCOUNT_NUMBER_RE,
        min_len=9,
        max_len=18,
        replacement="[REDACTED_ACCOUNT]",
        window_chars=40,
    )
    cleaned = _redact_verhoeff_aadhaar_standalone(cleaned)
    cleaned = _redact_luhn_cards(cleaned)
    cleaned = _redact_otp_near_keywords(cleaned)
    if redact_phone_numbers:
        cleaned = _redact_phone_numbers(cleaned)
    cleaned = _POST_PASSWORD_RE.sub(r"\1 [REDACTED]", cleaned)
    return cleaned


_CARRY_PASSWORD_TAIL_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:password|पासवर्ड)(?![A-Za-z0-9_\u0900-\u097F])"
    r"(?:\s+(?:is|hai|है))?\s*[:=]?\s*[?!.,]*\s*$"
)
_CARRY_KEYWORD_ONLY_CODE_TAIL_RE = re.compile(
    r"(?iu)(?<![A-Za-z0-9_\u0900-\u097F])(?:verification\s+code|code|कोड)"
    r"(?![A-Za-z0-9_\u0900-\u097F])(?:\s+(?:is|hai|है))?\s*[:=]?\s*[?!.,]*\s*$"
)


def _cross_id_account_spans(joined: str) -> list[tuple[int, int, str]]:
    """Collect Aadhaar and bank-account spans across joined turns."""
    spans: list[tuple[int, int, str]] = []
    for kw_re, num_re, lo, hi, tag in (
        (_AADHAAR_KEYWORDS_RE, _AADHAAR_NUMBER_RE, 12, 12, "[REDACTED_ID]"),
        (_ACCOUNT_KEYWORDS_RE, _ACCOUNT_NUMBER_RE, 9, 18, "[REDACTED_ACCOUNT]"),
    ):
        kws = [m.span() for m in kw_re.finditer(joined)]
        if not kws:
            continue
        for m in num_re.finditer(joined):
            d = re.sub(r"[,\s-]", "", m.group(0))
            if (
                lo <= len(d) <= hi
                and set(d) != {"0"}
                and not _MONEY_OR_QUANTITY_AFTER_RE.match(joined[m.end() :])
                and any(
                    not (m.end() + 65 < ks or m.start() - 65 > ke) for ks, ke in kws
                )
            ):
                spans.append((m.start(), m.end(), tag))
        for s, e, d in _find_spoken_digit_runs(
            joined, lo, hi, allow_asr_homophones=True, allow_comma_gaps=True
        ):
            if (
                set(d) != {"0"}
                and not _MONEY_OR_QUANTITY_AFTER_RE.match(joined[e:])
                and any(not (e + 65 < ks or s - 65 > ke) for ks, ke in kws)
            ):
                spans.append((s, e, tag))

    for m in _AADHAAR_NUMBER_RE.finditer(joined):
        d = re.sub(r"[,\s-]", "", m.group(0))
        if verhoeff_check(d) and not _MONEY_OR_QUANTITY_AFTER_RE.match(
            joined[m.end() :]
        ):
            spans.append((m.start(), m.end(), "[REDACTED_AADHAAR]"))
    return spans


def _cross_card_spans(joined: str) -> list[tuple[int, int, str]]:
    """Collect Luhn and keyword-proximal card spans across joined turns."""
    spans: list[tuple[int, int, str]] = []
    for m in _CARD_CANDIDATE_RE.finditer(joined):
        if luhn_check(re.sub(r"[ -]", "", m.group(0))):
            spans.append((m.start(), m.end(), "[REDACTED_CARD]"))
    for s, e, digits in _find_spoken_digit_runs(
        joined, 12, 19, allow_asr_homophones=True, allow_comma_gaps=True
    ):
        if luhn_check(digits):
            spans.append((s, e, "[REDACTED_CARD]"))
    card_kws = [m.span() for m in _CARD_KEYWORDS_RE.finditer(joined)]
    if not card_kws:
        return spans
    for m in _CARD_CANDIDATE_RE.finditer(joined):
        d = re.sub(r"[ -]", "", m.group(0))
        if (
            12 <= len(d) <= 19
            and set(d) != {"0"}
            and _has_unconsumed_card_keyword(joined, m.start(), m.end(), card_kws)
        ):
            spans.append((m.start(), m.end(), "[REDACTED_CARD]"))
    for s, e, d in _find_spoken_digit_runs(
        joined, 12, 19, allow_asr_homophones=True, allow_comma_gaps=True
    ):
        if set(d) != {"0"} and _has_unconsumed_card_keyword(joined, s, e, card_kws):
            spans.append((s, e, "[REDACTED_CARD]"))
    return spans


def _otp_candidate_matches(
    joined: str,
    n_start: int,
    n_end: int,
    short_only: bool,
    otp_kws: list[tuple[int, int, str]],
    short_kws: list[tuple[int, int]],
    boundaries: list[tuple[int, int]],
) -> bool:
    if short_only:
        return any(
            _is_candidate_near_keyword(joined, n_start, n_end, ks, ke)
            for ks, ke in short_kws
        )
    crosses_turn = any(
        idx > 0 and n_start < boundaries[idx][0] and n_end > boundaries[idx - 1][1]
        for idx in range(1, len(boundaries))
    )
    return any(
        _is_candidate_near_keyword(joined, n_start, n_end, ks, ke, kw)
        or (
            kw not in {"code", "कोड"}
            and not (n_end + 65 < ks or n_start - 65 > ke)
            and (ks < boundaries[-1][0] <= n_start or crosses_turn)
        )
        for ks, ke, kw in otp_kws
    )


def _cross_otp_spans(
    joined: str, boundaries: list[tuple[int, int]]
) -> list[tuple[int, int, str]]:
    """Collect OTP/PIN/CVV spans across turn boundaries."""
    addr_spans = [m.span() for m in _ADDRESS_CODE_RE.finditer(joined)]
    otp_kws = [
        (m.start(), m.end(), m.group(0).strip().lower())
        for m in _SENSITIVE_CODE_KEYWORDS_RE.finditer(joined)
        if not any(not (m.end() <= a or m.start() >= b) for a, b in addr_spans)
    ]
    short_kws = [
        m.span()
        for m in _SHORT_CODE_KEYWORDS_RE.finditer(joined)
        if not any(not (m.end() <= a or m.start() >= b) for a, b in addr_spans)
    ]
    if not otp_kws and not short_kws:
        return []
    return [
        (n_start, n_end, "[REDACTED_OTP]")
        for n_start, n_end, short_only in _collect_otp_candidates(
            joined, bool(short_kws)
        )
        if not _MONEY_OR_QUANTITY_AFTER_RE.match(joined[n_end:])
        and _otp_candidate_matches(
            joined, n_start, n_end, short_only, otp_kws, short_kws, boundaries
        )
    ]


def _cross_phone_spans(joined: str) -> list[tuple[int, int, str]]:
    """Collect 10-digit Indian phone numbers split across joined turns."""
    spans = [
        (m.start(), m.end(), "[REDACTED_PHONE]")
        for m in _PHONE_NUMBER_RE.finditer(joined)
    ]
    for s, e, d in _find_spoken_digit_runs(
        joined, 10, 10, allow_asr_homophones=True, allow_comma_gaps=True
    ):
        if len(d) == 10 and d[0] in {"6", "7", "8", "9"}:
            spans.append((s, e, "[REDACTED_PHONE]"))
    return spans


def _find_boundary_crossing_spans(
    joined: str,
    boundaries: list[tuple[int, int]],
    redact_phone_numbers: bool,
) -> list[tuple[int, int, str]]:
    """Collect sensitive spans over ``joined`` ordered with ID/account priority first."""
    spans = _cross_id_account_spans(joined)
    spans.extend(_cross_card_spans(joined))
    spans.extend(_cross_otp_spans(joined, boundaries))
    if redact_phone_numbers:
        spans.extend(_cross_phone_spans(joined))
    return spans


def _apply_cross_spans_to_segments(
    segments: list[str],
    spans: list[tuple[int, int, str]],
    redact_phone_numbers: bool,
) -> tuple[list[str], str]:
    """Project cross-turn redaction spans cleanly back onto each segment."""
    boundaries: list[tuple[int, int]] = []
    pos = 0
    for seg in segments:
        boundaries.append((pos, pos + len(seg)))
        pos += len(seg) + 1

    per_seg_edits: list[list[tuple[int, int, str]]] = [[] for _ in segments]
    for r_start, r_end, tag in sorted(spans, key=lambda x: (x[0], -(x[1] - x[0]))):
        for seg_idx, (b_start, b_end) in enumerate(boundaries):
            ov_start = max(r_start, b_start)
            ov_end = min(r_end, b_end)
            if ov_start < ov_end:
                local_s = ov_start - b_start
                local_e = ov_end - b_start
                chunk = segments[seg_idx][local_s:local_e]
                # Never overwrite a whole keyword-only turn unless the overlap has digits/secret tokens.
                if re.search(r"[\dA-Za-z\u0900-\u097F]", chunk):
                    per_seg_edits[seg_idx].append((local_s, local_e, tag))

    updated_segments: list[str] = []
    for seg, edits in zip(segments, per_seg_edits, strict=True):
        patched = _replace_spans(seg, edits)
        updated_segments.append(
            redact_sensitive_text(patched, redact_phone_numbers=redact_phone_numbers)
        )
    return updated_segments[:-1], updated_segments[-1]


def redact_with_history(
    history_texts: list[str],
    current_text: str,
    redact_phone_numbers: bool = True,
) -> tuple[dict[int, str], str]:
    """Redact ``current_text`` plus up to 3 prior turns across speakers/sentences (D2).

    Returns ``(rewritten_history_by_index, redacted_current_text)`` where keys
    in ``rewritten_history_by_index`` are indices into ``history_texts`` whose
    text changed retroactively because a secret spanned the turn boundary.
    """
    curr_safe = redact_sensitive_text(
        current_text, redact_phone_numbers=redact_phone_numbers
    )
    if not history_texts or not current_text:
        return {}, curr_safe

    window_start = max(0, len(history_texts) - 3)
    tail_history = [
        redact_sensitive_text(t, redact_phone_numbers=redact_phone_numbers)
        for t in history_texts[window_start:]
    ]
    # Evaluate cross-turn spans with raw current_text so prior keyword context
    # (e.g. "Bank khata number" + 12 digits) wins priority before standalone Luhn.
    segments = [*tail_history, current_text]

    # Fast check for trailing password / bare "code" prompt on immediate previous turn.
    raw_prev_tail = history_texts[-1].strip()
    if (
        _CARRY_PASSWORD_TAIL_RE.search(raw_prev_tail)
        or _CARRY_PASSWORD_TAIL_RE.search(tail_history[-1].strip())
    ) and curr_safe.strip():
        return {}, "[REDACTED]"
    if _CARRY_KEYWORD_ONLY_CODE_TAIL_RE.search(tail_history[-1].strip()):
        solo_otp = _OTP_NUMBER_RE.sub(
            lambda m: (
                m.group(0)
                if _MONEY_OR_QUANTITY_AFTER_RE.match(curr_safe[m.end() :])
                else "[REDACTED_OTP]"
            ),
            curr_safe,
        )
        if solo_otp != curr_safe:
            curr_safe = solo_otp
            segments[-1] = curr_safe

    boundaries: list[tuple[int, int]] = []
    pos = 0
    for seg in segments:
        boundaries.append((pos, pos + len(seg)))
        pos += len(seg) + 1
    joined = " ".join(segments)

    spans = _find_boundary_crossing_spans(
        joined, boundaries, redact_phone_numbers=redact_phone_numbers
    )
    rewritten_tail, updated_curr = _apply_cross_spans_to_segments(
        segments, spans, redact_phone_numbers=redact_phone_numbers
    )

    updates: dict[int, str] = {}
    for offset, new_seg in enumerate(rewritten_tail):
        if (
            new_seg != tail_history[offset]
            and new_seg != history_texts[window_start + offset]
        ):
            updates[window_start + offset] = new_seg
    return updates, updated_curr
