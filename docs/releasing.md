# Releasing

How a version of `powerbi-validation-agent` is published. It is a small project: one maintainer, one branch.

## Versioning
Semantic versioning, `MAJOR.MINOR.PATCH`; tags look like `vX.Y.Z`.

- **Patch:** fixes that do not change how the tool is used (a wrong check, a doc error).
- **Minor:** a new check, a new visual in the template, a new supported model feature.
- **Major (once past 1.0):** a change that breaks existing generated projects or the JSON contracts (`model-manifest.json`, `measures-catalog.json`, ...).
- While the major version is `0`, minor bumps may include breaking changes; the changelog says so.

The single source of truth for the version is `scripts/pbv/__init__.py` (`__version__`). `CHANGELOG.md` mirrors it.

## Steps
1. **Clean tree and green tests**
   ```powershell
   python tests/make_synthetic_model.py
   python -m unittest discover -s tests -v
   ```
2. **Audit what will be published** (never skip this one)
   ```powershell
   python scripts/audit_publish.py --denylist work/denylist.txt
   ```
   It must end with `Hallazgos: 0`. Add any new sensitive term to `work/denylist.txt` (a local file, not versioned).
3. **Bump the version** in `scripts/pbv/__init__.py`, and move the "Unreleased" entries of `CHANGELOG.md` under a new `## [X.Y.Z] - YYYY-MM-DD` heading. Update the compare links at the bottom.
4. **Export the audited files** into a separate clone (so nothing unaudited is committed):
   ```powershell
   python scripts/audit_publish.py --denylist work/denylist.txt --export <new-empty-folder>
   ```
   Copy the result over your clone of the repository, `git add -A`, review `git status`.
   > **Line endings.** Some editing tools leave CRLF in files the repository keeps as LF, which turns a small change into a whole-file diff. Before committing, look at `git diff --cached --stat`: if a file shows hundreds of changed lines for a few edited ones, normalise it to LF (in both the working project and the clone) and stage again. `git add --renormalize .` is not enough if the files are already tracked with the wrong endings.

5. **Commit, tag, push**
   ```powershell
   git commit -m "Release vX.Y.Z"
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin main --follow-tags
   ```
6. **GitHub Release** from the changelog entry:
   ```powershell
   gh release create vX.Y.Z --title "vX.Y.Z" --notes-file <file-with-the-changelog-entry>
   ```
7. **Check the CI** of the tagged commit is green, and that a fresh clone passes the tests.

## Fixing a release after publishing it
If something small is wrong after the release (for example, a stale line in the README), do not rewrite history:
1. Make the fix as a **new commit on `main`** and push it.
2. Only if the release must contain the fix, move the tag to that commit (`git tag -fa vX.Y.Z -m "vX.Y.Z"`, then `git push --force origin refs/tags/vX.Y.Z`), delete the GitHub release (`gh release delete vX.Y.Z --yes`) and create it again with `gh release create vX.Y.Z --verify-tag --notes-file <file>`.
3. Check again that the CI is green on `main` and on the tag, and that the tag points to the same commit as `main`.

Moving a tag leaves anyone who already downloaded it with the old content. Do it only for documentation or very small fixes; for anything that changes behaviour, publish a new patch version instead.

## Rules
- **Review every image by eye before publishing.** `audit_publish.py` cannot read pictures (it lists them as "not scanned"). Screenshots must come from the synthetic model, cropped to the report canvas (no window title, no filter pane, no user name).
- Never rewrite published history to "tidy" a release. If something sensitive slipped in, treat it as an incident (see `SECURITY.md`), not as a release step.
- The changelog states what is **verified** and what is not; do not move a limitation out of "Known limitations" without evidence.
