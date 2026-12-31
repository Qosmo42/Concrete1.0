# Grok Trading Desk

![Grok Trading Desk: ten agents around a RISK verdict](docs/banner.png)

**A ten-seat, paper-only memecoin desk for Grok, built around the [pump.fun](https://pump.fun/u/Corki_0x) bonding curve.**

Grok Trading Desk turns a set of Grok Bots into a disciplined trading floor: one seat finds new
pump.fun launches, one audits them, a human approves by ticket, one seat places a single
*simulated* buy, two seats watch the position, and one keeps the books. It ships agent
instructions, skills, a desk rule and a small Python CLI that reads the chain and simulates
fills. It never holds a key and has no way to send a transaction.

Creator: **[Corki_0x on pump.fun](https://pump.fun/u/Corki_0x)** · **[@Corki_0x on X](https://x.com/Corki_0x)**

> **Paper only.** Every fill is simulated against the live curve and stored locally with
> `source = paper`. Paper results ignore competition, latency and MEV, so real results would
> be worse. Nothing here is financial advice and nothing here forecasts returns. Most
> pump.fun coins go to zero.

## What is inside

| Path | What it is |
|------|------------|
| [`agents/`](agents/) | Ten seats: CHIEF, SCOUT, RISK, WHALE, SNIPER, RUG, EXIT, SHILL, SIGNAL, JOURNAL |
| [`skills/`](skills/) | 14 skills: constitution, ticket lifecycle, risk audit, curve mechanics, exits and more |
| [`rules/grokdesk.mdc`](rules/grokdesk.mdc) | The always-on desk rule (11 non-negotiable constraints) |
| [`src/grokdesk/`](src/grokdesk/) | `grokdesk` CLI: read-only RPC, curve decoder, audit, ledger, paper broker |
| [`tests/`](tests/) | Offline test suite (no network needed) |
| [`SETUP.md`](SETUP.md) | Step-by-step Grok setup |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | How the pieces fit together |
| [`SECURITY.md`](SECURITY.md) | Threat model and reporting |
| [`docs/`](docs/) | Banner (`banner.svg` is the source, `banner.png` the render) |

## How a trade flows

```
SCOUT lead ─► CHIEF opens ticket ─► WHALE / SHILL / SIGNAL evidence
          ─► RISK audit (CLEAR | CONDITIONAL | KILL)
          ─► human approves in a terminal ─► SNIPER: one paper buy
          ─► RUG + EXIT monitor ─► exit rule fires ─► JOURNAL review
```

## Quick start

```bash
git clone https://github.com/<your-login>/grok-trading-desk.git
cd grok-trading-desk
python3 -m venv .venv && . .venv/bin/activate
pip install -e .
grokdesk doctor
```

Then a full paper round trip on a real pump.fun mint:

```bash
grokdesk scout watch --limit 5 --seconds 60          # SCOUT: new launches
grokdesk curve <MINT>                                # read the bonding curve
grokdesk ticket new <MINT> --size-sol 0.02           # CHIEF: open a ticket
grokdesk audit <MINT> --ticket SOL-20261219-001      # RISK: verdict
grokdesk ticket approve SOL-20261219-001 \
  --mint <MINT> --size-sol 0.02 --by corki            # HUMAN ONLY, interactive terminal
grokdesk paper buy SOL-20261219-001                  # SNIPER: one simulated buy
grokdesk monitor                                     # RUG + EXIT: exit rules
grokdesk report daily                                # JOURNAL
```

Every command prints JSON. Exit codes: `0` ok, `1` error, `2` refused by a desk rule,
`3` human-only command run without a terminal.

To run the seats in Grok, follow [SETUP.md](SETUP.md).

## Improvements over a typical agent desk

- **Small and readable.** About 1,500 lines of Python, 10 agents and 14 skills, instead of a
  sprawling tree. Every rule in the prompts is also enforced in code.
- **No live path at all.** There is no signer module, no transaction builder and no "dormant"
  live adapter to switch on by mistake. The RPC client refuses any method outside a read-only
  allowlist before a request leaves the process.
- **Approval cannot be faked by an agent.** `ticket approve` needs an interactive terminal,
  the exact mint and size, and the typed phrase `approve <id>`.
- **Fail-closed audit.** Missing data is `BLIND`, and `BLIND` is `KILL`. Dangerous Token-2022
  extensions (transfer fee, transfer hook, permanent delegate, frozen-by-default, pausable)
  are caught. The curve's own token account is excluded from holder concentration.
- **Verdicts expire.** A buy is refused if the RISK verdict is older than 15 minutes.
- **The database enforces the rules too.** One BUY per ticket (unique index), append-only
  journal (triggers refuse UPDATE and DELETE), `source` can only be `paper`.
- **Rug detection on held coins.** A position exits automatically if the curve's SOL falls by
  half from its peak since entry.
- **Untrusted metadata is defused.** Token names are NFKC-normalised, stripped of invisible
  and control characters, capped, and labelled as untrusted before any seat sees them.

## Configuration

Copy [`.env.example`](.env.example) and export the variables you want to change. The most useful:

| Variable | Default |
|----------|---------|
| `GROKDESK_RPC_URL` | `https://api.mainnet-beta.solana.com` |
| `GROKDESK_DESK_DIR` | `var` |
| `GROKDESK_PAPER_START_SOL` | `1.0` |
| `GROKDESK_MAX_TRADE_FRACTION` | `0.02` |
| `GROKDESK_DAILY_LOSS_HALT_FRACTION` | `0.05` |

The full list is in [`skills/risk-limits`](skills/risk-limits/SKILL.md) and
[`src/grokdesk/config.py`](src/grokdesk/config.py).

## Development

```bash
pip install -e ".[dev]"
pytest
ruff check . && ruff format --check .
```

Tests run fully offline against an in-memory chain.

## License

[MIT](LICENSE). Written from scratch; inspired by the multi-agent desk idea of
[PumpGrok](https://github.com/swcstudiospace/PumpGrok).
