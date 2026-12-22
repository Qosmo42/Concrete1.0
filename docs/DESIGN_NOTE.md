# SecureVault Micro-Finance - Design Note
CSC232 Information Security | Team: ________ | Fall 2026

## 1. Context and guiding principle
500 customers, 3 machines, a handful of staff, modest hardware. The design follows **defence in depth with proportionate friction**: strong controls where an attack is likely and costly, light controls where they would only slow loan officers down. Every choice names the stakeholder it serves, the alternative rejected and the trade-off accepted.

## 2. Decisions

| Area | Choice | Stakeholder served | Rejected alternative (why) | Trade-off accepted |
|---|---|---|---|---|
| Password storage | **Argon2id** (19 MiB, t=2, p=1), per-user random salt | Customers (takeover), IT ops | SHA-256/MD5 (millions of guesses/s per core vs tens/s for Argon2id, measured by `demo_crypto.py`); bcrypt (fine, but not memory-hard); PBKDF2 (GPU-friendly) | About 30 ms CPU + 19 MiB RAM per login: invisible to users, trivial for 500 customers |
| MFA | **TOTP** (RFC 6238). **Mandatory** for officers and auditors, **optional** for customers | Officers (speed), customers (takeover) | SMS OTP (SIM-swap, cost); mandatory for all (adoption drop at launch); hardware keys (cost for a start-up) | Customers who skip MFA stay exposed to credential theft (mitigated by lockout + Argon2id). Officers pay one extra step per login, not per action |
| Lockout | 5 failures -> 5 min lock | IT ops | Permanent lock (self-inflicted denial of service); CAPTCHA (extra dependency) | An attacker can briefly lock a known username (nuisance, not breach) |
| Data at rest | **AES-256-GCM**, fresh 96-bit nonce per field, associated data = `customer:<id>:<column>` | Customers | AES-CBC (no integrity check); disk encryption only (does not stop DB-level insiders); AES-128 (adequate, but 256 costs almost nothing on AES-NI CPUs) | Key is a `chmod 600` file on the server: a root attacker gets it. Production would use a KMS/HSM |
| Data in transit | **TLS** (self-signed RSA-2048/SHA-256 cert), HSTS, Secure cookies | Customers, IT ops | Plain HTTP (the sniffing demo proves the leak); app-level encryption only (re-invents TLS) | Self-signed cert gives a browser warning in the lab; production uses a CA certificate |
| Symmetric vs asymmetric | **AES** for bulk data (about 70 microseconds/field). **RSA-PSS** for signatures (about 30 ms, once per decision) and TLS key exchange | All | RSA for records (far slower, size-limited); HMAC instead of signatures (shared secret cannot prove *who* signed) | RSA costs CPU, but only on rare events |
| One algorithm everywhere? | **No.** Passwords: slow one-way hash. Records: fast reversible cipher. Decisions: signature | - | - | Three mechanisms to maintain; each fits a different need (never read back / read often / prove origin) |
| Integrity | RSA-PSS signature over `id|customer|amount|status|officer|time`; **hash-chained audit log** + separate anchor file; signed expiring session tokens | Auditors, customers | Trusting the DB (insider edits invisible); blockchain (overkill) | Detection only: a DB admin can still *edit*, but no longer *silently* |
| Access control | **RBAC** (deny by default, role re-read from DB each request, no record ids for customers) plus a **MAC-style rule**: auditors never see raw ID/income | All four groups | DAC (owner-controlled sharing too loose for finance); full MAC labels (too heavy for 3 roles) | Coarse roles; fine for 3 roles, would need attribute checks at scale |
| Officer speed vs exposure | Lists show **masked** IDs; officers press **Reveal** only when needed, which is logged | Officers, auditors, customers | Always show everything (fast, but every browse exposes PII); two-person approval (too slow) | One extra click when full data is needed |
| Confidentiality vs auditability | Auditors read **decisions, masked data and the full access trail**; raw PII stays encrypted to them. Every access (incl. reveal) is logged *before* data is shown | Compliance, customers | Giving auditors the key (breaks confidentiality); hiding all data (breaks audit) | Auditors cannot re-check a raw ID number; they can verify *who accessed what, when*, which is what regulators ask |
| Network | `ufw` default-deny, 8443 from office LAN only, SSH from admin only + rate limit; SSH keys only; fail2ban; auto-updates; ClamAV | IT ops | Full IDS (Snort/Suricata): too heavy for 3 machines | Host firewall is only as good as the host; fine for scope |
| Detection threshold | ARP: server IP alerts on the **first** MAC change; other hosts need **2 changes in 60 s**; 1 alert per 10 s per IP | IT ops | Alert on every anomaly (noise buries real incidents); no detection (misses attack) | A very slow single spoof of a non-critical host is missed; acceptable because the server is the high-value target |

## 3. Adverse conditions we demonstrate (system keeps working)
- **Guessed password:** lockout after 5 tries; officers still need the TOTP code; Argon2id slows offline cracking.
- **Modified cookie:** HMAC check fails -> request refused, cookie cleared, `SESSION_REJECTED` audited, no crash.
- **Direct DB edit:** loan signature fails -> "TAMPERING DETECTED"; audit chain break pinpoints the row.
- **Intercepted packet:** with TLS the sniffer sees ciphertext only.
- **Forged email:** phishing drill shows the human layer; MFA is the safety net (a phished password alone is not enough).

## 4. Threat and mitigation table (top three for *this* design)
| # | Threat | Likelihood | Impact | Mitigations in place | Residual risk |
|---|---|---|---|---|---|
| 1 | **Credential theft / phishing** of an officer or customer | High | High | Argon2id, mandatory staff MFA, lockout, awareness training + report button, audit of every login | Real-time phishing proxies can relay a TOTP code; customers without MFA. Next: FIDO2 keys |
| 2 | **Network interception / ARP spoofing** (MITM) on the office LAN | Medium | High | TLS + HSTS + Secure cookies; ARP monitor with critical-host alerting; static ARP entry for server; default-deny firewall | Users clicking through certificate warnings (self-signed cert). Production: CA certificate |
| 3 | **Insider tampering / unauthorised access** to records or decisions | Medium | High | RBAC deny-by-default, masked views, logged reveal, AES-GCM with AAD, signed decisions, hash-chained audit with anchor | A root user can read the key file and rewrite chain + anchor. Next: off-box anchor, HSM |

## 5. What we deliberately did NOT defend against (and why that is acceptable now)
- **DDoS / volumetric attacks:** an office-hosted start-up with 500 customers; cloud DDoS protection is a later-stage cost.
- **Physical theft of the server:** only the sensitive columns are encrypted; full-disk encryption and a locked room are recommended but out of scope this iteration.
- **HSM-grade key management:** keys are `chmod 600` files; acceptable for a prototype, a KMS is the first upgrade.
- **Compromised root / advanced persistent threats:** beyond budget and team size.
- **TOTP replay inside its validity window and real-time phishing relays:** accepted; FIDO2 is the planned fix.
- **Flask development server:** used for the lab; production sits behind gunicorn + nginx.

## 6. Key sizes vs hardware
Measured on a modest VM: Argon2id login about 30 ms; AES-GCM per field about 70 microseconds; RSA-2048 sign about 30 ms. RSA-3072/4096 or heavier Argon2 settings would cost several times more CPU to guard against an attack (offline cracking after the key file is already stolen) that is not the top threat for this deployment, so we kept to widely accepted minimums.
