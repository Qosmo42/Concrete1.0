# String / bytes recovery measurement

`run_strings_bytes.py` builds real fixtures with known plaintexts and
counts how many come back as readable strings in the decompiled output.
It answers, by measurement:

- **(a)** a C++ `unsigned char[] = {102, 9, 105, ...}` array holding known
  text (long prose, tab inside, 5-byte short, identifier, URL, digits);
- **(b)** the same idea XOR-encrypted (single-byte and repeating
  multi-byte key inside the binary) and AES-encrypted (ECB and CBC, key
  inside the binary), in C++ and in a Cython-compiled module;
- **(c)** unobfuscated Cython: 12 known `.pyx` strings, a
  `bytes([102, 9, 105, ...])` runtime list, and a stored `b"..."` literal;
- **(d)** the key absent from the binary.

`string_evidence_test.cpp` unit-tests the evidence functions directly.

## Measured (2026-12-17, g++ -O1 x86-64, Cython 3.3.2)

| Group | Before | After |
|---|---|---|
| a) plain C++ byte arrays | 7/7 | 7/7 |
| b) XOR single-byte, key in binary | 1/4 | 4/4 |
| b) XOR repeating 8-byte key in binary | 0/2 | 2/2 |
| b) AES ECB/CBC, key in binary (C++) | 0/3 | 3/3 |
| b) Cython XOR + AES payloads | 1/2 | 2/2 |
| c) Cython pyx strings + bytes forms | 12/14 | 13/14 |
| d) key absent: XOR / AES | 1/2 | 1/2 |

The one `c)` miss is `bytes([102, 9, 105, ...])`: in Cython that is a
runtime list of ints (immediates / cached `PyLong`s), not a byte array in
`.rodata`, so there is no stored byte sequence to recover — the values
live as integer constants in code. A stored `b"..."` literal is
recovered. In C++ the same byte list as `unsigned char[]` is recovered
(a), including the tab.

## The key-absent limit (d), stated plainly

- **AES with no key in the image is not recoverable** by any analysis of
  the image: the ciphertext is indistinguishable from random bytes and
  the key space is 2^128. The fixture confirms no claim is made.
- **Single-byte XOR with no key byte in the image is still brute-forceable**
  over the 256 keys when the plaintext is long prose — that is a property
  of the cipher, not key recovery, and the fixture's 45-byte payload is
  recovered that way. Short or spaceless payloads are not identifiable
  this way (several keys produce plausible text).
- Repeating multi-byte XOR is recovered only when the key bytes
  themselves are in the image at a referenced address; the key is never
  guessed.

## Ghidra on the same fixtures (defined strings, analyzeHeadless)

| Fixture | Ghidra defined strings | Plain | Encrypted (XOR/AES) |
|---|---|---|---|
| C++ | 126 | 6/7 | 0/9 |
| Cython | 621 | 0/12 pyx strings | 0/2 |

Ghidra defines many strings BINORYX does not (symbol names, merged
tables); on these known-plaintext fixtures it recovers none of the
encrypted payloads and none of the packed Cython pyx strings as defined
strings. That is a statement about these fixtures, not a general
superiority claim.

## Known false positives, measured

- C++ fixture: 7 `decrypted_*` claims, all true payloads.
- Cython fixture: 2 `decrypted_*` claims, 1 true payload and 1 false
  (35 bytes at a referenced `.rodata` address under a wrong single-byte
  key). Multi-byte XOR claims: 0 false after the key/ciphertext shape
  tests in `multi_xor_evidence` (an earlier version produced dozens on
  this module; that is why those tests exist).

## Re-measured 2026-12-19 (1.0.0 fix round)

Same table as above on the fix-round build (Cython XOR + AES back to
**2/2**; it had regressed to 1/2 on the pristine 1.0.0 build, XOR payload
missed — the recovered XOR plaintext now carries a 3-byte tail). All other
groups unchanged: 7/7, 4/4, 2/2, 3/3, 13/14, 1/2.

Wide strings (`run_utf16_strings.py`, new): **16/16** known strings on
x86-64 O0/O2 and PE32+ (UTF-16LE/BE incl. Arabic/Chinese/Russian/emoji,
UTF-32LE/BE, XOR UTF-16LE, `char16_t`/`char32_t`), from 0/2 before;
negative controls clean on those legs. Windows-1256/Latin-1: 0/2 by
design. Known limit: statically linked aarch64 libc code produces extra
false wide-string claims alongside the 16/16 true strings.
