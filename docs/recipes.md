# Start from a template

```sh
uv run docxfoundry inspect template.docx
uv run docxfoundry extract template.docx -o observed.yaml
# Read the specification and revise the inferred settings before applying them.
uv run docxfoundry reference -p observed.yaml -o styles.docx
uv run docxfoundry compile chapter.md --reference-doc styles.docx -o body.docx
uv run docxfoundry publish template.docx --bookmark Body --insert body.docx -o filled
```

Markdown requires Pandoc or Quarto on PATH or in the user tool configuration. For a trusted single-file Quarto project, provide a .qmd input. Inserting into an explicit bookmark requires Word. For existing drafts, `apply` works on the DOCX package directly. The observed settings of a template may disagree with its written instructions or screenshots. Keep the decisions in the profile's evidence map.

## Edit with a reviewer

```sh
uv run docxfoundry edit scratch/example/input.docx --old Observation --new Observations --author Reviewer -o scratch/suggestion.docx
```

Accept or reject the change in Word. Use edit for a unique phrase across adjacent text runs or patch for a paragraph-specific edit, table cell or comment. For concurrent work, pass the revision returned by `plan` as `--expect` to `apply` or `edit`.

## Integrate

```python
from pathlib import Path
from docxfoundry import Profile, audit, plan, format_doc

source = Path("report.docx")
profile = Profile.load(Path("print.yaml"))
proposal = plan(source, profile)
format_doc(source, profile, Path("revised.docx"), expected=proposal["revision"])
# Use a PDF rendered from the file you intend to review.
print(audit(Path("revised.pdf"), profile)["issues"])
```
