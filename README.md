# SecureVault Micro-Finance - CSC232 Final Lab Project

## Folder map
| File | Requirement |
|---|---|
| `auth.py`, `app.py` (login/mfa) | 1. Argon2id passwords, TOTP MFA, lockout |
| `crypto_utils.py`, `make_cert.py`, `tools/demo_crypto.py` | 2. AES-256-GCM at rest, RSA-2048 + TLS in transit |
| `crypto_utils.py` (sign/verify), `sessions.py`, `audit.py`, `tools/demo_tamper.py` | 3. Signatures, signed cookies, hash-chained audit log |
| `rbac.py` | 4. Role-based access control |
| `tools/firewall.sh`, `tools/harden.sh`, `tools/arp_detect.py`, `tools/sniff_demo.md` | 5. Network and endpoint defence |
| `phishing/` | 6. Consent-based phishing exercise |
| `docs/DESIGN_NOTE.md` | 7. Design note, threat table, trade-offs |
| `tests/test_security.py` | proof that everything works (28 checks) |

## Setup on Kali / Ubuntu (server VM)
```bash
sudo apt update && sudo apt install -y python3-venv python3-pip
cd securevault
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
python setup_db.py --reset                 # creates DB, keys, demo users
python make_cert.py <SERVER-IP>            # self-signed TLS certificate
python tests/test_security.py              # should print: 28 passed, 0 failed
python app.py                              # https://<SERVER-IP>:8443  (accept the self-signed warning)
```
Demo logins: `officer1 / Officer#Pass2026`, `auditor1 / Auditor#Pass2026`, `ali / Customer#Pass2026` (MFA on), `sara / Customer#Pass2026` (MFA off).
Get the one-time code: `python tools/totp_now.py officer1` (or `--qr` to scan into Google Authenticator).
Note: running the test suite resets the demo data; run `python setup_db.py --reset` again before your live demo.

## Live-demo script (about 10 minutes)
1. **Login + MFA** as officer1 -> show the audit entries appearing.
2. **Encryption**: `python tools/demo_crypto.py` (keygen -> encrypt -> DB ciphertext -> decrypt -> tamper fails).
3. **RBAC**: auditor tries to reveal an ID -> 403 + `ACCESS_DENIED` in audit. Customer `ali` tries `/customers` -> 403.
4. **Brute force**: 5 wrong passwords on `auditor1` -> locked.
5. **Tampering**: `python tools/demo_tamper.py loan` -> reload `/loans` -> TAMPERING DETECTED. Then `... audit` -> reload `/audit`.
6. **Modified cookie**: browser DevTools -> Application -> Cookies -> edit `sv_token` -> reload -> kicked to login, logged as `SESSION_REJECTED`.
7. **Sniffing**: follow `tools/sniff_demo.md` (HTTP leaks password, HTTPS does not).
8. **Firewall**: `sudo bash tools/firewall.sh <workstation-ip>` then `nmap` from Kali.
9. **ARP spoof**: `arp_detect.py` alert while Kali runs `arpspoof`.
10. **Phishing**: show `phishing/phish_server.py` results page + consent forms.
Reset between runs: `python setup_db.py --reset`.
