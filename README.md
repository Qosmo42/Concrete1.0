<p align="center"><img src="docs/art/cover.svg" alt="DocxFoundry — editable Word documents and layout review" width="100%"></p>

<p align="center">
  <a href="README.md"><b>English</b></a> · <a href="README.zh-CN.md"><b>Chinese (Simplified)</b></a>
</p>

<p align="center">
  <a href="https://github.com/Xalzeroph/DocxFoundry/actions/workflows/ci.yml"><img alt="Build and verify" src="https://github.com/Xalzeroph/DocxFoundry/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="pyproject.toml"><img alt="Python 3.12 to 3.14" src="https://img.shields.io/badge/Python-3.12%E2%80%933.14-285981?logo=python&amp;logoColor=white"></a>
  <a href="uv.lock"><img alt="uv lock" src="https://img.shields.io/badge/uv-locked-513d77?logo=uv&amp;logoColor=white"></a>
  <a href="docs/agents.md"><img alt="MCP stdio" src="https://img.shields.io/badge/MCP-stdio-096b66?logo=modelcontextprotocol&amp;logoColor=white"></a>
  <a href="docs/conversion.md"><img alt="LaTeX" src="https://img.shields.io/badge/LaTeX-XeTeX-205451?logo=latex&amp;logoColor=white"></a>
</p>

<p align="center"><strong>Style a manuscript, review native Word changes and check the exported page.</strong></p>

<p align="center"><a href="docs/conversion.md">Conversion guide</a> · <a href="docs/agents.md">Agent setup</a> · <a href="docs/policy.md">Profile reference</a> · <a href="examples/signal-notes.pdf">Sample PDF</a></p>

## <img src="docs/art/book.svg" width="22" alt=""> Write in Markdown. Deliver in Word or PDF.

Open a manuscript in Studio, edit equations beside the live preview and jump to any heading with **Ctrl+K**. Export an editable DOCX, typeset the paper with XeLaTeX or publish a Word and PDF pair with a layout report.

[![Studio with a Markdown editor, live equations, a table and export controls](docs/studio-en.jpg)](docs/studio.md)

**Install the prebuilt wheel** · Download `docxfoundry-studio` from a successful [build](https://github.com/Xalzeroph/DocxFoundry/actions/workflows/ci.yml). Extract the archive and run the following commands in that folder with [uv](https://docs.astral.sh/uv/). The wheel includes the frontend.

~~~sh
uv tool install --python 3.12 "./docxfoundry-0.6.0-py3-none-any.whl[agent,desktop]"
docxfoundry studio
~~~

From a checkout, install [uv](https://docs.astral.sh/uv/) and Node.js. On Windows, double-click [start.cmd](start.cmd) for the native Tauri window. For the browser workspace run these commands.

~~~sh
npm ci --prefix studio
npm run build --prefix studio
uv run --locked docxfoundry studio
~~~

On Windows, double-click `install.cmd` in the extracted build artifact to install and open Studio.

[Document workflows](docs/workflows.md) · [Studio guide](docs/studio.md) · [English manuscript](examples/aliasing.md) · [Engine setup](docs/conversion.md)

## <img src="docs/art/page.svg" width="22" alt=""> See where a page moved

The [draft](examples/signal-notes-draft.pdf) starts page 2 at **20 mm**. The profile requires **25 mm**. Compare both exports to see exactly where the text moved, then check that the running heads and page numbers still match.

[![Two pages in the offline viewer with 25 mm guides and a resolved finding](docs/review-en.jpg)](docs/review-en.jpg)

Install [uv](https://docs.astral.sh/uv/), clone the repository and run this from the checkout. The sample needs no Office installation.

~~~sh
uv sync --locked
uv run docxfoundry audit examples/signal-notes.pdf -p examples/signal.yaml --baseline examples/signal-notes-draft.pdf --html scratch/compare.html --summary
~~~

Open `scratch/compare.html` and select **Page 2** under **Resolved findings**. Click a sheet to zoom, press **G** to hide the guides or **F** for a larger workspace. The report embeds both sets of page images. Share it only with people who can read both documents.

## <img src="docs/art/start.svg" width="22" alt=""> Run the four-page demo

The native profile editor uses Tk and follows the system language. To select English and generate an editable example, run the following commands.

~~~sh
uv sync --locked
uv run docxfoundry doctor
uv run docxfoundry demo scratch/example
uv run docxfoundry desktop --lang en
~~~

Choose `input.docx` and `policy.yaml` in `scratch/example`. Open **Formatting**, select **Preview changes**, then **Save formatted copy**. Double-click any result to read the full values. To reproduce this in the terminal, run the first two commands below. The last step needs desktop Word on Windows.

~~~sh
uv run docxfoundry plan scratch/example/input.docx -p scratch/example/policy.yaml
uv run docxfoundry apply scratch/example/input.docx -p scratch/example/policy.yaml -o scratch/ready.docx
uv run docxfoundry publish scratch/ready.docx -p scratch/example/policy.yaml -o scratch/release
~~~

Open `scratch/release/review.html` to inspect page pairs and export findings. For a PDF you already have, use `uv run docxfoundry audit report.pdf -p print.yaml --html review.html --summary`. The HTML contains page images. Keep it as private as the original file.

## <img src="docs/art/convert.svg" width="22" alt=""> Choose the output you need

| Goal | Mode | What survives |
|---|---|---|
| Print a Word template | `word` or `office` | Layout from Microsoft Word or LibreOffice, respectively |
| Typeset a paper | `latex` | Text, supported equations and tables in a new LaTeX layout |
| Rebuild an editable PDF | `layout` or `reflow` | Paragraphs and tables inferred by pdf2docx or Word PDF Reflow |
| Read a scan | `ocr` | Recognized text with page breaks |
| Keep a page image | `facsimile` | One image per page, without editable text |
| Extract text or exchange Markdown | `text`, `markdown`, `compose` | Extracted lines or document structure |

[Install the selected engine](docs/conversion.md) before running this example. The [English manuscript](examples/aliasing.md) includes a display equation and a table. LaTeX reflows the paper. In the Windows round trip below, the reconstructed file contained two tables and no native Word equations. Keep the source DOCX for further edits to equations, fields or comments.

~~~sh
uv run docxfoundry convert examples/aliasing.md --mode compose -o scratch/aliasing.docx
uv run docxfoundry convert scratch/aliasing.docx --mode latex -o scratch/typeset.pdf
uv run docxfoundry convert scratch/typeset.pdf --mode layout -o scratch/recovered.docx
~~~

## <img src="docs/art/agent.svg" width="22" alt=""> Give an agent one concrete edit

Search inside table cells, target one occurrence, and submit several changes against the same source revision. [This example](examples/review.json) edits a heading and comments on a specimen label. Replace `REVISION` with the value returned by `read`. Remove `--preview` to write the document.

~~~sh
uv run docxfoundry read scratch/example/input.docx --query "Batch 1.1"
uv run docxfoundry patch scratch/example/input.docx --edits examples/review.json --author Reviewer --expect REVISION -o scratch/reviewed.docx --preview
~~~

## One MCP tool, on-demand schemas

Connect [`docxfoundry`](docs/agents.md) and send `{}` for the action list. The first command reads a heading and uses its ID to fetch that section. The second prints a client configuration. Append `--format codex` or `--format vscode` for client-specific settings.

~~~sh
uv run --locked docxfoundry call --root examples examples/agent.json
uv run --locked --extra agent docxfoundry mcp-config --root examples
~~~

Replace `examples` with a dedicated document folder. Chain creation, comparison, formatting and publishing with `batch`. External engines require explicit opt-in. On failure the result identifies the failed step and keeps completed outputs.

## <img src="docs/art/book.svg" width="22" alt=""> Integrate and contribute

~~~python
from pathlib import Path
from docxfoundry import Profile, format_doc, plan

source = Path("scratch/example/input.docx")
profile = Profile.load(Path("scratch/example/policy.yaml"))
proposal = plan(source, profile)
format_doc(source, profile, Path("scratch/formatted.docx"), expected=proposal["revision"])
~~~

[CLI and Python recipes](docs/recipes.md) · [Source comparisons](docs/source-notes.md) · [Feature scope](docs/scope.md) · [Contributing](CONTRIBUTING.md)

Checks cover configured paper dimensions, running heads, folios and horizontal anchors. Image-only pages and complex floating layouts need visual review. Run Word, TeX, Quarto and other external converters only on trusted material.
