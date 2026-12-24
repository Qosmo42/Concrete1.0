# Protect the main branch

Make every change go through a pull request that passes CI before it reaches `main`. This stops
accidental pushes of broken code or failing security tests.

Rulesets are free for public repositories. Private repositories need GitHub Pro or a paid
organization plan; on the free plan, use the same habit (always open a pull request and wait for
green checks) without enforcement.

## In the GitHub website

**Settings → Rules → Rulesets → New ruleset → New branch ruleset**:

- **Name**: `main`
- **Enforcement status**: Active
- **Target branches**: Add target → **Include default branch**
- Turn on:
  - **Restrict deletions**
  - **Block force pushes**
  - **Require a pull request before merging** (required approvals: 0 if you work alone, 1 with a team)
  - **Require status checks to pass**, adding:
    - `Web (lint, types, tests, build)`
    - `Database (migrations, RLS tests, types up to date)`
    - `Desktop (Rust check)`
    - `Secret scan (gitleaks)`

  The checks appear in the search box after CI has run at least once.

- **Bypass list**: leave empty, or add yourself as "Repository admin" with "For pull requests
  only" if you want an emergency escape hatch.

## With the GitHub CLI

```bash
gh api repos/<owner>/<repo>/rulesets --method POST --input - <<'EOF'
{
  "name": "main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": false } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [
          { "context": "Web (lint, types, tests, build)" },
          { "context": "Database (migrations, RLS tests, types up to date)" },
          { "context": "Desktop (Rust check)" },
          { "context": "Secret scan (gitleaks)" } ] } }
  ]
}
EOF
```

If you rename a CI job, update the ruleset too, or pull requests will wait forever for a check
that no longer exists.
