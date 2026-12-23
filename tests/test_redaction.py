"""Unit tests for M3 privacy redaction (OTP, Luhn cards, passwords) and transcript filtering."""

from __future__ import annotations

from occi.conversation.redact import luhn_check, redact_sensitive_text
from occi.conversation.transcript import TranscriptManager
from occi.events import Utterance


def test_luhn_check_valid_and_invalid() -> None:
    """Valid 15- and 16-digit card numbers pass Luhn while invalid/short numbers fail."""
    assert luhn_check("4532015049231118") is True
    assert luhn_check("378282246310005") is True  # 15-digit Amex test number
    assert luhn_check("4532015049231119") is False
    assert luhn_check("12345678901") is False  # < 12 digits
    assert luhn_check("0000000000000000") is False


def test_redact_card_numbers_with_spaces_and_hyphens() -> None:
    """Card-like 12-19 digit Luhn numbers are redacted while non-Luhn IDs stay intact."""
    msg = "My card is 4532 0150 4923 1118 and order id is 9876543210123."
    # Check 9876543210123 is non-Luhn:
    assert not luhn_check("9876543210123")
    redacted = redact_sensitive_text(msg)
    assert "[REDACTED_CARD]" in redacted
    assert "4532 0150 4923 1118" not in redacted
    assert "9876543210123" in redacted

    hyphen_card = "Please charge 4532-0150-4923-1118 today."
    assert redact_sensitive_text(hyphen_card) == "Please charge [REDACTED_CARD] today."


def test_redact_otp_and_pin_codes_english_and_hindi() -> None:
    """4-8 digit codes near OTP/PIN/code keywords are redacted in English and Hindi."""
    assert redact_sensitive_text("My OTP is 482910 please check") == (
        "My OTP is [REDACTED_OTP] please check"
    )
    assert redact_sensitive_text("4829 is my PIN") == "[REDACTED_OTP] is my PIN"
    assert (
        redact_sensitive_text("मेरा ओटीपी 567890 है") == "मेरा ओटीपी [REDACTED_OTP] है"
    )
    assert redact_sensitive_text("Verification code: 4 8 2 9") == (
        "Verification code: [REDACTED_OTP]"
    )

    # Unrelated 4-digit numbers without sensitive keywords remain untouched.
    assert redact_sensitive_text("The annual fee is 1500 rupees.") == (
        "The annual fee is 1500 rupees."
    )


def test_redact_everything_after_password() -> None:
    """Text spoken after 'password' or 'पासवर्ड' is redacted."""
    assert redact_sensitive_text("My password is super secret 123") == (
        "My password [REDACTED]"
    )
    assert (
        redact_sensitive_text("मेरा पासवर्ड राज़ १२३ है") == "मेरा पासवर्ड [REDACTED]"
    )
    assert redact_sensitive_text("I forgot my password") == "I forgot my password"


def test_transcript_manager_redacts_partials_and_finals() -> None:
    """TranscriptManager redacts both live partial and stored final utterances."""
    captured_finals: list[Utterance] = []
    tm = TranscriptManager(on_final_utterance=captured_finals.append)

    partial = tm.add_utterance(
        Utterance(
            id="u1",
            session_id="s1",
            speaker="other",
            start_time=0.0,
            end_time=0.5,
            text="OTP is 994411",
            normalized_text="OTP is 994411",
            language="english",
            is_final=False,
        )
    )
    assert "994411" not in partial.normalized_text

    final = tm.add_utterance(
        Utterance(
            id="u1",
            session_id="s1",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="My password is alpha bravo",
            normalized_text="My password is alpha bravo",
            language="english",
            is_final=True,
        )
    )
    assert "alpha bravo" not in final.normalized_text
    assert len(captured_finals) == 1
    assert captured_finals[0].normalized_text == "My password [REDACTED]"


def test_redact_spoken_digit_words_from_vosk_english_and_hindi() -> None:
    """Spoken digit words from ASR ('four eight two nine one five') are redacted safely."""
    assert redact_sensitive_text("my otp is four eight two nine one five") == (
        "my otp is [REDACTED_OTP]"
    )
    assert redact_sensitive_text("my o t p is four eight two nine one five") == (
        "my o t p is [REDACTED_OTP]"
    )
    assert (
        redact_sensitive_text("मेरा ओटीपी चार आठ दो नौ एक पाँच है")
        == "मेरा ओटीपी [REDACTED_OTP] है"
    )
    assert luhn_check("4111111111111111")
    spoken_card = "card number four one one one one one one one one one one one one one one one end"
    assert redact_sensitive_text(spoken_card) == "card number [REDACTED_CARD] end"
    # Normal spoken phrases with isolated digit words stay untouched.
    assert (
        redact_sensitive_text("one day two teams waited three hours")
        == "one day two teams waited three hours"
    )
    # Real Vosk ASR often transcribes 'two' as 'to' and 'four' as 'for' in fast digits.
    assert redact_sensitive_text("my otp code is four eight to nine one five") == (
        "my otp code is [REDACTED_OTP]"
    )
    assert redact_sensitive_text("wait for two minutes to check") == (
        "wait for two minutes to check"
    )


def test_fix6_card_proximity_redaction_when_luhn_fails() -> None:
    """Fix 6: 12-19 digit or spoken card runs near card keywords redact even when Luhn fails."""
    spoken_invalid = "my card number is four five three two zero one five one one two eight three zero three six seven"
    assert not luhn_check("4532015112830367")
    assert "[REDACTED_CARD]" in redact_sensitive_text(spoken_invalid)

    digit_invalid = "card number is 4532 0151 1283 0367"
    assert redact_sensitive_text(digit_invalid) == "card number is [REDACTED_CARD]"

    hindi_card = "मेरा कार्ड नंबर 4532 0151 1283 0367 है"
    assert "[REDACTED_CARD]" in redact_sensitive_text(hindi_card)

    hinglish_kaard = "mera kaard number hai 4532 0151 1283 0367"
    assert "[REDACTED_CARD]" in redact_sensitive_text(hinglish_kaard)

    # No card keyword + invalid Luhn stays untouched.
    no_kw = "we have 1234567890123 users"
    assert not luhn_check("1234567890123")
    assert redact_sensitive_text(no_kw) == no_kw


def test_fix7_cvv_roman_hindi_digits_do_context_and_phone_redaction() -> None:
    """Fix 7: 3-digit CVV/PIN words, Roman Hindi digits ('do' only in >=3 run), and Indian mobile numbers."""
    assert redact_sensitive_text("cvv is one two three") == "cvv is [REDACTED_OTP]"
    assert (
        redact_sensitive_text("otp hai chaar aath do nau ek shunya")
        == "otp hai [REDACTED_OTP]"
    )
    assert redact_sensitive_text("call me at 9876543210") == (
        "call me at [REDACTED_PHONE]"
    )
    assert (
        redact_sensitive_text(
            "mera mobile number nau aath saat chhe paanch chaar teen do ek shunya hai"
        )
        == "mera mobile number [REDACTED_PHONE] hai"
    )

    # Respect privacy.redact_phone_numbers setting when False.
    assert (
        redact_sensitive_text("call me at 9876543210", redact_phone_numbers=False)
        == "call me at 9876543210"
    )

    # Common uses of 'do' must stay intact.
    assert redact_sensitive_text("I will do it today") == "I will do it today"
    assert redact_sensitive_text("do you have two cards") == "do you have two cards"

    # 3-digit PIN / CVC also redacts cleanly while non-CVV 3-digit numbers stay untouched.
    assert redact_sensitive_text("my cvc is 456") == "my cvc is [REDACTED_OTP]"
    assert (
        redact_sensitive_text("my pin is do teen chaar") == "my pin is [REDACTED_OTP]"
    )
    assert redact_sensitive_text("promo code is 500 off") == "promo code is 500 off"


def test_r5_spoken_multipliers_space_split_pins_and_comma_cards() -> None:
    """Item 5: Double/triple/dabal digit expansion, spaced digit pairs ('12 34'), and comma-separated spoken cards."""
    assert (
        redact_sensitive_text(
            "my number is double nine eight seven six five four three two one"
        )
        == "my number is [REDACTED_PHONE]"
    )
    assert (
        redact_sensitive_text(
            "number is dabal eight seven six five four three two one zero"
        )
        == "number is [REDACTED_PHONE]"
    )
    assert redact_sensitive_text("my cvv is triple four") == "my cvv is [REDACTED_OTP]"
    assert redact_sensitive_text("my pin is 12 34") == "my pin is [REDACTED_OTP]"
    assert redact_sensitive_text("otp is 48 29 13") == "otp is [REDACTED_OTP]"

    comma_card = "card number is four five three two, zero one five one, one two eight three, zero three six seven"
    assert redact_sensitive_text(comma_card) == "card number is [REDACTED_CARD]"

    # Everyday phrases remain untouched.
    assert redact_sensitive_text("I will do it today") == "I will do it today"
    assert redact_sensitive_text("do you have two cards") == "do you have two cards"
    assert (
        redact_sensitive_text("double the reward points") == "double the reward points"
    )


def test_r6_prices_postal_codes_and_strict_code_window() -> None:
    """Item 6: Prices, quantities, and postal pin codes stay visible while real OTP/code/PIN redact."""
    price_msg = "price is 4999 rupees, pin code 400001"
    assert redact_sensitive_text(price_msg) == price_msg

    pincode_msg = "pincode 560001 or postal code 110001"
    assert redact_sensitive_text(pincode_msg) == pincode_msg

    units_msg = "we sold 1200 units before calling code red today"
    assert redact_sensitive_text(units_msg) == units_msg

    qty_msg = "otp not needed for 2500 users or 1500 percent or 4999 inr or 3500₹"
    assert redact_sensitive_text(qty_msg) == qty_msg

    assert redact_sensitive_text("OTP: 482913") == "OTP: [REDACTED_OTP]"
    assert redact_sensitive_text("the code is 4829") == "the code is [REDACTED_OTP]"
    assert redact_sensitive_text("ओटीपी है 4829") == "ओटीपी है [REDACTED_OTP]"
    assert redact_sensitive_text("upi pin is 1234") == "upi pin is [REDACTED_OTP]"


def test_r7_aadhaar_and_bank_account_redaction() -> None:
    """Item 7: 12-digit Aadhaar (digits or spoken) and 9-18 digit bank accounts redact cleanly."""
    assert redact_sensitive_text("my aadhaar number is 2345 6789 0123") == (
        "my aadhaar number is [REDACTED_ID]"
    )
    assert (
        redact_sensitive_text("आधार दो तीन चार पाँच छह सात आठ नौ शून्य एक दो तीन")
        == "आधार [REDACTED_ID]"
    )
    assert redact_sensitive_text("account number 123456789012") == (
        "account number [REDACTED_ACCOUNT]"
    )
    assert redact_sensitive_text("mera khata 9876543210 hai") == (
        "mera khata [REDACTED_ACCOUNT] hai"
    )
    assert redact_sensitive_text("a/c 123456789") == "a/c [REDACTED_ACCOUNT]"
    assert (
        redact_sensitive_text("we have 1234567890123 users")
        == "we have 1234567890123 users"
    )
