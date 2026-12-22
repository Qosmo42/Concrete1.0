# Repository conventions

## Language and scope

- Write everything in English and keep it platform-neutral: no client names,
  local paths, machine state, or launcher glue.

## Layout

- Categories: `skills/`, `plugins/`, `MCPs/`, `mods/`, `commands/`, `prompts/`.
- `skills/<name>/` is a first-party skill: `SKILL.md` plus the references,
  scripts, and assets it needs.
- `skills/<name>.md` is a third-party reference only: a title,
  `## Upstream` with the official GitHub URL, and `## Functionality`. Never
  copy the upstream source.

## Naming

- Wrap the name of every bundle (skill, MCP, plugin, mod, command, prompt) in
  backticks, in the commit subject, the commit body, the changelog, the docs,
  and the H1 of its reference file.
- Use the name this repository gives the bundle: the folder or file stem for
  first-party entries, the upstream repository slug for third-party ones.
- Keep one name per bundle everywhere.

## Reference file

Every `<name>.md` reference has exactly: `` # `name` ``, `## Upstream` with one
official GitHub URL, and `## Functionality` in one or two sentences. No
configuration, credentials, or local state.

## Changelog and commits

- Every commit updates `CHANGELOG.md` under `Unreleased` with its own entries,
  using the same backticked names.
- Messages follow `COMMIT.md`; run the checks in `VALIDATION.md` before pushing.
