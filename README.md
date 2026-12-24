# TeX Manager

A local VS Code extension for writing papers and dissertations in LaTeX: references, project templates, cross-references, checks before submission, and sync with Zotero and Overleaf. It adds a **TeX Manager** tab to the bottom panel (next to Problems and Terminal).

<p align="center"><img src="icon.png" alt="TeX Manager icon" width="96"></p>

## How it works

TeX Manager is a VS Code extension that adds a **TeX Manager** tab to the bottom panel. It works on the project of the file you are editing (a folder in `projects/` with a `main.tex`).

- **Views.** *Outline* shows the paper as it reads, *This document* lists chapters, figures, tables, equations and citations (click one to jump to the source and to its place in the PDF), *Reference library* searches your `.bib` files by text, year and tag, and *Databases* links to academic search sites.
- **References.** Your library lives in `~/references/*.bib`. It is filled from Zotero over localhost (`127.0.0.1:23119`, nothing leaves your computer). **+** on a reference adds it to the project's `main.bib` and copies `\cite{key}`.
- **Checks.** Before submitting: duplicate or incomplete references, references verified online (Crossref, DataCite, OpenAlex), anonymity for double-blind review, dead links, and a PDF of the changes since a commit.
- **Editing.** Insert figures, tables, algorithms and listings with a ready `\Cref{label}`; edit tables as a spreadsheet; draw Draw.io diagrams and export them as PDF; rename or delete a citation, figure or table everywhere at once.
- **Templates and Overleaf.** *New Project from Template* copies `puc-rio` or `icse` into `projects/`. Projects sync with Overleaf over Git or by zip upload.
- **Build.** Saving `main.tex` builds the PDF through LaTeX Workshop (`latexmk`).

All commands are under **TeX Manager:** in the Command Palette.

This README has three parts:

1. **What you can do** (views, commands, and the flows that use Zotero, Overleaf or the local folder).
2. **Step-by-step setup**: everything to download, how to connect Zotero (localhost) and Overleaf, until it works.
3. **Compatibility and troubleshooting**: what runs on which system, and the errors you may hit.

---

# Part 1: What you can do

### Folders

| Folder | What is in it |
|---|---|
| `~/references/` | Your library: every `.bib` file here. `zotero.bib` is rewritten by each sync, so do not edit it. Its citation keys come from the titles (`Attention_Is_All_You_Need`). |
| `~/tex/templates/<name>/` | One project template per folder. |
| `<workspace>/projects/<name>/` | One paper or dissertation each, with its own `main.tex`, `main.bib` and `pdf/`. |

The views and commands work on the project of the file you are editing. **This document** shows its name.

Do not use `: ? / \ * " < > | $ % # { } ~` in a project folder name: LaTeX cannot build in it. Put the full title in the document instead.

### The views

- **Outline**: the paper as it reads: sections and subsections with their figures, tables, algorithms and listings, then **References** with the cited works in the order they are first cited. Click one to jump to it. Tick a chapter or section when it is written; the view counts how many are done.
- **This document**: chapters, figures, tables, listings, algorithms, equations and citations. Click one to jump to the source and to its place in the PDF. Double-click in the PDF to jump back to the source.
- **Reference library**: the references in `~/references/`, with a search box, a year range (both ends included) and tag filters (a reference must have every selected tag). Type a tag in **+ tag** and press Enter to add it; click **×** on a tag to remove it. Tick **Read** once you have read a reference (it is the tag `read`); until then it shows a warning under **This document** and in the outline's **References**.

A reference with no DOI and no URL gets a warning icon and "no link" in both views, and **Check References** lists it.

A labelled figure with no `\Description` and no `alt` text gets a warning icon and "no description" under **This document**.
- **Databases**: links to academic search sites and research tools.

### Commands

All are under **TeX Manager:** in the Command Palette, or are buttons in the views.

| To | Use |
|---|---|
| Start a project | **New Project from Template**. It goes into `projects/` if the workspace has one; otherwise you choose a folder. |
| Turn the current project into a template | **Save Folder as Template** (it copies your text too, so remove what is personal) |
| Save a paper to Zotero | **Add to Zotero by DOI or arXiv ID** |
| Copy your Zotero library | **Sync from Zotero** |
| Add a reference to the project | **+** on it in the library, or **Search and Add Reference**. `\cite{key}` is copied. |
| Remove a reference from the library | Trash button on it |
| Delete a citation from the document | Trash button on it under **This document**: removes every `\cite` of it and its `.bib` entry, after you confirm |
| Open a reference's PDF or web page | Arrow button on it |
| Rename a citation key everywhere | Pencil on a citation |
| Find duplicate or incomplete references | **Check References** (results appear in Problems) |
| Check that references are real and correct | **Verify References Online**: compares each entry with Crossref or DataCite (by DOI or arXiv ID), or Crossref and OpenAlex (by title). Differences appear in Problems, as do retractions and expressions of concern (DOI or title found in Crossref). "Not found" means confirm it by hand, not that it is fake. |
| Before a double-anonymous submission | **Check Anonymity**: author names, institutions and e-mails from `info.tex` found in the text, "our previous work", personal repository links, acknowledgments. It does not read figures or PDF metadata. |
| Find dead links | **Check Links**: opens every address in the `.tex` files and `.bib` `url` fields. Only a missing page or host is called broken. |
| Keep only what you cite | **Export Cited References**: writes `pdf/cited.bib`; your `.bib` files are not changed |
| Cite from Zotero | **Cite from Zotero** (also on right-click): Zotero's picker opens, `\cite{...}` goes at the cursor and new entries into the project's `.bib`. Needs the [Better BibTeX](https://retorque.re/zotero-better-bibtex/) add-on. Page numbers typed in the picker are not kept. |
| Delete a figure, table, listing, algorithm or equation | Trash button on it under **This document**: removes its environment and every `\ref` to it, after you confirm. For sections, or an environment shared with other labels, only the label and references go. |
| Edit a table like a spreadsheet | **Edit Table as Spreadsheet** (also on right-click): paste from Excel or CSV, merge cells, set alignment and header rows; it writes booktabs LaTeX. With the cursor in a simple table it updates that one; otherwise it inserts a new one. Tables with other column types or rules are left alone. |
| Show your advisor what changed | **PDF of Changes Since a Commit**: pick a commit; added text is blue, removed text red. Saved in the project's `pdf/`. Needs `latexdiff`: `sudo apt install latexdiff`. |
| Draw a diagram | **New Diagram (Draw.io) from Template**: pick a template or a blank one, name it, and it opens in [Draw.io Integration](https://marketplace.visualstudio.com/items?itemName=hediet.vscode-drawio) as `figures/<name>.drawio`. **Export Diagram as PDF** writes `figures/<name>.pdf` (vector, cropped) by letting Draw.io Integration export the SVG and Chrome (or Chromium) print it, and **Insert …** lists that PDF as a figure; use `figure*` and `\textwidth` for a wide one. **Save Diagram as Template** keeps a diagram in `~/tex/diagrams/` for next time. |
| Insert a figure, table, algorithm or listing | **Insert …**, or right-click in a `.tex` file. `\Cref{label}` is copied. A figure also asks for alt text: name the extremes and the trend. It goes into `\Description` (ACM, which uses the caption if left empty) or the image's `alt` key. |



### Flows that need the local machine

These are the actions that talk to something outside VS Code. Part 2 shows how to set each one up.

| Flow | What happens | Needs |
|---|---|---|
| **Sync from Zotero**, **Add to Zotero by DOI or arXiv ID**, **Cite from Zotero**, tags | VS Code talks to the Zotero desktop app over `http://127.0.0.1:23119` (localhost, never leaves your computer) | Zotero open, local access ticked, Better BibTeX for the cite picker |
| **Get from / Send to Overleaf** | A private git copy in `~/overleaf/` is merged with Overleaf's Git server (`git.overleaf.com`) | Overleaf paid plan with Git, a token |
| **Upload a Project to Overleaf** | Opens a page in your browser that sends a zip to Overleaf; it creates a *new* project | Browser signed into Overleaf, `zip` |
| **Upload a Project to Overleaf** on a linked folder | Adds the folder to the VS Code window (**Add Folder to Workspace**) or runs LocalLeaf's sync | LocalLeaf Community extension |
| **Export Diagram as PDF** | Draw.io Integration exports an SVG, Chrome/Chromium/Edge prints it to PDF | Both |
| **PDF of Changes Since a Commit** | `git` and `latexdiff` build a marked-up PDF | `git`, `latexmk`, `latexdiff` |
| **Verify References Online**, **Check Links**, **Add by ID** | Sends DOIs, arXiv IDs, titles or URLs to Crossref, DataCite, OpenAlex, doi.org, arxiv.org | Internet |

### Add Folder to Workspace

Several features look for projects in `projects/` of the open workspace, and LocalLeaf only syncs folders that are open in the window. To add a paper that lives elsewhere: **File → Add Folder to Workspace…** and pick its folder. A folder is a project when it has a `.tex` file with `\documentclass`. The views follow the file you are editing, so click a file of the other project to switch.

### Templates

| Template | For |
|---|---|
| `puc-rio` | PUC-Rio dissertation: ABNT citations (author and year), chapters. |
| `icse` | ICSE paper, ACM two-column, numbered citations. Fill in `info.tex`. Authors stay hidden while `anonymous` is set in `main.tex`. |

The templates are copied into your home folder (`~/tex/templates/`) at setup, step 4 of Part 2. This repository keeps the originals in `templates/`.

---

# Part 2: Step-by-step setup

Follow it in order. Each step says how to check that it worked.

## 1. Install the programs

| Need | For | Install |
|---|---|---|
| [VS Code](https://code.visualstudio.com/) 1.89 or later | everything | download; make sure the `code` command works (`code --version`). In VS Code: **Ctrl+Shift+P → Shell Command: Install 'code' command in PATH** (macOS) |
| TeX Live (with `latexmk`) | building the PDF | Linux: `sudo apt install texlive-full latexmk`; macOS: MacTeX; Windows: [TeX Live](https://tug.org/texlive/) or MiKTeX plus Perl. Check: `latexmk -v` |
| `git` | changes PDF, Overleaf | Linux `sudo apt install git`; macOS `xcode-select --install`; Windows [Git for Windows](https://git-scm.com/). Check: `git --version` |
| `zip` | install script, Upload to Overleaf | Linux `sudo apt install zip`; macOS has it; Windows: use WSL or Git Bash. Check: `zip -v` |
| `latexdiff` | PDF of changes | Linux `sudo apt install latexdiff`; comes with TeX Live elsewhere. Check: `latexdiff --version` |
| Chrome, Chromium or Edge | exporting Draw.io diagrams as PDF | any one. If it is in an unusual place, set the `CHROME_BIN` environment variable to its full path |
| [Zotero](https://www.zotero.org/download/) | reference features | desktop app (not only the website) |
| ACM fonts (`icse` template only) | building the template | `sudo apt install texlive-fonts-extra` |

## 2. Install the VS Code extensions

TeX Manager works with these. Install them from the Extensions view (`Ctrl+Shift+X`) or the command line:

| Extension | ID | Needed for |
|---|---|---|
| [LaTeX Workshop](https://marketplace.visualstudio.com/items?itemName=James-Yu.latex-workshop) | `James-Yu.latex-workshop` | **Required.** Builds the PDF, shows it, links source and PDF |
| [Draw.io Integration](https://marketplace.visualstudio.com/items?itemName=hediet.vscode-drawio) | `hediet.vscode-drawio` | Diagrams |
| [LocalLeaf Community](https://marketplace.visualstudio.com/items?itemName=victorstoica114.localleaf-community) | `victorstoica114.localleaf-community` | Updating an *existing* Overleaf project without a paid plan |

```sh
code --install-extension James-Yu.latex-workshop
code --install-extension hediet.vscode-drawio
code --install-extension victorstoica114.localleaf-community
```

## 3. Install TeX Manager

```sh
git clone git@github.com:luizmipc/researchtail.git
cd researchtail/tex-manager
./build.sh
code --install-extension tex-manager.vsix --force
```

(Without an SSH key use `https://github.com/luizmipc/researchtail.git`.) Then run **Developer: Reload Window** from the Command Palette (`Ctrl+Shift+P`). Repeat the last two commands and the reload after you change the code.

**Check:** open a `.tex` file; the **TeX Manager** tab appears in the bottom panel. The Command Palette lists commands under **TeX Manager:**.

## 4. Copy the templates and make the folders

The templates are stored in your home folder, not inside the extension. Copy the ones in this repository once:

```sh
mkdir -p ~/tex/templates ~/references
cp -r templates/* ~/tex/templates/      # run inside tex-manager/
```

On Windows, `~` is your user folder (`C:\Users\<you>`); copy `templates\*` to `C:\Users\<you>\tex\templates\`.

**Check:** **TeX Manager: New Project from Template** lists `icse` and `puc-rio`.

## 5. Start a project

1. Open the folder that will hold your papers in VS Code (**File → Open Folder**). Create a `projects/` folder in it if you want projects kept together.
2. Run **TeX Manager: New Project from Template**, pick a template and a name. Do not use `: ? / \ * " < > | $ % # { } ~` in the name.
3. Open the new `main.tex`. Saving builds the PDF (LaTeX Workshop) into `pdf/`.

**Check:** the PDF opens beside the source; clicking an item under **This document** jumps to the source and the PDF.

## 6. Connect Zotero (localhost)

Zotero runs a small web server on your machine, at `http://127.0.0.1:23119`. TeX Manager talks to it; nothing is sent to the internet.

1. Open Zotero and keep it open.
2. **Settings → Advanced → tick "Allow other applications on this computer to communicate with Zotero"**. (In older versions: Edit → Preferences → Advanced → General.)
3. In VS Code run **TeX Manager: Sync from Zotero**. It writes `~/references/zotero.bib` (do not edit this file).
4. For **Cite from Zotero**, install the [Better BibTeX](https://retorque.re/zotero-better-bibtex/installation/) add-on in Zotero (**Tools → Add-ons → ⚙ → Install Add-on From File**, restart Zotero).
5. For changing tags and adding by DOI: Zotero 10 or later. The first change opens a permission window in Zotero; choose **Always Allow**, or it asks every time. The window can open behind VS Code.

**Check from a terminal** (Zotero open): `curl http://127.0.0.1:23119/connector/ping` answers with a short page. If it does not, step 2 was not done or Zotero is closed.

Details: tags are the `keywords` field. A reference added by DOI goes into the collection selected in Zotero, then into the library; add it to the project from there. Deleting it only in the library does not last: the next sync brings it back, so delete it in Zotero too. Adding by ID sends only the DOI or arXiv ID (to doi.org or arxiv.org).

## 7. Connect Overleaf

Pick the case that matches your Overleaf plan.

### 7a. Paid plan with Git (two-way sync, recommended)

1. In Overleaf, create the project. For an existing paper, zip its folder without `pdf/` and use **New Project → Upload Project**.
2. In Overleaf open the project, **Menu → Sync → Git** (or **Integrations → Git**) and copy the address `https://git.overleaf.com/<id>`.
3. In Overleaf **Account Settings → Git integration → Add token**; copy the token (shown once).
4. In VS Code open a file of the paper and click **Get from Overleaf** (cloud button). The first time paste the address and then the token. The token is kept in VS Code's secret storage, not in a file.
5. **Get from Overleaf** merges your co-authors' changes into your files. **Send to Overleaf** does the same and then uploads yours.

If both sides changed the same lines the files show conflict markers: choose what to keep, save, send again. Nothing is uploaded until then. A wrong token is forgotten and asked again. The link lives in `~/overleaf/`; delete the project's folder there to unlink it (renaming the project folder also unlinks it).

### 7b. Free plan

*New project from your files:* run **Upload a Project to Overleaf**, pick the project. A page opens in your browser, signed into Overleaf, and creates a new project from a zip of the folder. It cannot update that project later.

*Keep an existing project in sync (LocalLeaf):*
1. Install LocalLeaf Community (step 2).
2. Run **LocalLeaf: Link Folder to Overleaf Project** and follow its prompts (it signs in with your Overleaf session).
3. The folder now has a `.localleaf/` directory. From then on **Upload a Project to Overleaf** on that project adds the folder to the window (**Add Folder to Workspace**) or runs LocalLeaf's sync.

## 8. Draw.io diagrams

Install Draw.io Integration and Chrome/Chromium/Edge (steps 1 and 2). **New Diagram (Draw.io) from Template** creates `figures/<name>.drawio`. **Export Diagram as PDF** writes `figures/<name>.pdf`; **Insert Figure** lists that PDF. The `.drawio` source is not uploaded to Overleaf.

## 9. Check that it all works

| Check | Command |
|---|---|
| Parsing and references | `node test.js && node test-refs.js && node test-table.js` |
| Extension starts | `node test-activate.js` |
| Overleaf logic, fake server | `node test-overleaf.js` |
| Real VS Code | `./test-vscode.sh` (needs a display and network) |

---

# Part 3: Compatibility and troubleshooting

| System | Status |
|---|---|
| Linux | Tested (Ubuntu, VS Code from snap or deb). |
| macOS | Should work: Chrome paths and `zip` are handled. Untested. |
| Windows | The extension itself works; `./build.sh` and `zip` need WSL or Git Bash, and Chrome/Edge are found in `Program Files`. Untested. |
| VS Code Remote (SSH, WSL, containers) | Zotero's localhost is on your *local* machine, so Zotero features fail on a remote host. Overleaf upload opens the browser on the remote side. |

| Problem | Cause and fix |
|---|---|
| "could not reach Zotero" | Zotero closed, or step 6.2 not done. Test with `curl http://127.0.0.1:23119/connector/ping`. |
| "Tags need Zotero 10 or later" | Update Zotero, or edit tags in Zotero itself. |
| Cite from Zotero shows nothing | Better BibTeX not installed. |
| Zotero asks permission on every change | Choose **Always Allow**; the key is kept in the secret storage. |
| "No templates in ~/tex/templates" | Do step 4. |
| "the zip command was not found" | Install `zip` (step 1). |
| "Chrome, Chromium or Edge not found" | Install one, or set `CHROME_BIN`. A *snap* Chromium cannot read files in `/tmp`; install Google Chrome instead. |
| Export Diagram fails | Draw.io Integration missing or not yet activated: open any `.drawio` file once. |
| Overleaf "authentication" error | Token wrong or expired; make a new one and run the command again. |
| Overleaf says files differ | Choose which version to keep for the listed files. Overleaf keeps its history. |
| PDF of Changes fails | Needs `git`, `latexmk`, `latexdiff` and a project inside a git repository. |
| LaTeX will not build in the folder | The folder name has a forbidden character (see step 5). |
| `puc-rio` build fails with an error about `\year` when TikZ/pgfmath is loaded | `thesispuc.cls` redefines `\year`, which pgfmath also uses. With the `changes` package use `commentmarkup=margin`, not `todo`. |
| Changes in the code do not show | Rebuild, reinstall with `--force`, then **Developer: Reload Window**. |


---

### Tests

```sh
node test.js         # cross-reference parser
node test-refs.js    # reference and insert functions
node test-verify.js  # online verification, against a fake network
node test-activate.js # the extension starts and registers everything
node test-table.js   # table model and LaTeX
node test-checks.js  # anonymity and links
node test-overleaf.js # Overleaf merging, against a local stand-in
node test-changes.js # PDF of changes; needs git, latexmk and latexdiff
./test-vscode.sh     # commands inside a real VS Code, on copies; needs a display and the network
```

`test-vscode.sh` uses the VS Code from snap; set `CODE_BIN` for another one. It does not touch your Zotero or your files.
