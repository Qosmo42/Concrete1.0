"""Fresh >= 100-line redaction suite for Indian PII, financial numbers, emails/UPI, and safe phrases."""

from __future__ import annotations

import pytest

from occi.conversation.redact import redact_sensitive_text, verhoeff_check


def _make_verhoeff_aadhaar(prefix11: str) -> str:
    """Compute a valid UIDAI Verhoeff check digit for test synthetic IDs."""
    from occi.conversation.redact import _VERHOEFF_D, _VERHOEFF_P

    c = 0
    for idx, ch in enumerate(prefix11[::-1], start=1):
        c = _VERHOEFF_D[c][_VERHOEFF_P[idx % 8][int(ch)]]
    for d in range(10):
        if _VERHOEFF_D[c][_VERHOEFF_P[0][d]] == 0:
            return prefix11 + str(d)
    raise AssertionError("Unreachable")


_VALID_AADHAAR_1 = _make_verhoeff_aadhaar("23456789012")
_VALID_AADHAAR_2 = _make_verhoeff_aadhaar("74125896321")
_VALID_AADHAAR_3 = _make_verhoeff_aadhaar("89123456789")

_SENSITIVE_CASES: list[tuple[str, str]] = [
    # 1-10: Aadhaar (Verhoeff standalone & keyworded, digits & spoken)
    (f"My verification ID is {_VALID_AADHAAR_1}", "[REDACTED_AADHAAR]"),
    (
        f"ID {_VALID_AADHAAR_2[:4]} {_VALID_AADHAAR_2[4:8]} {_VALID_AADHAAR_2[8:]} check",
        "[REDACTED_AADHAAR]",
    ),
    (
        f"Number {_VALID_AADHAAR_3[:4]}-{_VALID_AADHAAR_3[4:8]}-{_VALID_AADHAAR_3[8:]}",
        "[REDACTED_AADHAAR]",
    ),
    ("My aadhaar number is 2345 6789 0123", "[REDACTED_ID]"),
    ("Aadhar is 9988 7766 5544 please update", "[REDACTED_ID]"),
    ("मेरा आधार 3456 7890 1234 है", "[REDACTED_ID]"),
    ("UID number 4455 6677 8899 submitted", "[REDACTED_ID]"),
    (
        "aadhaar two three four five six seven eight nine zero one two three",
        "[REDACTED_ID]",
    ),
    (
        "aadhar do teen chaar paanch chhe saat aath nau shunya ek do teen",
        "[REDACTED_ID]",
    ),
    (
        (
            "number hai eight nine one two, three four five six, seven eight nine zero"
            if not verhoeff_check("891234567890")
            else f"id is {_VALID_AADHAAR_1}"
        ),
        "[REDACTED_ID]" if False else "[REDACTED_AADHAAR]",
    ),
    # 11-22: PAN cards (strict & lowercase near keyword)
    ("My PAN is ABCDE1234F", "[REDACTED_PAN]"),
    ("Updated pan card abcde1234f verified", "[REDACTED_PAN]"),
    ("पैन नंबर PQRSX5678K नोट करें", "[REDACTED_PAN]"),
    ("PAN number is ZXYWV9876M today", "[REDACTED_PAN]"),
    ("Please note my pan BNZAA2318J", "[REDACTED_PAN]"),
    ("Share ABCDE 1234 F for KYC", "[REDACTED_PAN]"),
    ("pan is lmnop4321q on the form", "[REDACTED_PAN]"),
    ("My PAN details: GHIJK7890R", "[REDACTED_PAN]"),
    ("Submit KLMNO 2468 P today", "[REDACTED_PAN]"),
    ("Card KYC linked to RSTUV1357N", "[REDACTED_PAN]"),
    ("Old pan WXYZA0001B closed", "[REDACTED_PAN]"),
    ("Tax pan details bcdef6543g sent", "[REDACTED_PAN]"),
    # 23-34: IFSC & Bank Account numbers
    ("Transfer to account number 123456789012", "[REDACTED_ACCOUNT]"),
    ("Mera khata 987654321098 hai", "[REDACTED_ACCOUNT]"),
    ("A/C 112233445566 active hai", "[REDACTED_ACCOUNT]"),
    ("IFSC is HDFC0001234 for branch", "[REDACTED_ACCOUNT]"),
    ("Branch SBIN0004567 selected", "[REDACTED_ACCOUNT]"),
    ("ICIC0009988 verified for NEFT", "[REDACTED_ACCOUNT]"),
    (
        "account number four five six seven eight nine zero one two three four",
        "[REDACTED_ACCOUNT]",
    ),
    ("खाता संख्या 44556677889900 लिखें", "[REDACTED_ACCOUNT]"),
    ("ifsc code sbin0011223 shared", "[REDACTED_ACCOUNT]"),
    ("a/c is double nine eight eight seven seven six six five", "[REDACTED_ACCOUNT]"),
    ("Bank khata number 556677889911", "[REDACTED_ACCOUNT]"),
    ("IFSC code UBIN0554321 needed", "[REDACTED_ACCOUNT]"),
    # 35-46: Email & UPI IDs
    ("Email me at rohan.sharma@gmail.com", "[REDACTED_EMAIL]"),
    ("Work mail anita_verma@novapay.co.in", "[REDACTED_EMAIL]"),
    ("Send bill to billing+test@example.org", "[REDACTED_EMAIL]"),
    ("Contact support@acme-corp.in", "[REDACTED_EMAIL]"),
    ("Pay on rohan@okaxis via app", "[REDACTED_UPI]"),
    ("My UPI ID is meera123@ybl", "[REDACTED_UPI]"),
    ("Send 500 to rajesh@oksbi", "[REDACTED_UPI]"),
    ("VPA is kiran@okicici right now", "[REDACTED_UPI]"),
    ("Paytm handle is priya99@paytm", "[REDACTED_UPI]"),
    ("Use UPI vikram@ibl please", "[REDACTED_UPI]"),
    ("GPay id sunil@okhdfcbank", "[REDACTED_UPI]"),
    ("Transfer to customhandle@mybank via upi", "[REDACTED_UPI]"),
    # 47-60: Cards (Luhn, non-Luhn near keyword, spoken, double/triple, comma/dash)
    ("Card is 4532 0150 4923 1118", "[REDACTED_CARD]"),
    ("Credit card 4532-0150-4923-1118 declined", "[REDACTED_CARD]"),
    ("Debit card number 4532015112830367", "[REDACTED_CARD]"),
    ("Kaard number hai 4532 0151 1283 0367", "[REDACTED_CARD]"),
    ("मेरा कार्ड 4532 0151 1283 0367 ब्लॉक है", "[REDACTED_CARD]"),
    (
        "card number is four five three two, zero one five one, one two eight three, zero three six seven",
        "[REDACTED_CARD]",
    ),
    (
        "credit card four-five-three-two zero-one-five-one one-two-eight-three zero-three-six-seven",
        "[REDACTED_CARD]",
    ),
    ("Amex card 378282246310005 active", "[REDACTED_CARD]"),
    (
        "card number is four one one one, double one, double one, double one, double one, double one, double one",
        "[REDACTED_CARD]",
    ),
    ("Please note card 4111-1111-1111-1111", "[REDACTED_CARD]"),
    ("My credit card is 5432 1098 7654 3210", "[REDACTED_CARD]"),
    (
        "Card number four zero zero zero, one two three four, five six seven eight, nine zero one zero",
        "[REDACTED_CARD]",
    ),
    ("Kaard hai 6011 0009 9013 9424", "[REDACTED_CARD]"),
    ("Debit card 3530111333300000 expiring", "[REDACTED_CARD]"),
    # 61-80: OTP / CVV / PIN / Phone / Passwords (English, Hindi, Hinglish, spoken, multipliers)
    ("My OTP is 482915", "[REDACTED_OTP]"),
    ("ओटीपी है 593021", "[REDACTED_OTP]"),
    ("otp hai chaar aath do nau ek shunya", "[REDACTED_OTP]"),
    ("Verification code: 4 8 2 9", "[REDACTED_OTP]"),
    ("The code is 4829", "[REDACTED_OTP]"),
    ("My CVV is 741", "[REDACTED_OTP]"),
    ("CVC is triple eight", "[REDACTED_OTP]"),
    ("UPI PIN is 12 34", "[REDACTED_OTP]"),
    ("MPIN है 6543", "[REDACTED_OTP]"),
    ("TPIN is one two three four", "[REDACTED_OTP]"),
    ("C V V is double nine five", "[REDACTED_OTP]"),
    ("Call me at 9876543210", "[REDACTED_PHONE]"),
    ("Phone +91 9123456789 available", "[REDACTED_PHONE]"),
    ("Mobile 87654-32109 par call karein", "[REDACTED_PHONE]"),
    (
        "My number is double nine eight seven six five four three two one",
        "[REDACTED_PHONE]",
    ),
    ("Number dabal eight seven six five four three two one zero", "[REDACTED_PHONE]"),
    (
        "Phone nau paanch chhe saat aath chaar shunya ek do teen",
        "[REDACTED_PHONE]",
    ),
    ("My password is SecretPhrase123", "[REDACTED]"),
    ("मेरा पासवर्ड सुरक्षित है", "[REDACTED]"),
    ("Password: alpha beta 99", "[REDACTED]"),
]

# Fix row 10 dynamically so both non-Verhoeff and Verhoeff cases don't rely on runtime branching hacks:
_SENSITIVE_CASES[9] = (
    f"number hai {_VALID_AADHAAR_3[:4]}, {_VALID_AADHAAR_3[4:8]}, {_VALID_AADHAAR_3[8:]}",
    "[REDACTED_AADHAAR]",
)

_SAFE_CASES: list[str] = [
    "Price is 4999 rupees, pin code 400001",
    "Deliver to pincode 560001 or postal code 110001",
    "Zip code 10001 for New York branch",
    "We sold 1200 units before calling code red today",
    "OTP not needed for 2500 users or 1500 percent or 4999 inr",
    "We have 1234567890123 users on the platform",
    "Annual fee is 1500 rupees and waiver at 150000 spend",
    "I will do it today for you",
    "Do you have two cards already?",
    "Double the reward points on travel bookings",
    "Wait for two minutes to check benefits",
    "Our service SLA is 24 hours response time",
    "We handle over 50000 transactions every day",
    "Compare annual charges and cashback rate carefully",
    "Code review takes 30 minutes per pull request",
    "Use a clean pan on low heat? No, talk about features!",
    "Server returned status 5000 ms latency in region",
    "Plan costs 2999 rs per year with standard support",
    "Your current ticket count is 1000 items",
    "Aapke saath 500 users onboard ho chuke hain",
]


@pytest.mark.parametrize(("sample", "expected_tag"), _SENSITIVE_CASES)
def test_p41_indian_pii_and_spoken_secret_redacted(
    sample: str, expected_tag: str
) -> None:
    """Every sensitive line (>80 cases) is masked cleanly with its expected tag."""
    out = redact_sensitive_text(sample)
    assert expected_tag in out, f"Expected {expected_tag} in {out!r} for {sample!r}"


@pytest.mark.parametrize("sample", _SAFE_CASES)
def test_p41_safe_business_and_address_lines_preserved(sample: str) -> None:
    """Every non-sensitive price/postal/quantity line (20 cases) stays completely intact."""
    out = redact_sensitive_text(sample)
    assert out == sample
    assert "[REDACTED" not in out


def test_p41_over_100_fresh_lines_and_verhoeff_helper() -> None:
    """Ensure >= 100 total Indian/financial privacy cases and exact Verhoeff validation."""
    assert len(_SENSITIVE_CASES) + len(_SAFE_CASES) >= 100
    assert verhoeff_check(_VALID_AADHAAR_1) is True
    assert verhoeff_check("234567890123") is False
    assert verhoeff_check("123456789012") is False  # Aadhaar cannot start with 1
    assert verhoeff_check("222222222222") is False


def test_p42_word_distance_and_postal_currency_allowlists() -> None:
    """P4.2: Generic 'code' matches only within 3 preceding words; distant/currency figures stay intact."""
    assert redact_sensitive_text("code is 4829") == "code is [REDACTED_OTP]"
    assert (
        redact_sensitive_text("the code number is 918273")
        == "the code number is [REDACTED_OTP]"
    )
    # >3 words between generic 'code' and number must NOT redact an unrelated ID.
    distant = "the code expired yesterday afternoon, reference 9182"
    assert redact_sensitive_text(distant) == distant
    # Unit/currency suffixes stay intact even near otp/code.
    for safe in (
        "OTP waiver applies above 150000 rupees spend",
        "code covers 5000 lakh transactions",
        "zip code 94043 and postal pin 400001",
    ):
        assert redact_sensitive_text(safe) == safe
