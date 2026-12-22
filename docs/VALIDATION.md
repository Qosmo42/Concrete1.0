# Validation

Run before every commit:

```bash
python3 scripts/check.py
```

It checks the category layout, `SKILL.md` frontmatter, relative Markdown
links, and Python and shell syntax. CI runs it on every push and pull request;
wait for it to pass before the next commit.

Also confirm:

- Every link resolves.
- No credentials, personal data, local paths, or local state.
- Bundle names are backticked and match their paths.
- `CHANGELOG.md` is updated in the same commit.
- The commit body lists every changed file.
