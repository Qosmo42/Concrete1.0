# Writing Custom Rules

Agentguard rules live in a human-readable YAML file. Run `agentguard init` to create `agentguard.yaml` in your project folder (or copy `rules/default.yaml` to `~/.agentguard/rules.yaml` for global rules).

## Rule Format

```yaml
version: 1

rules:
  - id: docker-prune-all
    name: Docker system prune
    level: ask
    pattern: '(?:^|\s)docker\s+system\s+prune\b.*(?:-a|--all|--volumes)'
    reason: "Removes unused Docker images or volumes across the machine."
    suggestion: "Run docker image prune on a specific tag or confirm manually."
    enabled: true
```

## Fields

- `id` (required, unique): Short kebab-case identifier shown in logs and the dashboard.
- `name`: Human-friendly title.
- `level` (required): One of `allow`, `ask`, or `block`.
- `pattern` (required): Python regular expression, compiled case-insensitively.
- `reason` (required): Short explanation shown when the rule matches.
- `suggestion` (optional): One-line safer alternative shown in terminal output.
- `enabled` (optional): Set to `false` to temporarily disable a rule without deleting it.

## Testing a New Rule

Use dry-run mode before relying on a rule:

```bash
agentguard check "docker system prune -a" --rules agentguard.yaml --no-log
```

Always add at least 5 dangerous and 5 safe examples to `tests/test_checker.py` when contributing a default rule.
