# TeX Manager: to-do

Tick an item when it is done and tested. Buttons still to be clicked by hand are under Housekeeping.

## Next (most useful)

- [x] **Add by DOI or arXiv ID**: paste it, save it to Zotero, then add it to a project from the library.
- [x] **Rename a citation key** everywhere (`.bib` and every `\cite`). A renamed key has already broken a build here.
- [x] **Check references**: duplicates, and missing year, venue, DOI or access date (ABNT needs it for URLs).
- [x] **Open a reference's PDF or link** from the library (Zotero `file`, `doi` and `url` fields).
- [ ] **Pending notes view**: every `TODO`, `FIXME` and change comment (`\highlight`, `\added`), click to jump.
- [x] Anonymity check, broken-link check and retraction warning. Still to click through in VS Code.
- [ ] **Before-submission check**: undefined references, unused figures, leftover placeholders ("Advisor Name"), `TODO`s.

## Writing

- [x] Cite from Zotero at the cursor (Better BibTeX picker). Still to try with Zotero open.
- [x] Export only the cited references (`pdf/cited.bib`).
- [x] Verify references online (Crossref, DataCite, OpenAlex).
- [ ] Insert `\cite{}` at the cursor from the library, not only copy it.
- [ ] Words per chapter, with a target and progress.
- [ ] Acronyms: add one, and warn when one is used but not listed.
- [ ] Unused files in `figures/`, `tables/`, `codes/` and `algorithms/`.
- [x] Insert a new figure, table, algorithm or listing with its label.
- [x] Edit a table like a spreadsheet (booktabs output).
- [x] Draw.io diagrams from templates, exported as vector PDF and inserted as figures.
- [x] Outline with writing progress (tick a chapter or section when written).

## Sharing and submitting

- [x] PDF with changes marked since a commit, for the advisor (`latexdiff`).
- [x] Get from and Send to Overleaf (Git merge). Still to try against a real Overleaf project.
- [ ] Zip of the sources ready for submission or Overleaf.
- [ ] More templates: IEEE, ACM, SBC, Springer LNCS.

## Research

- [ ] AI-review prompt library (blind reviewer, methodology critic). The old one is in git history: `front/constants.js`.
- [ ] Systematic review log: search strings, database, date, result count (for PRISMA).
- [ ] Zotero: sync on a schedule, and show collections as folders.

## Housekeeping

- [ ] Click through in VS Code: add by DOI, rename, check, open, sync, add, remove, new project, databases.
- [x] README for the extension (install, folders, commands, setup, troubleshooting), with a How it works section.
- [x] Extension icon, MIT license, and a public repo (`luizmipc/tex-manager`) kept in sync with this folder.
- [ ] Keep `luizmipc/tex-manager` in sync: copy this folder there and push after each release.
