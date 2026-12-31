#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
IDM 6.43 Build 21 serial keygen
===============================
Recovered from IDMan.exe (6.43.21) local serial validator
(functions 0x526240 -> 0x525240):

  * serial format:  XXXXX-XXXXX-XXXXX-XXXXX   (23 chars, 4 groups of 5)
  * each group is parsed as a base-37 number over the 36-char alphabet
        "2YOPB3AQCVUXMNRS97WE0IZD4KLFGHJ8165T"
    (digit values 0..35; digit 36 does not exist, so a group must never
     contain a base-37 digit of 36)
  * group 1 must be != 0 and divisible by 43
  * group 2 must be != 0 and divisible by 23
  * group 3 must be != 0 and divisible by 17
  * group 4 must be != 0 and divisible by 53

The well-known serial FOX6H-3KWH4-7TSIN-Q4US7 satisfies all four checks.

Note: IDM 6.4x additionally contacts Tonec servers on start-up and calls
unlicensed/misused serials "fake".  Use idm_crack.py patch to disable the
fake-serial warning / forced exit, then register this serial.
"""
from __future__ import annotations

import argparse
import secrets
import sys

ALPHABET = "2YOPB3AQCVUXMNRS97WE0IZD4KLFGHJ8165T"
PRIMES = (43, 23, 17, 53)
BASE = 37
GROUP_LEN = 5
MAX_VALUE = BASE ** GROUP_LEN  # 69343957


def encode_group(value: int) -> str | None:
    """Encode value as 5 base-37 digits using ALPHABET (digit 36 is forbidden)."""
    if value <= 0 or value >= MAX_VALUE:
        return None
    digits = []
    v = value
    for _ in range(GROUP_LEN):
        digits.append(v % BASE)
        v //= BASE
    if v != 0 or any(d > 35 for d in digits):
        return None
    return "".join(ALPHABET[d] for d in reversed(digits))


def decode_group(text: str) -> int:
    if len(text) != GROUP_LEN:
        raise ValueError("group must be 5 characters")
    v = 0
    for ch in text:
        idx = ALPHABET.find(ch)
        if idx < 0:
            raise ValueError(f"character {ch!r} is not in the IDM alphabet")
        v = v * BASE + idx
    return v


def valid_group(text: str, prime: int) -> bool:
    try:
        v = decode_group(text)
    except ValueError:
        return False
    return v != 0 and v % prime == 0


def validate_serial(serial: str) -> bool:
    parts = serial.strip().split("-")
    if len(parts) != 4 or any(len(p) != GROUP_LEN for p in parts):
        return False
    if any(not p.isalnum() for p in parts):
        return False
    return all(valid_group(p, pr) for p, pr in zip(parts, PRIMES))


def gen_group(prime: int, rng: secrets.SystemRandom) -> str:
    # Every group must be a non-zero multiple of its prime and encodable
    # without the forbidden base-37 digit 36 (~87% of values are encodable).
    while True:
        k = rng.randrange(1, MAX_VALUE // prime)
        text = encode_group(k * prime)
        if text:
            return text


def gen_serial(rng: secrets.SystemRandom | None = None) -> str:
    rng = rng or secrets.SystemRandom()
    return "-".join(gen_group(pr, rng) for pr in PRIMES)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description="IDM 6.43.21 serial keygen")
    ap.add_argument("count", nargs="?", type=int, default=1)
    ap.add_argument("--verify", metavar="SERIAL", help="only validate an existing serial")
    args = ap.parse_args(argv)

    if args.verify:
        ok = validate_serial(args.verify)
        print(f"{args.verify} -> {'VALID' if ok else 'INVALID'}")
        return 0 if ok else 1

    for _ in range(max(1, args.count)):
        s = gen_serial()
        # paranoia: self-check
        assert validate_serial(s), s
        print(s)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
