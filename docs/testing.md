# Manual Testing Guide

Run these steps on your own machine to verify Agentguard safely. Never run destructive commands directly in your shell—use `agentguard check` (dry-run mode) for dangerous tests.

## 1. Install Locally

```bash
cd agentguard
python -m pip install -e ".[dev]"
```

## 2. Create Starter Rules

```bash
agentguard init
```

Confirm `agentguard.yaml` is created in the current folder and next-step instructions print.

## 3. Dry-Run a Dangerous Command

```bash
agentguard check "rm -rf ~"
```

Expected output: a red `BLOCKED (rm-rf-critical)` line, the reason, and a one-line fix suggestion. Exit code is `2`.

## 4. Dry-Run a Safe Command

```bash
agentguard check "ls -la"
```

Expected output: a green `ALLOW` line. Exit code is `0`.

## 5. Run the Automated Test Suite

```bash
pytest -v
```

Expected output: all tests pass with zero failures.

## 6. Inspect Audit Stats & Dashboard

```bash
agentguard stats
agentguard dashboard
```

Open localhost port `8765` (printed in the terminal) in your browser and confirm:
- Top bar shows the Agentguard shield, search box, and total/blocked/asked counters.
- `rm -rf ~` appears with a red `BLOCK` badge.
- `ls -la` appears with a green `ALLOW` badge.
- Clicking a card expands working folder, matching rule, user answer, and session.
- Filter chips (`All`, `Blocked`, `Asked`, `Allowed`), search box (`/`), and light/dark theme toggle all work.

## 7. Export Logs

```bash
agentguard export my-audit.jsonl
```

Confirm `my-audit.jsonl` contains one JSON object per line.
