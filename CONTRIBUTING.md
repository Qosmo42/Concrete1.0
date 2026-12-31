# Contributing to awesome-free-astra-6.3

Every entry, script, and guide in this repository follows three strict rules:

1. **Verified facts only.** Any price, rate limit, free-access tier, benchmark, or API parameter must link to a primary official source in `SOURCES.md`.
2. **Honest labels.** Never call a paid plan, credit grant, or trial "unlimited free." Label every access path accurately:
   - `$0 Direct` — usable right now without paying or adding a card.
   - `Grant / Credits` — free API credits via an official program (researcher, startup, or subscription benefit).
   - `Low-Cost Plan` — paid subscription or pay-as-you-go API.
3. **Pass the automated checks.** Before opening a pull request, run:

```bash
python3 scripts/verify_repo.py
```

## Adding a new free access path or guide

- Update `data/access-matrix.json` with the exact offer, limits, card requirement, verification date, and proof URL.
- Add the primary source URL to `SOURCES.md`.
- Run `python3 scripts/verify_repo.py --check-urls` to confirm all links return HTTP 200.

## Adding or improving a Codex Agent Skill

- Place new skills in `skills/<skill-name>/SKILL.md` with valid YAML frontmatter (`name`, `description`).
- Keep `SKILL.md` focused on concrete, verifiable engineering decisions — avoid generic filler.
