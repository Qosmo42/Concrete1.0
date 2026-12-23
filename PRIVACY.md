# OCCI Privacy and Offline Data Handling

OCCI (Offline Conversation Copilot) is designed so sensitive call conversations never leave the operator's Windows machine.

## 1. Strictly Offline Operation
- All speech-to-text (Vosk + Silero VAD), knowledge retrieval (SQLite FTS5), and language model inference (`llama.cpp` GGUF) execute locally on CPU.
- Zero internet calls, zero cloud APIs, zero telemetry, and zero crash reporting.
- `occi/system/offline_guard.py` + `app.py` block TCP (`connect`/`connect_ex`/`create_connection`), UDP (`sendto`), DNS (`getaddrinfo`/`gethostbyname`), `urllib.Request`, and Windows `asyncio` IOCP Proactor outbound sockets (`OfflineViolation`), enforced by `sys.addaudithook` and verified statically by `tools/verify_offline.py`.
- The Windows installer (`installer/occi.iss`) also configures an OS-level Windows Firewall outbound block rule (`OCCI Offline Outbound Block`) for `OCCI.exe`.

## 2. Sensitive Data Redaction Before Display, Storage, or AI Prompting
`occi/conversation/redact.py` redacts sensitive information in English, Roman Hinglish, and Devanagari before utterances are shown, stored, or sent to the local LLM:
- **Payment Cards (`[REDACTED_CARD]`):** 12–19 digit sequences (written or spoken, including `double`/`triple`/`dabal` multipliers and comma/dash separators) passing Luhn checks or appearing near card keywords.
- **Aadhaar (`[REDACTED_AADHAAR]` / `[REDACTED_ID]`):** Standalone 12-digit numbers passing the UIDAI Verhoeff checksum and keyword-proximal Aadhaar/UID numbers.
- **PAN (`[REDACTED_PAN]`):** Permanent Account Numbers (`[A-Z]{5}[0-9]{4}[A-Z]`).
- **Bank Accounts & IFSC (`[REDACTED_ACCOUNT]`):** 9–18 digit numbers near bank/account/khata keywords and IFSC codes (`[A-Z]{4}0[A-Z0-9]{6}`).
- **OTP / PIN / CVV / CVC (`[REDACTED_OTP]`):** Word-distance contextual code matching that preserves prices, quantities, and postal/zip pin codes while masking 3–8 digit verification secrets.
- **Email & UPI IDs (`[REDACTED_EMAIL]` / `[REDACTED_UPI]`):** Customer email addresses and UPI handles (`user@okaxis`, `user@ybl`, etc.).
- **Mobile Numbers (`[REDACTED_PHONE]`):** Optional (enabled by default via `privacy.redact_phone_numbers: true`) 10-digit Indian mobile numbers (`6`–`9` prefix).
- **Passwords (`[REDACTED]`):** Anything spoken after `password` / `पासवर्ड`.

## 3. Local Storage Encryption & Forensics
- **Audio:** Audio streams stay in bounded RAM ring buffers and are **never written to disk by default** (`audio.recording_enabled: false`). Enabling optional recording displays a persistent all-party consent warning.
- **DPAPI Encryption:** Persisted utterances and AI suggestions in `%LOCALAPPDATA%\OCCI\occi.db` are encrypted with Windows DPAPI (`win32crypt.CryptProtectData`) bound to the logged-in Windows user account.
- **Forensic Deletion (`secure_delete=ON` + `VACUUM`):** SQLite runs with `PRAGMA secure_delete=ON`. Deleting a session, purging expired sessions (default 7-day retention), or triggering **Tools -> Delete All Data...** erases all rows, truncates `-wal`/`-shm` sidecars, runs `VACUUM`, clears the in-memory session reply cache (`RecommenderService.reset_session()`), and deletes optional recordings.
- **Zero Transcript Logging:** Application logs and `timings.csv` never write raw transcript text or suggested replies.
