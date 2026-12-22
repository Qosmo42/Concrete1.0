# insuranceAgent

Household insurance-admin assistant ("Clara"). Partner asks from her phone; a Claude agent researches,
records evidence, asks for approval before anything binding, and hands off when a human must act.
Sub-project 1 = core + knowledge (no phone/email/forms yet). Spec: `docs/superpowers/specs/`.

## Run locally
    /opt/homebrew/bin/python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
    .venv/bin/pytest
    scripts/dev.sh            # http://127.0.0.1:8095, passcode 1234, FakeClient unless USE_REAL_CLAUDE=1

## Deploy (mini)
    ~/Developer/mini-ops/scripts/mini-new-repo.sh insuranceAgent     # once
    git remote add mini mini:repos/insuranceAgent.git                # once
    git push mini main                                               # every deploy
First deploy writes `~/.config/insuranceAgent/env` on the mini; fill `ANTHROPIC_API_KEY` and `PASSCODE_HASH`
(`.venv/bin/python -c 'from app.config import Settings; print(Settings.hash_passcode("CODE"))'`), re-run `scripts/install.sh`.
Partner: install the ntfy app, subscribe to `NTFY_TOPIC`; bookmark `https://<mini LAN IP>:8095`.

## First-run checklist
1. Call the insurer member services; fill plan facts in Settings (`network_type`, `payer_id`, `phcs_provider_line`, `card_logos`, `verify_script`).
2. Add household members in Settings.
3. Create a `(test) approval demo` task with `DEBUG=1` to exercise the approval round-trip.
4. Verify one known provider end to end.
