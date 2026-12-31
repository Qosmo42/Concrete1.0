---
name: desk-setup
description: Installing Grok Trading Desk on the desk computer and checking it works.
used_by: CHIEF
---

# Desk Setup

## Install
```bash
git clone https://github.com/<you>/grok-trading-desk.git && cd grok-trading-desk
python3 -m venv .venv && . .venv/bin/activate
pip install -e .
grokdesk doctor
```
`doctor` checks settings, the ledger and the RPC. `ok: false` means stop and fix.

## Optional configuration
Copy `.env.example` to `.env` and export it. A private RPC URL (`GROKDESK_RPC_URL`) is faster
than the public endpoint. Never put a wallet key anywhere: Grok Trading Desk never needs one.

## Grok
Follow `SETUP.md` to create the ten Bots and the Trading Floor.
