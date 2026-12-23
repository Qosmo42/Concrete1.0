# Phase 4 Summary: Privacy Hardening (`phase-4-privacy-hardening`)

**Date:** 2026-12-21  
**Dev Host:** `12th Gen Intel(R) Core(TM) i7-12700H`, ~16 GB RAM, `Microsoft Windows 11 Home Single Language (10.0.26300)`

---

## 1. Delivered Commits (`P4.1`–`P4.4`)

1. **`P4.1` (`d892347`, F4, item 7):** Added UIDAI Verhoeff Aadhaar checksum (`verhoeff_check`), PAN (`[REDACTED_PAN]`), bank IFSC + accounts (`[REDACTED_ACCOUNT]`), email/UPI handles (`[REDACTED_EMAIL]`/`[REDACTED_UPI]`), spoken `double`/`triple`/`dabal` multipliers, and comma/dash separators in `occi/conversation/redact.py`, verified across 112 tests (`tests/test_redaction.py` + `tests/test_redaction_india.py`).
2. **`P4.2` (`9c29d41`, F5, item 6):** Replaced character-only proximity for OTPs with contextual word-distance (`<= 3` preceding words and no clause breaks for generic `"code"`, `<= 5` words for `otp`/`pin`/`cvv`), expanded postal allowlists (`pin code`, `pincode`, `postal code`, `postal pin`, `zip code`), and money/quantity unit suffixes (`118 passed`).
3. **`P4.3` (`8014150`, F6, F18):** Extended `occi/system/offline_guard.py` and `app.py` to block UDP (`sendto`/`sendmsg`), DNS (`getaddrinfo`/`gethostbyname`/`gethostbyname_ex`), `urllib.Request`, and Windows `asyncio` IOCP Proactor (`BaseEventLoop.sock_connect`/`sock_sendto` and `IocpProactor.connect`/`sendto`) with `sys.addaudithook`, strict `ipaddress` loopback validation (`127.0.0.0/8`, `::1`, `localhost`), frozen build Windows Firewall outbound rule verification, and dynamic `importlib.import_module`/`__import__` AST scanning over `occi/` and `app.py`.
4. **`P4.4` (F22):** Enabled `PRAGMA secure_delete=ON;` in `occi/storage/db.py`, added WAL truncate + `VACUUM` after single-session/retention/Delete-All-Data wipes (`_secure_vacuum_unlocked`), wired `privacy.redact_phone_numbers` in `OcciDatabase.add_utterance` & `MainWindow._handle_final_utterance`, reset `context_engine` on wipe, and documented privacy guarantees in `PRIVACY.md`.

---

## 2. Phase 4 Verification Gate

- `coverage run -m pytest -m "not needs_model and not needs_audio" -q` -> **278 passed, 1 deselected** (`[Measured]`)
- `coverage report --fail-under=85` -> **86.44%** total (`[Measured]`)
- `tools/check_coverage.py` -> **offline_guard.py 92.09%**, **redact.py 93.33%** (`[Measured]`)
- `tools/verify_offline.py` -> **0 violations** across 51 files in `occi/` + `app.py` (`[Measured]`)
- `bandit -r occi app.py -q`, `mypy occi app.py`, `ruff check`, `black --check`, `tools/lint_packs.py` -> **0 issues** (`[Measured]`)
