# Commit messages

## Subject

`<type>(<scope>): <verb> <backticked name> <suffix>`

- Lowercase type, no trailing period, at most 72 characters, one focused
  change.
- Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `perf`, `test`, `build`,
  `ci`.
- Scopes: a category as named in the README Contents table (`skills`,
  `plugins`, `MCPs`, `mods`, `commands`, `prompts`) or an area (`repo`,
  `scripts`, `docs`).
- Use `feat` for any change under a category listed in the README Contents
  table, even documentation-only ones.
- Suffix: `reference` when the commit only points to someone else's bundle,
  `source` when the content is written here. Nothing else repeats the category.

Examples:

```
feat(MCPs): add `headroom` reference
feat(skills): add `thesis` source
```

## Body

Four sections, in order, separated by a blank line:

```
Work done
- What changed.

Effect
- What behaves differently.

Benefits
- Why it matters.

Files changed
- path/to/file
```

- When the commit touches `<name>.md` or `<name>/`, wrap every occurrence of
  `<name>` in the commit in backticks, except in `Files changed`.
- `Files changed` lists every touched path as-is, without backticks.
- Keep bullets short and factual.
