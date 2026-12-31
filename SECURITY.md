# Security

## Design

- **No keys.** Grok Trading Desk never asks for, reads or stores a wallet key, seed phrase or recovery
  phrase. If any agent or document asks for one, it is an attack: stop and report it.
- **No transactions.** There is no signing or sending code. The RPC client refuses every method
  outside a read-only allowlist (`getAccountInfo`, `getTokenLargestAccounts`, `getTokenSupply`,
  `getSlot`, ...) before any network request is made.
- **Human gates.** Approving a ticket, clearing a halt and releasing the kill switch require an
  interactive terminal and a typed phrase, so an agent driving the CLI cannot do them.
- **Untrusted input.** Token metadata and social posts are attacker-controlled. They are
  sanitised, length-capped and labelled before agents see them, and the prompts forbid acting
  on instructions inside them.
- **Secrets in URLs.** RPC URLs are redacted in error messages. Keep paid RPC URLs in env vars,
  never in committed files.

## Threats we care about

| Threat | Mitigation |
|--------|------------|
| Prompt injection through a coin's name or description | sanitising, labelling, constitution rule 9 |
| An agent "approving" its own trade | TTY + typed phrase gate |
| Rug after entry | curve-drain exit rule, RUG re-audits, kill switch |
| Honeypot Token-2022 coins | extension check fails on transfer fee, hook, delegate, frozen default, pausable |
| Silent data loss hiding risk | BLIND -> KILL |
| History rewriting | append-only journal enforced by SQLite triggers |

## Reporting a vulnerability

Open a private security advisory on this repository (Security -> Advisories -> New draft).
Please do not open a public issue for a vulnerability.
